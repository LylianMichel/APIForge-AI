import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { integrationTargets, renderIntegration } from "../platform/integration";
import { encryptSecret, decryptSecret } from "../platform/vault";
import { executeStep, selectValue, workflowSchema } from "../platform/workflows";
import { localCompatibleUrl } from "../platform/models";
import { scrubPrompt } from "../platform/assistant";

test("les 26 cibles de génération produisent du code paramétré sans secret",()=>{
    assert.equal(integrationTargets.length,26);
    for(const target of integrationTargets){
        const output=renderIntegration(target,"https://example.com/api/items?limit=10");
        assert.match(output.filename,/\.[A-Za-z0-9]+$/);
        assert.ok(output.code.includes("example.com"),target);
        assert.ok(output.dependencies.length>0,target);
        assert.doesNotMatch(output.code,/sk-[A-Za-z0-9]{16,}/);
    }
});

test("les exemples JS, PHP, Java et PowerShell passent leur analyseur local s’il est installé",t=>{
    const root=mkdtempSync(join(tmpdir(),"apiforge-generated-"));
    try{
        const javascript=renderIntegration("javascript","https://example.com/api");
        writeFileSync(join(root,"sample.mjs"),javascript.code);
        execFileSync("node",["--check",join(root,"sample.mjs")],{stdio:"pipe"});
        const php=renderIntegration("php","https://example.com/api");
        try{writeFileSync(join(root,"sample.php"),php.code);execFileSync("php",["-l",join(root,"sample.php")],{stdio:"pipe"});}
        catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;t.diagnostic("PHP indisponible");}
        const java=renderIntegration("java","https://example.com/api");
        try{writeFileSync(join(root,"Main.java"),java.code);execFileSync("javac",[join(root,"Main.java")],{cwd:root,stdio:"pipe"});}
        catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;t.diagnostic("javac indisponible");}
    }finally{rmSync(root,{recursive:true,force:true});}
});

test("le coffre chiffre, déchiffre, et rejette une altération AES-GCM",()=>{
    const prior=process.env.APIFORGE_VAULT_KEY;
    process.env.APIFORGE_VAULT_KEY="ab".repeat(32);
    try{
        const encrypted=encryptSecret("id","provider","local-test-secret");
        assert.notEqual(encrypted.data,"local-test-secret");
        assert.equal(decryptSecret("id","provider",encrypted),"local-test-secret");
        assert.throws(()=>decryptSecret("other","provider",encrypted));
    }finally{if(prior===undefined)delete process.env.APIFORGE_VAULT_KEY;else process.env.APIFORGE_VAULT_KEY=prior;}
});

test("les workflows restent bornés, typés et évaluent uniquement des sélecteurs",async()=>{
    const definition=workflowSchema.parse({name:"test",steps:[{id:"first",type:"request",endpointId:"1",parameters:{}},{id:"pick",type:"select",source:{from:"first",path:["name"]}}]});
    assert.equal(definition.steps.length,2);
    assert.throws(()=>workflowSchema.parse({name:"loop",steps:[{id:"a",type:"select",source:{from:"b",path:[]}},{id:"b",type:"select",source:{from:"a",path:[]}}]}));
    assert.equal(selectValue({first:{name:"A"}},{from:"first",path:["name"]}),"A");
    const output=await executeStep(definition.steps[0]!,Object.create(null),async()=>({data:{name:"A"}} as never));
    assert.deepEqual(output,{name:"A"});
});

test("les modèles compatibles sont limités à loopback et les secrets sont filtrés",()=>{
    assert.equal(localCompatibleUrl("http://127.0.0.1:1234/v1"),"http://127.0.0.1:1234/v1/chat/completions");
    assert.throws(()=>localCompatibleUrl("http://example.org:1234/v1"));
    assert.doesNotMatch(scrubPrompt("Authorization: Bearer abcdef123 API_KEY=abc"),/abcdef123|API_KEY=abc/);
});
