import { createClient } from "redis";
import type { PoolClient } from "pg";

export function executionCache() {
    if (!process.env.REDIS_URL) throw new Error("Cache Redis obligatoire");
    const namespace = process.env.APIFORGE_REDIS_NAMESPACE ?? "apiforge";
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(namespace)) throw new Error("Espace Redis invalide");
    const redis = createClient({
        url:process.env.REDIS_URL,socket:{connectTimeout:3000,reconnectStrategy:false},disableOfflineQueue:true
    });
    redis.on("error",()=>{});
    return {redis,namespace};
}

export async function takeQuota(db: PoolClient, redis: ReturnType<typeof executionCache>["redis"], namespace: string, url: string) {
    const host = new URL(url).hostname;
    const { rows:[policy] } = await db.query("SELECT quota_group,spacing_ms,per_minute,per_day,per_month FROM provider_limits WHERE hostname=$1",[host]);
    const now = new Date();
    const date = now.toISOString();
    const nextDay = Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1);
    const nextMonth = Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1);
    const group = namespace + ":limit:provider:" + (policy?.quota_group ?? host);
    const allowed = await redis.withAbortSignal(AbortSignal.timeout(3000)).eval(`
        local spacing=tonumber(ARGV[1])
        if spacing > 0 and redis.call('EXISTS',KEYS[1]) == 1 then return 0 end
        for i=2,#KEYS do
            local limit=tonumber(ARGV[(i-2)*2+2])
            local n=tonumber(redis.call('GET',KEYS[i]) or '0')
            if limit > 0 and n >= limit then return 0 end
        end
        if spacing > 0 then redis.call('SET',KEYS[1],1,'PX',spacing) end
        for i=2,#KEYS do
            if tonumber(ARGV[(i-2)*2+2]) > 0 and redis.call('INCR',KEYS[i]) == 1 then
                redis.call('PEXPIRE',KEYS[i],tonumber(ARGV[(i-2)*2+3]))
            end
        end
        return 1`,{
        keys:[group+":spacing",group,namespace+":limit:global",group+":"+date.slice(0,10),group+":"+date.slice(0,7)],
        arguments:[
            String(policy?.spacing_ms ?? 0),String(Math.min(policy?.per_minute ?? 5,5)),"60000","20","60000",
            String(policy?.per_day ?? 0),String(nextDay-now.getTime()),String(policy?.per_month ?? 0),String(nextMonth-now.getTime())
        ]
    });
    if (Number(allowed) !== 1) throw new Error("Limite locale de requêtes");
}
