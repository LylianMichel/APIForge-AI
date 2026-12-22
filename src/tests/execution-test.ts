import assert from "node:assert/strict";
import { buildUrl } from "../execution/parameters";
import { initialEndpoints } from "../execution/starter";
const base="https://example.com/data?fixed=1";
const rules={q:{type:"text",max:20},limit:{type:"number",min:1,max:10}};
assert.equal(new URL(buildUrl(base,rules,{q:"x&admin=true",limit:5})).searchParams.get("q"),"x&admin=true");
assert.throws(()=>buildUrl(base,rules,{url:"https://localhost"}));
assert.throws(()=>buildUrl(base,rules,{limit:100}));
assert.throws(()=>buildUrl(base,rules,{q:"a\n"}));
assert.throws(()=>buildUrl("https://127.0.0.1",{},{}));
assert.throws(()=>buildUrl("http://example.com",{},{}));
assert.throws(()=>buildUrl("https://example.com/?api-key=placeholder",{},{}));
assert.throws(()=>buildUrl(base,{limit:{type:"number",min:10,max:1}},{}));
for(const e of initialEndpoints)assert.equal(new URL(buildUrl(e.url,e.parameters,{})).protocol,"https:");
console.log("Tests paramètres et registre OK");

import { discoverOpenApi, discoverSpecification, parseSpecification } from "../execution/discovery";
const found=discoverOpenApi("a".repeat(64),{openapi:"3.0.0",paths:{"/items":{get:{}},"/items/{id}":{get:{}},"/secret":{get:{security:[{key:[]}]}},"/write":{post:{}},"//evil.example":{get:{}},"/missing":{get:{parameters:[{required:true,in:"query"}]}}}},"https://api.example.com/v1");
assert.deepEqual(found.map(e=>e.url),["https://api.example.com/v1/items"]);
assert.deepEqual(discoverOpenApi("a".repeat(64),{
    openapi:"3.0.0", security:null,
    paths:{"/invalid":{get:true},"/malformed":{get:{security:[] ,parameters:{}}},"/inherited":{get:{}}}
},"https://api.example.com"),[]);
console.log("Découverte OpenAPI filtrée OK");
const uid = "b".repeat(64);
const yaml = [
    "openapi: 3.0.0","servers:","  - url: https://api.example.com/v1","paths:","  /items:",
    "    get:","      parameters:","        - name: limit","          in: query","          schema:",
    "            type: integer","            minimum: 1","            maximum: 10"
].join("\n");
const [candidate] = discoverSpecification(uid,parseSpecification(yaml,"openapi.yaml"),"https://api.example.com/openapi.yaml") ?? [];
assert.equal(candidate.url,"https://api.example.com/v1/items");
assert.throws(()=>buildUrl(candidate.url,candidate.parameters,{limit:1.5}));
assert.deepEqual(discoverSpecification(uid,{
    swagger:"2.0",schemes:["https"],host:"api.example.com",basePath:"/v2",paths:{"/list":{get:{}}}
},"https://example.com/swagger.json")?.map(e=>e.url),["https://api.example.com/v2/list"]);
assert.deepEqual(discoverSpecification(uid,{
    info:{schema:"https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
    item:[{name:"Lecture",request:{method:"GET",url:"https://api.example.com/list"}},
        {name:"Écriture",request:{method:"POST",url:"https://api.example.com/list"}}]
},"https://example.com/postman.json")?.map(e=>e.url),["https://api.example.com/list"]);
console.log("Swagger, YAML et Postman OK");

import { inventoryOperations } from "../execution/inventory";
const inventory=inventoryOperations({openapi:"3.0.0",security:[{key:[]}],paths:{"/items/{id}":{
    parameters:[{name:"id",in:"path",schema:{type:"integer"}}],post:{requestBody:{required:true}},get:{security:[]}
}}});
assert.equal(inventory[0].auth,"required");
assert.deepEqual(inventory[0].parameters.map(p=>[p.name,p.required]),[["id",true],["body",true]]);
assert.equal(inventory[1].auth,"none");
assert.equal(inventoryOperations({tools:[{name:"lookup",inputSchema:{type:"object",properties:{id:{type:"string"}},required:["id"]}}]})[0].protocol,"mcp");
assert.equal(inventoryOperations({data:{__schema:{queryType:{name:"Query"},types:[{name:"Query",fields:[{name:"lookup"}]}]}}})[0].protocol,"graphql");
