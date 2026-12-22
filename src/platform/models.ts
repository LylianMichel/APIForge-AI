import os from "node:os";
import { z } from "zod";

export const providers=z.enum(["catalogue","ollama","lmstudio","openai-compatible","openai","anthropic","gemini","mistral","openrouter"]);
export type Provider=z.infer<typeof providers>;
type Message={role:"system"|"assistant"|"user";content:string};
type Usage={input:number|null;output:number|null};
type ModelConfig={url:string;keyName?:string};
const configs:Record<Exclude<Provider,"catalogue"|"openai-compatible">,ModelConfig>={
    ollama:{url:"http://127.0.0.1:11434/api/chat"},
    lmstudio:{url:"http://127.0.0.1:1234/v1/chat/completions"},
    openai:{url:"https://api.openai.com/v1/chat/completions",keyName:"OPENAI_API_KEY"},
    anthropic:{url:"https://api.anthropic.com/v1/messages",keyName:"ANTHROPIC_API_KEY"},
    gemini:{url:"https://generativelanguage.googleapis.com/v1beta/models/",keyName:"GEMINI_API_KEY"},
    mistral:{url:"https://api.mistral.ai/v1/chat/completions",keyName:"MISTRAL_API_KEY"},
    openrouter:{url:"https://openrouter.ai/api/v1/chat/completions",keyName:"OPENROUTER_API_KEY"}
};

export function localCompatibleUrl(input: string) {
    const url=new URL(input);
    if(url.protocol!=="http:"||url.hostname!=="127.0.0.1"||!url.port||url.username||url.password||url.search||url.hash||url.pathname!=="/v1") {
        throw new Error("Serveur compatible limité à http://127.0.0.1:PORT/v1");
    }
    return url.href+"/chat/completions";
}

abstract class Bound extends Error {}
class Truncated extends Bound {}
function record(value:unknown):Record<string,unknown> {
    return value && typeof value==="object" && !Array.isArray(value) ? value as Record<string,unknown> : {};
}
function first(value:unknown) { return Array.isArray(value) ? record(value[0]) : {}; }
function tokens(value:unknown){return typeof value==="number"&&Number.isFinite(value)&&value>=0?value:null;}

async function readJson(response:Response) {
    if(!response.body)throw new Error("Réponse du modèle absente");
    const decoder=new TextDecoder();
    const reader=response.body.getReader();
    let result="",bytes=0;
    try {
        for(;;){
            const {done,value}=await reader.read();
            if(done)break;
            bytes+=value.byteLength;
            if(bytes>262144)throw new Truncated("Réponse du modèle trop grande");
            result+=decoder.decode(value,{stream:true});
        }
        return JSON.parse(result+decoder.decode()) as unknown;
    }finally{await reader.cancel().catch(()=>{});}
}

export async function inspectModels() {
    const inspect=async(url:string,field:string)=>{
        try{
            const res=await fetch(url,{signal:AbortSignal.timeout(1200),redirect:"error"});
            if(!res.ok)return {running:false,models:[]};
            const data=record(await readJson(res))[field];
            const models=Array.isArray(data)?data.map(item=>record(item).name??record(item).id).filter(x=>typeof x==="string").slice(0,30):[];
            return {running:true,models};
        }catch{return {running:false,models:[]};}
    };
    const [ollama,lmstudio]=await Promise.all([
        inspect("http://127.0.0.1:11434/api/tags","models"),inspect("http://127.0.0.1:1234/v1/models","data")
    ]);
    const memoryGiB=Math.round(os.totalmem()/1024**3);
    return {ollama,lmstudio,hardware:{architecture:os.arch(),logicalCpu:os.availableParallelism(),memoryGiB},
        suggestedClass:memoryGiB>=16?"Modèle quantifié 7–8B si la mémoire disponible le permet":"Modèle quantifié 1–3B",
        remoteAllowed:process.env.APIFORGE_ALLOW_REMOTE_MODELS==="1"};
}

export async function queryModel(
    provider:Exclude<Provider,"catalogue">, model:string, messages:Message[], consent:boolean, signal:AbortSignal,
    emit:(part:string)=>void
):Promise<Usage> {
    if(!/^[a-zA-Z0-9._:/-]{1,120}$/.test(model))throw new Error("Nom de modèle invalide");
    const config=provider==="openai-compatible"
        ? {url:localCompatibleUrl(process.env.APIFORGE_COMPATIBLE_MODEL_URL ?? ""),keyName:undefined}
        : configs[provider];
    if(config.keyName && (!consent || process.env.APIFORGE_ALLOW_REMOTE_MODELS!=="1")) {
        throw new Error("Autorisation et configuration explicites requises pour le modèle distant");
    }
    const key=config.keyName ? process.env[config.keyName] : undefined;
    if(config.keyName && !key)throw new Error("Identifiant du fournisseur distant absent");
    const headers:Record<string,string>={"Content-Type":"application/json"};
    let url=config.url;
    let body:unknown={model,messages,stream:false,max_tokens:600};
    if(provider==="ollama") body={model,messages,stream:true,options:{num_predict:600}};
    if(key)headers.Authorization="Bearer "+key;
    if(provider==="anthropic"){
        delete headers.Authorization;
        headers["x-api-key"]=key!;
        headers["anthropic-version"]="2023-06-01";
        body={model,max_tokens:600,system:messages.filter(m=>m.role==="system").map(m=>m.content).join("\n"),
            messages:messages.filter(m=>m.role!=="system")};
    }else if(provider==="gemini"){
        delete headers.Authorization;
        headers["x-goog-api-key"]=key!;
        url+=encodeURIComponent(model)+":generateContent";
        body={systemInstruction:{parts:[{text:messages.filter(m=>m.role==="system").map(m=>m.content).join("\n")}]},
            contents:messages.filter(m=>m.role!=="system").map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})),
            generationConfig:{maxOutputTokens:600}};
    }
    const response=await fetch(url,{method:"POST",headers,body:JSON.stringify(body),redirect:"error",
        signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])});
    if(!response.ok)throw new Error("Modèle indisponible (HTTP "+response.status+")");
    if(provider==="ollama" && response.body){
        const reader=response.body.getReader();
        const decoder=new TextDecoder();
        let pending="",bytes=0,finished=false;
        let usage:Usage={input:null,output:null};
        function line(input:string){
            if(!input.trim())return;
            const data=record(JSON.parse(input));
            if(data.error)throw new Error("Ollama a refusé la génération");
            const part=record(data.message).content;
            if(typeof part==="string")emit(part);
            if(data.done===true){finished=true;usage={input:tokens(data.prompt_eval_count),output:tokens(data.eval_count)};}
        }
        try {
            for(;;){
                const {done,value}=await reader.read();
                if(done)break;
                bytes+=value.byteLength;
                if(bytes>262144)throw new Truncated("Réponse du modèle trop grande");
                pending+=decoder.decode(value,{stream:true});
                const lines=pending.split("\n");
                pending=lines.pop()??"";
                for(const item of lines)line(item);
            }
            line(pending+decoder.decode());
            if(!finished)throw new Error("Flux Ollama incomplet");
            return usage;
        }finally{await reader.cancel().catch(()=>{});}
    }
    const result=record(await readJson(response));
    const usage=record(result.usage ?? result.usageMetadata);
    const output=provider==="anthropic"?first(result.content).text
        :provider==="gemini"?first(record(first(result.candidates).content).parts).text
        :record(first(result.choices).message).content;
    if(typeof output!=="string"||!output.trim())throw new Error("Réponse du modèle vide");
    emit(output);
    return {input:tokens(usage.prompt_tokens??usage.input_tokens??usage.promptTokenCount),
        output:tokens(usage.completion_tokens??usage.output_tokens??usage.candidatesTokenCount)};
}
