import { createHash } from "node:crypto";
import { pool } from "../database/pool";
import { safeGet } from "../security/client";
import { buildUrl } from "./parameters";
import { activeEndpoint } from "./policy";
import { executionCache, takeQuota } from "./quota";

export function parseJsonResponse(response: Awaited<ReturnType<typeof safeGet>>): unknown {
    if (response.status < 200 || response.status >= 300 ||
        !/^application\/(?:[\w.+-]*\+)?json(?:;|$)/i.test(response.contentType) ||
        Buffer.byteLength(response.body) > 100000) {
        throw new Error("Réponse externe non exploitable");
    }
    const data: unknown = JSON.parse(response.body);
    if (new URL(response.url).hostname === "opentdb.com" && new URL(response.url).pathname === "/api.php") {
        const result = data as {response_code?:unknown;results?:unknown};
        if (!result || result.response_code !== 0 || !Array.isArray(result.results)) {
            throw new Error("Open Trivia DB a refusé la requête");
        }
        return { ...result, attribution:"Open Trivia DB", license:"https://creativecommons.org/licenses/by-sa/4.0/" };
    }
    return data;
}

export async function executeEndpoint(id: string, args: unknown = {}) {
    if (!/^\d{1,15}$/.test(id)) throw new Error("Identifiant invalide");
    const {redis,namespace} = executionCache();

    const client = await pool.connect();
    let endpointFound = false;
    let status: number | null = null;
    let ms: number | null = null;
    try {
        await client.query("BEGIN");
        const { rows: [endpoint] } = await client.query(
            `SELECT e.url,e.parameters FROM endpoints e
             JOIN verifications v ON v.api_uid=e.api_uid JOIN apis a ON a.uid=e.api_uid
             WHERE e.id=$1 AND ${activeEndpoint}
             FOR SHARE OF v, a, e`, [id]);
        if (!endpoint) throw new Error("Endpoint non autorisé ou tarif à revoir");
        endpointFound = true;
        const url = buildUrl(endpoint.url, endpoint.parameters, args);
        await redis.connect();
        const key = namespace + ":response:" + createHash("sha256").update(id + "\0" + url).digest("hex");
        const cached = await redis.withAbortSignal(AbortSignal.timeout(3000)).get(key);
        if (cached !== null) {
            const data: unknown = JSON.parse(cached);
            await client.query("COMMIT");
            return { cached: true, status: 200, data, sourceUrl: endpoint.url };
        }

        await takeQuota(client,redis,namespace,url);
        const result = await safeGet(url, { followRedirects: false,maxBytes:100000 });
        status = result.status;
        ms = result.ms;
        const data = parseJsonResponse(result);
        await redis.withAbortSignal(AbortSignal.timeout(3000)).set(key, JSON.stringify(data), { EX: 300 });
        await client.query("INSERT INTO execution_logs(endpoint_id,http_status,response_time,success) VALUES($1,$2,$3,true)", [id, status, ms]);
        await client.query("COMMIT");
        return { cached: false, status, data, sourceUrl: endpoint.url };
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        if (endpointFound) {
            await client.query(
                "INSERT INTO execution_logs(endpoint_id,http_status,response_time,success,error) VALUES($1,$2,$3,false,$4)",
                [id, status, ms, "Échec exécution"]
            ).catch(() => {});
        }
        throw error;
    } finally {
        if (redis.isOpen) redis.destroy();
        client.release();
    }
}
