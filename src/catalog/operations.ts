import { createClient } from "redis";
import { pool } from "../database/pool";
import { activeEndpoint } from "../execution/policy";

async function redisStatus() {
    if (!process.env.REDIS_URL) return false;
    const client = createClient({url:process.env.REDIS_URL,socket:{connectTimeout:2000,reconnectStrategy:false}});
    client.on("error",()=>{});
    try {
        await client.connect();
        return await client.withAbortSignal(AbortSignal.timeout(2000)).ping() === "PONG";
    } catch { return false; }
    finally { if (client.isOpen) client.destroy(); }
}

export async function getDocumentationHistory(uid: string) {
    return (await pool.query(`SELECT checked_at AS "checkedAt",status,http_status AS "httpStatus",latency_ms AS "latencyMs",
         CASE WHEN error IS NULL THEN NULL WHEN error IN ('dns','timeout','tls','policy','size','network')
         THEN error ELSE 'network' END AS reason
         FROM documentation_history WHERE api_uid=$1 ORDER BY checked_at DESC LIMIT 20`,[uid])).rows;
}

export async function getOperations() {
    const [queues,endpoints,logs,mcp,quotas,redis] = await Promise.all([
        pool.query(`SELECT kind,state,count(*)::int AS count, count(DISTINCT api_uid)::int AS apis
            FROM catalog_jobs GROUP BY kind,state ORDER BY kind,state`),
        pool.query(`SELECT count(*)::int AS registered,
            count(*) FILTER(WHERE e.specification_url IS NOT NULL)::int AS discovered,
            count(*) FILTER(WHERE e.last_test_ok)::int AS functional,
            count(*) FILTER(WHERE ${activeEndpoint})::int AS active,
            count(DISTINCT e.api_uid) FILTER(WHERE ${activeEndpoint})::int AS "activeApis"
            FROM endpoints e JOIN apis a ON a.uid=e.api_uid JOIN verifications v ON v.api_uid=e.api_uid`),
        pool.query(`SELECT l.endpoint_id::text AS "endpointId",e.name,l.http_status AS "httpStatus",l.response_time AS "latencyMs",
            l.success,l.executed_at AS "executedAt" FROM execution_logs l LEFT JOIN endpoints e ON e.id=l.endpoint_id
            ORDER BY l.executed_at DESC,l.id DESC LIMIT 50`),
        pool.query("SELECT observed_at AS latest FROM mcp_activity WHERE event='stdio'"),
        pool.query(`SELECT hostname,spacing_ms AS "spacingMs",per_minute AS "perMinute",
            per_day AS "perDay",per_month AS "perMonth",source FROM provider_limits ORDER BY hostname`),
        redisStatus()
    ]);
    return {services:{postgres:true,redis,mcpLatest:mcp.rows[0]?.latest ?? null},queues:queues.rows,
        endpoints:endpoints.rows[0],logs:logs.rows,quotas:quotas.rows};
}
