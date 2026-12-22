import { z } from "zod";
import { pool } from "../database/pool";
import { addResearchSource, jobKinds, runResearch, scheduleStalePricing, seedResearch } from "./research";
import { setTimeout as delay } from "node:timers/promises";

async function runMaintenance(watch: boolean, limit: number, interval: number) {
    const stop = new AbortController();
    const interrupt = () => stop.abort();
    process.once("SIGINT",interrupt);
    process.once("SIGTERM",interrupt);
    try {
        do {
            try {
                await seedResearch();
                await scheduleStalePricing();
                for (const kind of ["documentation","pricing","discovery"] as const) {
                    if (stop.signal.aborted) break;
                    console.log(kind,await runResearch(kind,limit,stop.signal));
                }
            } catch (error) {
                if (!watch) throw error;
                console.error("Lot interrompu. Reprise au prochain cycle.");
            }
            if (watch && !stop.signal.aborted) await delay(interval,undefined,{signal:stop.signal}).catch(error=>{
                if (!stop.signal.aborted) throw error;
            });
        } while (watch && !stop.signal.aborted);
    } finally {
        process.removeListener("SIGINT",interrupt);
        process.removeListener("SIGTERM",interrupt);
    }
}

async function main() {
    const [command, kind, value, source, flag] = process.argv.slice(2);
    if (command === "seed") {
        console.log("Tâches ajoutées :", (await seedResearch()).rowCount);
    } else if (command === "refresh-pricing") {
        await seedResearch();
        const result = await scheduleStalePricing();
        console.log("Tâches tarifaires à actualiser :",result.rowCount);
    } else if (command === "run") {
        console.log(await runResearch(jobKinds.parse(kind),z.coerce.number().int().min(1).max(100).parse(value ?? 10)));
    } else if (command === "source" && source) {
        await addResearchSource(value,jobKinds.parse(kind),source,flag==="--refresh");
        console.log("Source ajoutée à la file");
    } else if (command === "maintenance" || command === "watch") {
        await runMaintenance(command==="watch",z.coerce.number().int().min(1).max(100).parse(kind ?? 10),
            z.coerce.number().int().min(60).max(86400).parse(value ?? 300)*1000);
    } else if (command === "list") {
        const type = jobKinds.parse(kind);
        console.log(JSON.stringify((await pool.query(
            "SELECT api_uid,source,attempted_at,http_status,result FROM catalog_job_attempts WHERE kind=$1 ORDER BY id DESC LIMIT 50", [type]
        )).rows,null,2));
    } else {
        throw new Error("Commandes : seed | refresh-pricing | run <type> [limite] | source <type> <UID> <URL> | list <type> | maintenance [taille] | watch [taille] [intervalle-s]");
    }
}
main().catch(error => {
    console.error(typeof error?.code === "string" ? error.code : error.message);
    process.exitCode = 1;
}).finally(() => pool.end());
