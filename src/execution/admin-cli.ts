import fs from "node:fs";
import { pool } from "../database/pool";
import { pricingQueue, savePricing } from "../verification/pricing";
import { approveEndpoint, disableEndpoint, listEndpoints, registerEndpoint } from "./registry";
import { executeEndpoint } from "./execute";
import { discoverSpecification, parseSpecification } from "./discovery";
import { initialEndpoints, initialReviews } from "./starter";
import { z } from "zod";
import { activeEndpoint } from "./policy";

const read=(file:string)=>JSON.parse(fs.readFileSync(file,"utf8").replace(/^\uFEFF/,""));
async function main(){
    const [cmd,arg,extra]=process.argv.slice(2);
    switch(cmd){
        case "discover": {
            const base=process.argv[4], uid=process.argv[5];
            const candidates=discoverSpecification(uid,parseSpecification(fs.readFileSync(arg,"utf8"),arg),base,base);
            if (!candidates) throw new Error("OpenAPI, Swagger ou Postman attendu");
            for(const candidate of candidates) console.log(candidate.name,await registerEndpoint(candidate));
            console.log("Candidats non approuvés :",candidates.length);break;
        }
        case "queue": {
            const n=Number(arg??100); if(!Number.isInteger(n)||n<1||n>5000)throw Error("Limite 1–5000");
            console.log(JSON.stringify(await pricingQueue(n),null,2));break;
        }
        case "review": await savePricing(read(arg)); console.log("Tarif enregistré");break;
        case "register": console.log(await registerEndpoint(read(arg)));break;
        case "approve": await approveEndpoint(arg, extra === "--confirm-free-use");console.log("Endpoint actif");break;
        case "disable": await disableEndpoint(arg);console.log("Endpoint désactivé");break;
        case "recheck": {
            const limit = z.coerce.number().int().min(1).max(10).parse(arg ?? 5);
            const {rows} = await pool.query<{id:string}>(`
                SELECT e.id FROM endpoints e JOIN apis a ON e.api_uid=a.uid
                JOIN verifications v ON v.api_uid=a.uid
                WHERE ${activeEndpoint} AND e.tested_at<now()-interval '7 days'
                ORDER BY e.tested_at,e.id LIMIT $1`,[limit]);
            for(const {id} of rows){
                try { await approveEndpoint(id,true); console.log(id,"Contrôle réussi"); }
                catch { console.log(id,"Contrôle refusé ou indisponible"); }
            }
            break;
        }
        case "list": console.table(await listEndpoints(undefined,false));break;
        case "run": console.log(JSON.stringify(await executeEndpoint(arg,extra?JSON.parse(extra):{}),null,2));break;
        case "starter": {
            // Do not replace previous operator pricing decisions and do not silently approve.
            for(const r of initialReviews){
                await savePricing(r, true);
            }
            for(const e of initialEndpoints){
                if((await pool.query("SELECT 1 FROM apis WHERE uid=$1",[e.uid])).rowCount) console.log(e.name,await registerEndpoint(e));
            }
            break;
        }
        default:throw Error("Commandes : starter | discover fichier.json base uid | queue [limite] | review fichier.json | register fichier.json | list | approve ID --confirm-free-use | disable ID | recheck [limite] | run ID [JSON]");
    }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());
