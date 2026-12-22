import { z } from "zod";
import { pool } from "../database/pool";
import { safeGet } from "../security/client";
import { buildUrl, parameterSchema } from "./parameters";
import { activeEndpoint, recentFreePricing } from "./policy";
import { parseJsonResponse } from "./execute";
import { executionCache, takeQuota } from "./quota";

export const endpointSchema = z.strictObject({
    uid: z.string().regex(/^[a-f0-9]{64}$/),
    name: z.string().trim().min(1).max(100),
    url: z.string().url().max(2048),
    parameters: parameterSchema.default({}),
    specificationUrl: z.string().url().max(2048).optional()
});

export async function registerEndpoint(input: unknown, database: Pick<typeof pool,"query"> = pool) {
    const endpoint = endpointSchema.parse(input);
    const url = buildUrl(endpoint.url, endpoint.parameters, {});
    const result = await database.query(
        "INSERT INTO endpoints(api_uid,name,url,parameters,specification_url) VALUES($1,$2,$3,$4,$5) ON CONFLICT(api_uid,url,method) DO NOTHING RETURNING id",
        [endpoint.uid, endpoint.name, url, JSON.stringify(endpoint.parameters), endpoint.specificationUrl ?? null]
    );
    return { ...(result.rows[0] ?? (await database.query(
        "SELECT id FROM endpoints WHERE api_uid=$1 AND url=$2 AND method='GET'", [endpoint.uid, url]
    )).rows[0]), inserted: Boolean(result.rowCount) };
}

export async function listEndpoints(uid?: string, onlyActive = true) {
    return (await pool.query(
        `SELECT e.id::text,e.api_uid AS "apiUid",a.name AS "apiName",e.name,e.url,e.parameters,
            e.approved,e.enabled,e.tested_at AS "testedAt",e.last_test_ok AS "lastTestOk",v.pricing,
            COALESCE((${activeEndpoint}),false) AS active
         FROM endpoints e JOIN apis a ON e.api_uid=a.uid JOIN verifications v ON v.api_uid=a.uid
         WHERE ($1::text IS NULL OR e.api_uid=$1) AND (NOT $2::boolean OR (${activeEndpoint}))
         ORDER BY e.id LIMIT 100`, [uid ?? null, onlyActive]
    )).rows;
}

export async function approveEndpoint(id: string, confirmFreeUse: boolean) {
    if (!/^\d{1,15}$/.test(id) || !confirmFreeUse) {
        throw new Error("Identifiant et option --confirm-free-use requis après relecture de l’URL, des paramètres et des conditions du fournisseur");
    }
    const {redis,namespace} = executionCache();
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const { rows: [pricing] } = await client.query(
            `SELECT v.api_uid FROM verifications v JOIN apis a ON a.uid=v.api_uid
             JOIN endpoints e ON e.api_uid=v.api_uid
             WHERE e.id=$1 AND ${recentFreePricing} FOR SHARE OF v,a`, [id]);
        if (!pricing) throw new Error("Tarif gratuit récent et accès sans authentification exigés");
        const { rows: [endpoint] } = await client.query(
            "SELECT url,parameters FROM endpoints WHERE id=$1 AND api_uid=$2 AND method='GET' FOR UPDATE",
            [id, pricing.api_uid]);
        if (!endpoint) throw new Error("Endpoint introuvable");
        const url = buildUrl(endpoint.url, endpoint.parameters, {});
        await redis.connect();
        await takeQuota(client,redis,namespace,url);
        let ok = false;
        try {
            parseJsonResponse(await safeGet(url, { followRedirects: false,maxBytes:100000 }));
            ok = true;
        } catch {
            // A failed probe revokes the active state before reporting the failure.
        }
        await client.query(
            "UPDATE endpoints SET tested_at=clock_timestamp(),last_test_ok=$2,approved=$2,enabled=$2,free_use_confirmed=$2 WHERE id=$1", [id, ok]
        );
        await client.query("COMMIT");
        if (!ok) throw new Error("Endpoint non validé. Réponse JSON 2xx requise.");
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
    } finally {
        if (redis.isOpen) redis.destroy();
        client.release();
    }
}

export async function disableEndpoint(id: string) {
    if (!/^\d{1,15}$/.test(id)) throw new Error("Identifiant invalide");
    const result = await pool.query("UPDATE endpoints SET enabled=false WHERE id=$1", [id]);
    if (!result.rowCount) throw new Error("Endpoint introuvable");
}
