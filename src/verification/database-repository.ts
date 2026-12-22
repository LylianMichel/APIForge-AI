import type { PoolClient } from "pg";
import type { AvailabilityResult } from "./availability";

export async function getPendingApis(client: PoolClient, limit: number, refreshStale: boolean) {
    return (await client.query(
        `SELECT a.uid, a.name, a.documentation_url
         FROM apis a JOIN verifications v ON v.api_uid = a.uid
         WHERE v.checked_at IS NULL
            OR ($2::boolean AND v.checked_at < NOW() - INTERVAL '7 days')
         ORDER BY v.checked_at ASC NULLS FIRST, a.catalog_id, a.uid
         LIMIT $1`, [limit, refreshStale]
    )).rows;
}

export async function saveDocumentationCheck(client: PoolClient, uid: string, result: AvailabilityResult) {
    await client.query(`
        WITH saved AS (
            UPDATE verifications SET documentation_status=$2,http_status=$3,response_time=$4,
                error=$5,checked_at=clock_timestamp()
            WHERE api_uid=$1
            RETURNING api_uid,checked_at
        )
        INSERT INTO documentation_history(api_uid,checked_at,url,final_url,status,http_status,latency_ms,error)
        SELECT saved.api_uid,saved.checked_at,COALESCE($7,a.documentation_url),$6,$2,$3,$4,$5
        FROM saved JOIN apis a ON saved.api_uid=a.uid
    `,[uid,result.status,result.httpStatus,result.responseTime,result.error,result.finalUrl ?? null,result.sourceUrl ?? null]);
}
