import { validateUrl } from "../security/client";
import { buildUrl, parameterSchema } from "./parameters";
import { z } from "zod";
import { parseDocument } from "yaml";

type JsonObject=Record<string,unknown>;
function isObject(value: unknown): value is JsonObject {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
function object(v:unknown):JsonObject{
    return isObject(v) ? v : {};
}

export function parseSpecification(body: string, fileOrUrl: string, contentType = ""): unknown {
    if (Buffer.byteLength(body) > 1024 * 1024) throw new Error("Spécification trop volumineuse");
    const text = body.replace(/^\uFEFF/,"");
    if (/[./]ya?ml(?:$|[?#])/i.test(fileOrUrl) || /ya?ml/i.test(contentType)) {
        const document = parseDocument(text,{uniqueKeys:true});
        if (document.errors.length || document.warnings.length) throw new Error("Spécification YAML invalide");
        return document.toJS({maxAliasCount:0});
    }
    return JSON.parse(text);
}

function queryRule(parameter: JsonObject): z.infer<typeof parameterSchema>[string] | undefined {
    const schema = isObject(parameter.schema) ? parameter.schema : parameter;
    if (Array.isArray(schema.enum) && schema.enum.length && schema.enum.every(x => typeof x === "string")) {
        return { type:"enum", values:schema.enum };
    }
    if ((schema.type === "integer" || schema.type === "number") && typeof schema.minimum === "number" && typeof schema.maximum === "number"
        && !schema.exclusiveMinimum && !schema.exclusiveMaximum && !schema.multipleOf) {
        return { type:"number", min:schema.minimum, max:schema.maximum, integer:schema.type==="integer" ? true : undefined };
    }
}
export function discoverOpenApi(uid:string,document:unknown,base:string, allowNwsUserAgent = false){
    if(!/^[a-f0-9]{64}$/.test(uid))throw Error("UID invalide");
    const root=object(document);
    if(typeof root.openapi!=="string"||!root.openapi.startsWith("3."))throw Error("OpenAPI 3 JSON attendu");
    const origin=validateUrl(base);
    if(origin.search||origin.hash)throw Error("Base sans query attendue");
    const candidates=[];
    for(const [path,item] of Object.entries(object(root.paths))){
        if(candidates.length>=100)break;
        if(!/^\/[a-zA-Z0-9/_~.-]+$/.test(path)||path.startsWith("//")||path.split("/").some(v=>v==="."||v===".."))continue;
        const p=object(item);
        if(!isObject(p.get))continue;
        const get=p.get;
        if("$ref" in get || "$ref" in p || "servers" in get || "servers" in p || "requestBody" in get)continue;
        // The NWS publicly documents an identifying User-Agent as a credential-free option.
        const security="security" in get ? get.security : "security" in root ? root.security : [];
        const schemes=object(object(root.components).securitySchemes);
        const userAgent=object(schemes.userAgent);
        const supportsPublicAccess=Array.isArray(security) && (security.length===0 || security.some(option => {
            if (!isObject(option)) return false;
            const keys=Object.keys(option);
            return keys.length===0 || (allowNwsUserAgent && origin.hostname==="api.weather.gov" && keys.length===1 &&
                keys[0]==="userAgent" && Array.isArray(option.userAgent) && option.userAgent.length===0 &&
                userAgent.type==="apiKey" && userAgent.in==="header" &&
                typeof userAgent.name==="string" && userAgent.name.toLowerCase()==="user-agent");
        }));
        if(!supportsPublicAccess)continue;
        if (("parameters" in p && !Array.isArray(p.parameters)) ||
            ("parameters" in get && !Array.isArray(get.parameters))) continue;
        const declared=[...(Array.isArray(p.parameters)?p.parameters:[]),...(Array.isArray(get.parameters)?get.parameters:[])]
            .map(parameter => {
                if (!isObject(parameter) || !("$ref" in parameter)) return parameter;
                const ref = typeof parameter.$ref==="string" ? /^#\/components\/parameters\/([a-z0-9._-]+)$/i.exec(parameter.$ref) : null;
                const components=object(object(root.components).parameters);
                return ref && Object.hasOwn(components,ref[1]) ? components[ref[1]] : null;
            });
        if(declared.some(t=>!isObject(t)||t.required===true||"$ref" in t||!["query","header"].includes(String(t.in))))continue;
        const url=new URL(origin.href);
        url.pathname=origin.pathname.replace(/\/$/,"")+path;
        const parameters = Object.fromEntries(declared.flatMap(t => {
            if (t.in !== "query" || t.deprecated === true) return [];
            const rule = queryRule(t);
            return rule && typeof t.name === "string" ? [[t.name,rule]] : [];
        }));
        const parsed = parameterSchema.safeParse(parameters);
        candidates.push({uid,name:String(get.summary??get.operationId??path).slice(0,100),url:url.href,parameters:parsed.success ? parsed.data : {}});
    }
    return candidates;
}

export function discoverSpecification(uid: string, document: unknown, source: string, base?: string) {
    const root = object(document);
    if (typeof root.openapi === "string" && root.openapi.startsWith("3.")) {
        const server = Array.isArray(root.servers) ? object(root.servers[0]).url : undefined;
        const origin = base ?? (typeof server === "string" && !server.includes("{") ? new URL(server, source).href : undefined);
        if (!origin) return [];
        return discoverOpenApi(uid, root, origin, source === "https://api.weather.gov/openapi.json");
    }
    if (root.swagger === "2.0") {
        const schemes = Array.isArray(root.schemes) ? root.schemes : [new URL(source).protocol.slice(0,-1)];
        if (!base && !schemes.includes("https")) return [];
        const host = typeof root.host === "string" ? root.host : new URL(source).host;
        const basePath = typeof root.basePath === "string" && root.basePath.startsWith("/") ? root.basePath : "/";
        return discoverOpenApi(uid, { ...root, openapi:"3.0.0" }, base ?? "https://" + host + basePath);
    }
    const schema = object(root.info).schema;
    if (typeof schema !== "string" || !/^https:\/\/schema\.getpostman\.com\/json\/collection\/v2\.[01]\.0\//.test(schema)) return null;
    const candidates: ReturnType<typeof discoverOpenApi> = [];
    const isPublic = (auth: unknown) => auth == null || object(auth).type === "noauth";
    function walk(items: unknown, depth: number) {
        if (!Array.isArray(items) || depth > 8) return;
        for (const value of items.slice(0,100)) {
            if (candidates.length >= 100) return;
            const item = object(value), request = object(item.request);
            if (!isPublic(item.auth) || !isPublic(request.auth) || item.event || request.body) continue;
            walk(item.item, depth + 1);
            const raw = typeof request.url === "string" ? request.url : object(request.url).raw;
            if (request.method !== "GET" || typeof raw !== "string" || raw.includes("{")
                || !raw.startsWith("https://") || (Array.isArray(request.header) && request.header.length)) continue;
            try {
                const url = buildUrl(raw, {}, {});
                if (url.length <= 2048) candidates.push({uid,name:String(item.name ?? "GET").slice(0,100),url,parameters:{}});
            } catch {
                // Unsupported URLs remain out of the executable registry.
            }
        }
    }
    if (isPublic(root.auth) && !root.event) walk(root.item,0);
    return candidates;
}
