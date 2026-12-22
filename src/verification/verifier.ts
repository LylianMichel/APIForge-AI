import { setTimeout as delay } from "node:timers/promises";
import { pool } from "../database/pool";
import { checkAvailability } from "./availability";
import { getPendingApis, saveDocumentationCheck } from "./database-repository";

export async function verifyApis(limit: number, refreshStale = false) {
    const client = await pool.connect();
    const interruption = new AbortController();
    const onError = () => interruption.abort(new Error("Connexion PostgreSQL perdue"));
    client.on("error", onError);
    try {
        const { rows: [job] } = await client.query("SELECT pg_try_advisory_lock(174322) AS acquired");
        if (!job.acquired) throw new Error("Une vérification PostgreSQL est déjà en cours");

        const apis = await getPendingApis(client, limit, refreshStale);
        const stats = { total: apis.length, online: 0, offline: 0, restricted: 0, unknown: 0 };

        for (const [index, api] of apis.entries()) {
            interruption.signal.throwIfAborted();
            const result = await checkAvailability(api.documentation_url);
            await saveDocumentationCheck(client, api.uid, result);
            stats[result.status]++;
            console.log(`[${index + 1}/${apis.length}] ${api.name} | ${result.status} | HTTP ${result.httpStatus ?? "N/A"} | ${result.responseTime ?? "N/A"} ms`);
            if (index + 1 < apis.length) {
                if (result.httpStatus === 429) console.log("Limite distante atteinte. Pause de 60 s.");
                await delay(result.httpStatus === 429 ? 60000 : 1000, undefined, { signal: interruption.signal });
            }
        }
        return stats;
    } finally {
        client.removeListener("error", onError);
        // Closing the dedicated session releases the advisory lock.
        client.release(true);
    }
}
