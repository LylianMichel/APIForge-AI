type Obj = Record<string,unknown>;
type Input = {name:string; required:boolean; type:string};
type Entry = {protocol:"rest"|"graphql"|"mcp"; operationKey:string; method:string; path:string; auth:"required"|"none"|"unknown"; parameters:Input[]};
const record = (value:unknown):Obj => value && typeof value==="object" && !Array.isArray(value) ? value as Obj : {};
const array = (value:unknown):unknown[] => Array.isArray(value) ? value : [];
const namePattern = /^[a-zA-Z_][a-zA-Z0-9_.-]{0,119}$/;

export function inventoryOperations(document:unknown) {
    const root=record(document);
    const entries:Entry[]=[];
    const rest = typeof root.openapi==="string" && root.openapi.startsWith("3.") || root.swagger==="2.0";
    if (rest) {
        const mergetypes = Object.assign(Object.create(null),record(root.parameters),record(record(root.components).parameters)) as Obj;
        for (const [path,block] of Object.entries(record(root.paths)).slice(0,200)) {
            if (!/^\/[A-Za-z0-9_~./{}-]{0,511}$/.test(path) || path.startsWith("//")) continue;
            const item=record(block);
            for (const [method,spec] of Object.entries(item)) {
                if (!/^(get|post|put|delete|patch|head|options|trace)$/i.test(method)
                    || !spec || typeof spec!=="object" || Array.isArray(spec)) continue;
                const op=record(spec);
                const requirements=op.security ?? root.security ?? [];
                const auth=!Array.isArray(requirements) ? "unknown"
                    : requirements.length===0 || requirements.some(option=>option && typeof option==="object" && !Object.keys(option).length)
                    ? "none" : "required";
                const parameters=new Map<string,Input>();
                for (const raw of [...array(item.parameters),...array(op.parameters)].slice(0,80)) {
                    const value=record(raw);
                    const ref=typeof value.$ref==="string" ? /^#\/(?:components\/)?parameters\/([A-Za-z0-9_.-]+)$/.exec(value.$ref) : null;
                    const parameter = ref ? record(mergetypes[ref[1]]) : value;
                    if (typeof parameter.name!=="string" || !namePattern.test(parameter.name)) continue;
                    const position = typeof parameter.in==="string" ? parameter.in : "unknown";
                    const schema=record(parameter.schema);
                    const type=schema.type ?? parameter.type;
                    parameters.set(position+":"+parameter.name,{
                        name:parameter.name,required:position==="path" || parameter.required===true,
                        type:position+":"+ (typeof type==="string" && namePattern.test(type) ? type : "unknown")
                    });
                }
                if (op.requestBody) parameters.set("body",{name:"body",type:"body",required:record(op.requestBody).required===true});
                entries.push({protocol:"rest",operationKey:method.toUpperCase()+" "+path,method:method.toUpperCase(),path,auth,parameters:[...parameters.values()]});
            }
        }
        return entries.slice(0,300);
    }
    if (typeof record(root.info).schema==="string" && String(record(root.info).schema).startsWith("https://schema.getpostman.com/json/collection/")) {
        function walk(items:unknown, inherited:Entry["auth"], depth:number) {
            if(depth>8)return;
            for(const raw of array(items).slice(0,100)){
                if(entries.length>=300)return;
                const item=record(raw),request=record(item.request);
                const authValue=request.auth ?? item.auth;
                const auth=authValue==null ? inherited : record(authValue).type==="noauth" ? "none" : "required";
                walk(item.item,auth,depth+1);
                const url=typeof request.url==="string" ? request.url : record(request.url).raw;
                const method=String(request.method ?? "");
                if(typeof url!=="string" || !/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(method))continue;
                try {
                    const target=new URL(url);
                    if(target.username||target.password||target.protocol!=="https:"||!/^\/[A-Za-z0-9_~./{}%-]{0,511}$/.test(target.pathname))continue;
                    const key=method+" "+target.origin+target.pathname;
                    entries.push({protocol:"rest",operationKey:key,method,path:target.origin+target.pathname,auth,
                        parameters:[...new Set(target.searchParams.keys())].filter(name=>namePattern.test(name)).slice(0,30)
                            .map(name=>({name,required:false,type:"query:unknown"}))});
                } catch { /* Template variables without an absolute server stay unclassified. */ }
            }
        }
        walk(root.item,root.auth==null || record(root.auth).type==="noauth" ? "none" : "required",0);
        return entries;
    }
    const graph=record(record(root.data).__schema ?? root.__schema);
    const types=array(graph.types).map(record);
    for (const kind of ["query","mutation","subscription"]) {
        const graphType=types.find(type=>type.name===record(graph[kind+"Type"]).name);
        for (const field of array(graphType?.fields).map(record).slice(0,100)) {
            if (typeof field.name!=="string" || !namePattern.test(field.name)) continue;
            entries.push({protocol:"graphql",operationKey:kind+"."+field.name,method:kind,path:field.name,auth:"unknown",
                parameters:array(field.args).map(record).flatMap(arg=>typeof arg.name==="string" && namePattern.test(arg.name)
                    ? [{name:arg.name,required:record(arg.type).kind==="NON_NULL" && arg.defaultValue==null,type:"graphql"}] : []).slice(0,30)});
        }
    }
    const tools=array(record(root.result).tools ?? root.tools);
    for (const tool of tools.map(record).slice(0,100)) {
        const schema=record(tool.inputSchema);
        if (typeof tool.name!=="string" || !namePattern.test(tool.name) || schema.type!=="object") continue;
        entries.push({protocol:"mcp",operationKey:tool.name,method:"tools/call",path:tool.name,auth:"unknown",
            parameters:Object.entries(record(schema.properties)).filter(([name])=>namePattern.test(name)).slice(0,30)
                .map(([name,value])=>({name,required:array(schema.required).includes(name),type:String(record(value).type ?? "unknown").slice(0,40)}))});
    }
    return entries.slice(0,300);
}
