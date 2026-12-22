import { z } from "zod";
import { pool } from "../database/pool";
import { argsSchema, buildUrl } from "../execution/parameters";

type Template = { extension:string; dependencies:string[]; code:(url:string)=>string };
const quote=(value:string)=>JSON.stringify(value);
const shell=(value:string)=>"'" + value.replaceAll("'","'\"'\"'") + "'";
const clientJs=(url:string)=>`export async function fetchApi() {
  const res = await fetch(${quote(url)}, { signal: AbortSignal.timeout(10000), redirect: "error" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}`;
const python=(url:string)=>`import json
from urllib.request import build_opener, HTTPRedirectHandler

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def fetch_api():
    with build_opener(NoRedirect()).open(${quote(url)}, timeout=10) as response:
        return json.load(response)`;
const java=(url:string)=>`var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create(${quote(url)}))
    .timeout(java.time.Duration.ofSeconds(10)).GET().build();
var result = java.net.http.HttpClient.newHttpClient().send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
if (result.statusCode() < 200 || result.statusCode() >= 300) throw new java.io.IOException("HTTP " + result.statusCode());
System.out.println(result.body());`;
const cs=(url:string)=>`using System.Net.Http;
using System;
using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(10) };
using var response = await client.GetAsync(${quote(url)});
response.EnsureSuccessStatusCode();
Console.WriteLine(await response.Content.ReadAsStringAsync());`;
const dart=(url:string)=>`import 'dart:io';
import 'dart:convert';
Future<dynamic> fetchApi() async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  try {
    final request = await client.getUrl(Uri.parse(${quote(url)}));
    request.followRedirects = false;
    final response = await request.close().timeout(const Duration(seconds: 10));
    if (response.statusCode < 200 || response.statusCode >= 300) throw HttpException('HTTP \${response.statusCode}');
    return jsonDecode(await utf8.decoder.bind(response).join().timeout(const Duration(seconds: 10)));
  } finally { client.close(force: true); }
}`;
const c=(url:string)=>`#include <curl/curl.h>
int main(void) {
    CURL *client = curl_easy_init();
    if (client == NULL) return 1;
    curl_easy_setopt(client, CURLOPT_URL, ${quote(url)});
    curl_easy_setopt(client, CURLOPT_TIMEOUT, 10L);
    curl_easy_setopt(client, CURLOPT_FAILONERROR, 1L);
    CURLcode code = curl_easy_perform(client);
    long status = 0;
    curl_easy_getinfo(client, CURLINFO_RESPONSE_CODE, &status);
    curl_easy_cleanup(client);
    return code == CURLE_OK && status >= 200 && status < 300 ? 0 : 1;
}`;
const curl=(url:string)=>`curl --silent --show-error --fail --max-time 10 --proto '=https' --url ${shell(url)}`;
const templates:Record<string,Template> = {
    javascript:{extension:"mjs",dependencies:["Node.js 22 ou navigateur moderne"],code:clientJs},
    typescript:{extension:"ts",dependencies:["TypeScript","Node.js 22"],code:clientJs},
    python:{extension:"py",dependencies:["Python 3"],code:u=>python(u)+"\n\nif __name__ == '__main__':\n    print(fetch_api())"},
    java:{extension:"java",dependencies:["JDK 17"],code:u=>"class Main { public static void main(String[] args) throws Exception {\n"+java(u)+"\n}}"},
    csharp:{extension:"cs",dependencies:[".NET 8"],code:cs},
    dart:{extension:"dart",dependencies:["Dart"],code:u=>dart(u)+"\nFuture<void> main() async => print(await fetchApi());"},
    c:{extension:"c",dependencies:["libcurl"],code:c},
    cpp:{extension:"cpp",dependencies:["libcurl"],code:c},
    curl:{extension:"sh",dependencies:["curl"],code:curl},
    bash:{extension:"sh",dependencies:["Bash","curl"],code:u=>"#!/usr/bin/env bash\nset -euo pipefail\n"+curl(u)},
    powershell:{extension:"ps1",dependencies:["Windows PowerShell 5.1 ou PowerShell 7"],code:u=>"$ErrorActionPreference = 'Stop'\nInvoke-RestMethod -Method Get -TimeoutSec 10 -MaximumRedirection 0 -Uri '"+u.replaceAll("'","''")+"'"},
    php:{extension:"php",dependencies:["PHP 8","ext-curl"],code:u=>`<?php
$client = curl_init(${quote(u)});
curl_setopt_array($client, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_FOLLOWLOCATION => false]);
$body = curl_exec($client);
$status = curl_getinfo($client, CURLINFO_RESPONSE_CODE);
curl_close($client);
if ($body === false || $status < 200 || $status >= 300) throw new RuntimeException("HTTP " . $status);
echo $body;`},
    go:{extension:"go",dependencies:["Go 1.21"],code:u=>`package main
import ("fmt"; "io"; "net/http"; "time")
func main() {
  client := &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
  res, err := client.Get(${quote(u)})
  if err != nil { panic(err) }
  defer res.Body.Close()
  if res.StatusCode < 200 || res.StatusCode >= 300 { panic(res.Status) }
  body, err := io.ReadAll(io.LimitReader(res.Body, 100000))
  if err != nil { panic(err) }
  fmt.Println(string(body))
}`},
    rust:{extension:"rs",dependencies:["reqwest avec feature blocking"],code:u=>`fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none()).build()?;
    let response = client.get(${quote(u)}).send()?;
    if !response.status().is_success() { return Err(format!("HTTP {}", response.status()).into()); }
    println!("{}", response.text()?);
    Ok(())
}`},
    kotlin:{extension:"kt",dependencies:["Kotlin/JVM","JDK 17"],code:u=>`fun main() {
  val request = java.net.http.HttpRequest.newBuilder(java.net.URI.create(${quote(u)})).timeout(java.time.Duration.ofSeconds(10)).build()
  val response = java.net.http.HttpClient.newHttpClient().send(request, java.net.http.HttpResponse.BodyHandlers.ofString())
  check(response.statusCode() in 200..299) { "HTTP \${response.statusCode()}" }
  println(response.body())
}`},
    react:{extension:"jsx",dependencies:["React"],code:u=>`import { useState } from "react";
${clientJs(u)}
export default function Sample() {
  const [result, setResult] = useState("");
  return <section><button onClick={async () => {
    try { setResult(JSON.stringify(await fetchApi(), null, 2)); }
    catch (error) { setResult(String(error)); }
  }}>Appeler l’API</button><pre>{result}</pre></section>;
}`},
    vue:{extension:"vue",dependencies:["Vue 3"],code:u=>`<script setup>
import { ref } from 'vue';
${clientJs(u).replace("export ","")}
const result=ref('');
async function load() { try { result.value=JSON.stringify(await fetchApi(),null,2); } catch(error) { result.value=String(error); } }
</script>
<template><button @click="load">Appeler l’API</button><pre>{{ result }}</pre></template>`},
    angular:{extension:"ts",dependencies:["Angular"],code:u=>`import { Injectable } from '@angular/core';
${clientJs(u)}
@Injectable({ providedIn: 'root' })
export class ApiService { load() { return fetchApi(); } }`},
    nextjs:{extension:"ts",dependencies:["Next.js App Router"],code:u=>clientJs(u)+"\nexport async function GET() { return Response.json(await fetchApi()); }"},
    express:{extension:"mjs",dependencies:["Express","Node.js 22"],code:u=>"import express from 'express';\n"+clientJs(u)+"\nconst app=express();\napp.get('/sample',async (req,res,next)=>{ try { res.json(await fetchApi()); } catch(error) { next(error); } });\napp.listen(3000,'127.0.0.1');"},
    laravel:{extension:"php",dependencies:["Laravel"],code:u=>`<?php
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
Route::get('/sample', function () {
    $result = Http::timeout(10)->withoutRedirecting()->get(${quote(u)});
    abort_unless($result->successful(), 502);
    return response()->json($result->json());
});`},
    flask:{extension:"py",dependencies:["Flask"],code:u=>"from flask import Flask, jsonify\n"+python(u)+"\napp=Flask(__name__)\n@app.get('/sample')\ndef sample():\n    return jsonify(fetch_api())"},
    fastapi:{extension:"py",dependencies:["FastAPI","uvicorn"],code:u=>"from fastapi import FastAPI\n"+python(u)+"\napp=FastAPI()\n@app.get('/sample')\ndef sample():\n    return fetch_api()"},
    spring:{extension:"java",dependencies:["Spring Boot Web","JDK 17"],code:u=>`@org.springframework.web.bind.annotation.RestController
class SampleController {
    @org.springframework.web.bind.annotation.GetMapping("/sample")
    public String sample() throws Exception {
${java(u).replace("System.out.println(result.body());","return result.body();")}
    }
}`},
    aspnet:{extension:"cs",dependencies:["ASP.NET Core"],code:u=>`var app=WebApplication.CreateBuilder(args).Build();
app.MapGet("/sample", async () => {
${cs(u).split("\n").slice(2).join("\n").replace("Console.WriteLine(await response.Content.ReadAsStringAsync());","return Results.Content(await response.Content.ReadAsStringAsync(), \"application/json\");")}
});
app.Run();`},
    flutter:{extension:"dart",dependencies:["Flutter"],code:u=>dart(u)+"\n// Passer fetchApi() comme future d’un FutureBuilder."}
};

export const integrationTargets=Object.keys(templates);
export const integrationInput=z.strictObject({endpointId:z.string().regex(/^\d{1,15}$/),target:z.string().refine(value=>Object.hasOwn(templates,value)),parameters:argsSchema.optional()});

export function renderIntegration(target:string,url:string) {
    const parsed=new URL(url);
    if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)throw new Error("URL d’intégration invalide");
    const template=templates[target];
    if(!template)throw new Error("Cible non prise en charge");
    return {filename:"apiforge-integration."+template.extension,code:template.code(parsed.href),dependencies:template.dependencies};
}

export async function generateIntegration(input:unknown) {
    const request=integrationInput.parse(input);
    const {rows:[endpoint]}=await pool.query(`
        SELECT e.name,e.url,e.parameters,e.specification_url,v.free_quota,v.pricing_source
        FROM endpoints e JOIN verifications v ON e.api_uid=v.api_uid
        WHERE e.id=$1 AND e.approved AND e.last_test_ok AND e.free_use_confirmed`,[request.endpointId]);
    if(!endpoint)throw new Error("Endpoint documenté et approuvé requis");
    const url=buildUrl(endpoint.url,endpoint.parameters,request.parameters ?? {});
    const generated=renderIntegration(request.target,url);
    return {...generated,
        environment:[],authentication:"Accès public sans identifiant pour cet endpoint.",parameters:endpoint.parameters,
        quota:endpoint.free_quota ?? null,source:endpoint.specification_url ?? endpoint.pricing_source,
        responseExample:{kind:"shape-only",httpStatus:200,body:"JSON selon le fournisseur"},
        tests:["Contrôler HTTP 2xx et JSON","Prévoir des réponses simulées HTTP 429 et 5xx","Vérifier le délai d’expiration"]};
}
