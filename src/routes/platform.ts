import { Router } from "express";
import { z } from "zod";
import { localAuth } from "../platform/local-auth";
import { integrationTargets, generateIntegration } from "../platform/integration";
import { createVaultKey, keyHistory, listVault, revokeVaultKey, rotateVaultKey } from "../platform/vault";
import { createWorkflow, listWorkflows, listWorkflowSummaries, runWorkflow } from "../platform/workflows";
import { linkProjectApi, listProjects, unlinkProjectApi } from "../platform/projects";
import { deleteConversation, history, listConversations, newConversation, renameConversation, runAssistant } from "../platform/assistant";
import { providers, inspectModels } from "../platform/models";
const router=Router(), id=z.uuid();
router.use(localAuth);
router.get("/models",async(_req,res)=>res.json({providers,hardware:await inspectModels()}));
router.get("/generator/targets",(_req,res)=>res.json(integrationTargets));
router.post("/generator",async(req,res)=>{try{res.json(await generateIntegration(req.body));}catch{res.status(400).json({error:"Endpoint approuvé et paramètres valides requis"});}});
router.get("/projects",async(_req,res)=>res.json(await listProjects()));
router.post("/projects/:id/apis",async(req,res)=>{try{await linkProjectApi(id.parse(req.params.id),z.string().regex(/^[a-f0-9]{64}$/).parse(req.body?.uid));res.sendStatus(204);}catch{res.status(400).json({error:"Association refusée"});}});
router.delete("/projects/:id/apis/:uid",async(req,res)=>{try{await unlinkProjectApi(id.parse(req.params.id),z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.uid));res.sendStatus(204);}catch{res.status(400).json({error:"Dissociation refusée"});}});
router.get("/vault",async(_req,res)=>res.json(await listVault()));
router.get("/vault/:id/history",async(req,res)=>{try{res.json(await keyHistory(id.parse(req.params.id)));}catch{res.status(400).json({error:"Historique indisponible"});}});
router.post("/vault",async(req,res)=>{try{res.status(201).json(await createVaultKey(req.body));}catch{res.status(400).json({error:"Entrée invalide ou configuration locale absente"});}});
router.post("/vault/:id/rotate",async(req,res)=>{try{await rotateVaultKey(id.parse(req.params.id),req.body);res.sendStatus(204);}catch{res.status(400).json({error:"Rotation refusée"});}});
router.delete("/vault/:id",async(req,res)=>{try{await revokeVaultKey(id.parse(req.params.id));res.sendStatus(204);}catch{res.status(400).json({error:"Révocation refusée"});}});
router.get("/workflows",async(_req,res)=>res.json(await listWorkflows()));
router.get("/workflows/summaries",async(_req,res)=>res.json(await listWorkflowSummaries()));
router.post("/workflows",async(req,res)=>{try{res.status(201).json(await createWorkflow(req.body));}catch{res.status(400).json({error:"Workflow invalide"});}});
router.post("/workflows/:id/run",async(req,res)=>{if(req.body?.confirm!==true){res.status(400).json({error:"Confirmation explicite requise"});return;}try{res.json(await runWorkflow(id.parse(req.params.id),true));}catch{res.status(400).json({error:"Exécution refusée"});}});
router.get("/assistant",async(req,res)=>{try{res.json(await listConversations(z.string().max(120).default("").parse(req.query.q??"")));}catch{res.status(400).json({error:"Recherche invalide"});}});
router.post("/assistant",async(req,res)=>{try{res.status(201).json(await newConversation(z.string().trim().min(1).max(100).optional().parse(req.body?.title)));}catch{res.status(400).json({error:"Titre invalide"});}});
router.get("/assistant/:id",async(req,res)=>{try{res.json(await history(id.parse(req.params.id)));}catch{res.status(404).json({error:"Conversation introuvable"});}});
router.patch("/assistant/:id",async(req,res)=>{try{await renameConversation(id.parse(req.params.id),z.string().trim().min(1).max(100).parse(req.body?.title));res.sendStatus(204);}catch{res.status(400).json({error:"Renommage refusé"});}});
router.delete("/assistant/:id",async(req,res)=>{try{await deleteConversation(id.parse(req.params.id));res.sendStatus(204);}catch{res.status(400).json({error:"Suppression refusée"});}});
router.post("/assistant/:id/stream",async(req,res)=>{
 try{const conversationId=id.parse(req.params.id);const input=z.strictObject({content:z.string().trim().min(1).max(4000),provider:providers.default("catalogue"),model:z.string().max(120).default(""),allowRemote:z.boolean().default(false)}).parse(req.body);const abort=new AbortController();res.on("close",()=>abort.abort());res.status(200).set({"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store","X-Accel-Buffering":"no"});res.flushHeaders();await runAssistant(conversationId,input,abort.signal,event=>{if(!res.destroyed)res.write(JSON.stringify(event)+"\n");});if(!res.destroyed)res.end();}
 catch{if(!res.headersSent)res.status(400).json({error:"Assistant invalide ou fournisseur indisponible"});else if(!res.destroyed){res.write(JSON.stringify({type:"error",message:"Fournisseur local indisponible ou flux interrompu"})+"\n");res.end();}}
});
export default router;
