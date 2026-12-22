import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool } from "../database/pool";
import { executeEndpoint } from "../execution/execute";

const nodeName=z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,30}$/);
const pathSegment=z.string().max(80).refine(key=>!["__proto__","constructor","prototype"].includes(key));
const selector=z.strictObject({from:nodeName,path:z.array(pathSegment).max(10).default([])});
const scalar=z.union([z.string().max(100),z.number(),z.boolean(),z.null()]);
const mapping=z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,40}$/),z.union([z.string().max(100),z.number(),selector]));
const common={id:nodeName,when:selector.extend({equals:scalar}).optional()};
const node=z.discriminatedUnion("type",[
    z.strictObject({...common,type:z.literal("request"),endpointId:z.string().regex(/^\d{1,15}$/),parameters:mapping.default({})}),
    z.strictObject({...common,type:z.literal("select"),source:selector}),
    z.strictObject({...common,type:z.literal("merge"),sources:z.array(selector).min(1).max(6)}),
    z.strictObject({...common,type:z.literal("filter"),source:selector,field:pathSegment,equals:scalar})
]);
export const workflowSchema=z.strictObject({
    name:z.string().trim().min(1).max(100),projectId:z.uuid().nullable().optional(),
    steps:z.array(node).min(1).max(8)
}).superRefine((definition,ctx)=>{
    const seen=new Set<string>();
    for(const [index,step] of definition.steps.entries()){
        const references=[...(step.when?[step.when]:[]),
            ...(step.type==="request" ? Object.values(step.parameters).filter(value=>typeof value==="object") :
                step.type==="merge" ? step.sources : [step.source])];
        if(seen.has(step.id)||references.some(ref=>!seen.has(ref.from))){
            ctx.addIssue({code:"custom",message:"Identifiant réutilisé ou référence vers une étape non disponible",path:["steps",index]});
        }
        seen.add(step.id);
    }
});
export type Definition=z.infer<typeof workflowSchema>;
type Store=Record<string,unknown>;

export function selectValue(store:Store,source:z.infer<typeof selector>) {
    return source.path.reduce<unknown>((value,key)=>{
        return value && typeof value==="object" && Object.hasOwn(value,key) ? (value as Store)[key] : undefined;
    },Object.hasOwn(store,source.from) ? store[source.from] : undefined);
}

export async function executeStep(step:Definition["steps"][number],store:Store,send=executeEndpoint):Promise<unknown> {
    if(step.when&&selectValue(store,step.when)!==step.when.equals)return null;
    switch(step.type){
        case "request":{
            const parameters=Object.fromEntries(Object.entries(step.parameters).map(([key,arg])=>{
                const value=typeof arg==="object" ? selectValue(store,arg) : arg;
                if(typeof value!=="string" && typeof value!=="number")throw new Error("Paramètre de workflow non scalaire");
                return [key,value];
            }));
            return (await send(step.endpointId,parameters)).data;
        }
        case "select":return selectValue(store,step.source)??null;
        case "merge":return step.sources.map(source=>selectValue(store,source)??null);
        case "filter":{
            const source=selectValue(store,step.source);
            if(!Array.isArray(source))throw new Error("Le filtre exige une liste");
            return source.slice(0,200).filter(item=>item&&typeof item==="object" && Object.hasOwn(item,step.field) && item[step.field]===step.equals);
        }
    }
}

export async function listWorkflows() {
    return (await pool.query(`SELECT w.id,w.name,w.project_id AS "projectId",w.definition,
        latest.status AS "lastStatus" FROM workflows w LEFT JOIN LATERAL
        (SELECT status FROM workflow_runs run WHERE run.workflow_id=w.id ORDER BY started_at DESC LIMIT 1) latest ON true
        ORDER BY w.created_at DESC LIMIT 100`)).rows;
}
export async function listWorkflowSummaries() {
    return (await pool.query(`SELECT w.id,w.name,w.project_id AS "projectId",latest.status AS "lastStatus"
        FROM workflows w LEFT JOIN LATERAL (SELECT status FROM workflow_runs run WHERE run.workflow_id=w.id
        ORDER BY started_at DESC LIMIT 1) latest ON true ORDER BY w.created_at DESC LIMIT 100`)).rows;
}

export async function createWorkflow(input:unknown) {
    const definition=workflowSchema.parse(input);
    const id=randomUUID();
    await pool.query("INSERT INTO workflows(id,project_id,name,definition) VALUES($1,$2,$3,$4)",
        [id,definition.projectId??null,definition.name,JSON.stringify(definition)]);
    return {id};
}

export async function runWorkflow(workflowId:string,confirm:boolean) {
    if(!confirm)throw new Error("Confirmation requise pour exécuter le workflow");
    const id=z.uuid().parse(workflowId);
    const client=await pool.connect();
    const runId=randomUUID();
    try {
        const {rows:[lock]}=await client.query("SELECT pg_try_advisory_lock(hashtextextended($1,9)) AS acquired",[id]);
        if(!lock.acquired)throw new Error("Workflow déjà en cours");
        const {rows:[workflow]}=await client.query("SELECT definition FROM workflows WHERE id=$1",[id]);
        if(!workflow)throw new Error("Workflow introuvable");
        const definition=workflowSchema.parse(workflow.definition);
        const state:Store=Object.create(null);
        await client.query("INSERT INTO workflow_runs(id,workflow_id,status) VALUES($1,$2,'running')",[runId,id]);
        try {
            for(const [index,step] of definition.steps.entries()){
                state[step.id]=await executeStep(step,state);
                const serialized=JSON.stringify(state);
                if(Buffer.byteLength(serialized)>250000)throw new Error("Résultat de workflow trop volumineux");
                await client.query("UPDATE workflow_runs SET result=$2,steps_done=$3 WHERE id=$1",[runId,serialized,index+1]);
            }
        } catch {
            await client.query("UPDATE workflow_runs SET status='failed',finished_at=clock_timestamp() WHERE id=$1",[runId]);
            return {id:runId,status:"failed",message:"Une étape a échoué. Les résultats précédents restent disponibles."};
        }
        await client.query("UPDATE workflow_runs SET status='success',finished_at=clock_timestamp() WHERE id=$1",[runId]);
        return {id:runId,status:"success",result:state};
    } finally { client.release(true); }
}
