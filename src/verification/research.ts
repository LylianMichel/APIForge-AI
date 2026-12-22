import type { PoolClient } from "pg";
import { z } from "zod";
import { pool } from "../database/pool";
import { safeGet, validateUrl } from "../security/client";
import { discoverSpecification, parseSpecification } from "../execution/discovery";
import { registerEndpoint } from "../execution/registry";
import { classifyStatus } from "./availability";
import { saveDocumentationCheck } from "./database-repository";
import { inventoryOperations } from "../execution/inventory";

export const jobKinds = z.enum(["pricing","discovery","documentation"]);
type Kind = z.infer<typeof jobKinds>;
type Job = { api_uid:string; kind:Kind; source:string; attempts:number };
type Facts = { status?:number; finalUrl?:string; ms?:number; reason?:string; links?:string[]; signals?:string[]; inserted?:number; operations?:number };
type Result = { state:"done" | "review" | "retry"; facts:Facts; delayMs?:number };

export async function seedResearch() {
    return pool.query(`
        INSERT INTO catalog_jobs(api_uid,kind,source,priority)
        SELECT a.uid,j.kind,j.source,CASE WHEN lower(trim(a.auth)) IN ('no','none') THEN 0 ELSE 1 END
        FROM apis a JOIN verifications v ON a.uid=v.api_uid
        CROSS JOIN LATERAL (
            SELECT 'pricing' AS kind,a.documentation_url AS source
                WHERE v.pricing='unknown' OR v.pricing_checked_at < now()-interval '30 days'
            UNION ALL SELECT 'discovery',a.documentation_url
            UNION ALL SELECT 'discovery',a.postman_url WHERE a.postman_url IS NOT NULL
            UNION ALL SELECT 'documentation',a.documentation_url WHERE v.documentation_status='unknown'
        ) j ON CONFLICT DO NOTHING
    `);
}

export async function addResearchSource(uid: string, kind: Kind, source: string, refresh = false) {
    const url = researchUrl(source);
    if (!/^[a-f0-9]{64}$/.test(uid)) throw new Error("UID invalide");
    await pool.query(`
        INSERT INTO catalog_jobs(api_uid,kind,source,priority) VALUES($1,$2,$3,-10)
        ON CONFLICT(api_uid,kind,source) DO UPDATE SET state='pending',priority=-10,attempts=0,next_attempt_at=clock_timestamp()
            WHERE $4 AND catalog_jobs.state IN ('pending','done','review','failed')
    `,[uid,kind,url.href,refresh]);
}

export async function scheduleStalePricing() {
    return pool.query(`
        UPDATE catalog_jobs j SET state='pending',attempts=0,next_attempt_at=clock_timestamp()
        FROM verifications v
        WHERE v.api_uid=j.api_uid AND j.kind='pricing' AND j.state IN ('review','done','failed')
          AND j.updated_at < now()-interval '30 days'
          AND (v.pricing_checked_at IS NULL OR v.pricing_checked_at < now()-interval '30 days')
    `);
}

function researchUrl(raw: string) {
    const url = new URL(raw);
    if (url.protocol === "http:" && !url.port) url.protocol = "https:";
    if ([...url.searchParams.keys()].some(key => /key|token|password|signature|secret|auth/i.test(key))) {
        throw new Error("Paramètre sensible");
    }
    return validateUrl(url.href);
}

class HostPaced extends Error {}

async function reserveHost(db: PoolClient, host: string, delayMs = 10000, force = false) {
    const result = await db.query(`INSERT INTO research_host_limits(host,next_request_at)
        VALUES($1,clock_timestamp()+$2*interval '1 millisecond')
        ON CONFLICT(host) DO UPDATE SET next_request_at=GREATEST(research_host_limits.next_request_at,EXCLUDED.next_request_at)
        WHERE $3 OR research_host_limits.next_request_at<=clock_timestamp()`, [host,delayMs,force]);
    if (!result.rowCount) throw new HostPaced();
}

export function evidenceHints(body: string, source: URL, kind: Kind) {
    const links = new Set<string>();
    for (const match of body.matchAll(/href\s*=\s*["']([^"'<>]{1,1000})["']/gi)) {
        try {
            const target = new URL(match[1].replace(/&amp;/g,"&"),source);
            if (target.origin !== source.origin || target.href === source.href) continue;
            const relevant = kind === "discovery"
                ? /openapi|swagger|postman|api-docs/i.test(target.pathname)
                : /pricing|plans?|licen[cs]e|terms|quota|rate.?limit/i.test(target.pathname);
            if (relevant) links.add(researchUrl(target.href).href);
            if (links.size >= 8) break;
        } catch { /* An unsupported link is never followed. */ }
    }
    const visible = body.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi," ")
        .replace(/<[^>]+>/g," ").replace(/\s+/g," ");
    const signals = new Set<string>();
    for (const match of visible.matchAll(/\b(?:free tier|free plan|pricing|credit card|api key|requests per|trial|non.commercial|license)\b/gi)) {
        signals.add(match[0].toLowerCase());
        if (signals.size >= 12) break;
    }
    return { links:[...links], signals:[...signals] };
}

function retryDelay(header: string | undefined, attempt: number) {
    const parsed = header && /^\d+$/.test(header) ? Number(header)*1000 : Date.parse(header ?? "") - Date.now();
    return Math.max(900000 * 2 ** attempt, Number.isNaN(parsed) ? 0 : Math.min(parsed,86400000 * 30));
}

function failureKind(error: unknown) {
    const e = error instanceof Error ? error as NodeJS.ErrnoException : undefined;
    if (e?.code === "ABORT_ERR" || e?.name === "TimeoutError" || e?.code === "ETIMEOUT") return "timeout";
    if (/^(ENOTFOUND|ENODATA|EAI_AGAIN|ESERVFAIL|EREFUSED)$/.test(e?.code ?? "")) return "dns";
    if (/cert|tls|ssl/i.test(e?.code ?? "")) return "tls";
    if (/interdit|sensible|invalid url/i.test(e?.message ?? "")) return "policy";
    if (e?.message === "Réponse trop grande") return "size";
    return "network";
}

async function probe(db: PoolClient, job: Job): Promise<Result> {
    let http: Awaited<ReturnType<typeof safeGet>>;
    const visited = new Set<string>();
    try {
        http = await safeGet(researchUrl(job.source).href,{beforeRequest:async url => {
            const { hostname } = researchUrl(url.href);
            if (!visited.has(hostname)) await reserveHost(db,hostname);
            visited.add(hostname);
        }});
    } catch (error) {
        if (error instanceof HostPaced || (error && typeof error === "object" && "severity" in error)) throw error;
        const reason = failureKind(error);
        return {state:["policy","size","tls"].includes(reason) ? "review" : "retry",facts:{reason}};
    }
    const facts = { status:http.status, finalUrl:researchUrl(http.url).href, ms:http.ms };
    if (http.status === 429 || http.status >= 500) {
        const delayMs = retryDelay(http.retryAfter,job.attempts);
        await reserveHost(db,new URL(http.url).hostname,delayMs,true);
        return {state:"retry",facts,delayMs};
    }
    if (job.kind === "documentation") return {state:classifyStatus(http.status) === "unknown" ? "review" : "done",facts};
    if (http.status < 200 || http.status >= 300) return {state:"review",facts};
    const hints = evidenceHints(http.body,new URL(http.url),job.kind);
    // Documentary signals are not a pricing decision.
    if (job.kind === "pricing") return {state:"review",facts:{...facts,...hints}};
    let document: unknown;
    try { document = parseSpecification(http.body,http.url,http.contentType); }
    catch { return {state:"review",facts:{...facts,...hints}}; }
    const operations = [...new Map(inventoryOperations(document).map(op=>[op.protocol+":"+op.operationKey,op])).values()];
    if (operations.length) {
        await db.query(`
            INSERT INTO discovered_operations(api_uid,source,protocol,operation_key,method,path,auth,parameters)
            SELECT $1,$2,o.protocol,o."operationKey",o.method,o.path,o.auth,o.parameters
            FROM jsonb_to_recordset($3) o(protocol text,"operationKey" text,method text,path text,auth text,parameters jsonb)
            ON CONFLICT(api_uid,source,protocol,operation_key) DO UPDATE SET method=EXCLUDED.method,path=EXCLUDED.path,
                auth=EXCLUDED.auth,parameters=EXCLUDED.parameters,discovered_at=clock_timestamp()
        `,[job.api_uid,http.url,JSON.stringify(operations)]);
    }
    let candidates: ReturnType<typeof discoverSpecification>;
    try { candidates = discoverSpecification(job.api_uid,document,http.url); }
    catch { return {state:"review",facts:{...facts,reason:"unsupported_spec"}}; }
    if (candidates === null) return {state:operations.length ? "done" : "review",facts:{...facts,operations:operations.length}};
    let inserted = 0;
    for (const candidate of candidates) {
        if (!candidate.name.trim() || candidate.url.length > 2048) continue;
        const saved = await registerEndpoint({...candidate,specificationUrl:http.url},db);
        if (saved.inserted) inserted++;
    }
    return {state:"done",facts:{...facts,inserted,operations:operations.length}};
}

export async function runResearch(kind: Kind, limit: number, signal?: AbortSignal) {
    const db = await pool.connect();
    const counts = {attempted:0,deferred:0};
    try {
        const { rows:[lock] } = await db.query("SELECT pg_try_advisory_lock(174324) AS acquired");
        if (!lock.acquired) throw new Error("Un lot de recherche est déjà en cours");
        const { rows } = await db.query<Job>(`SELECT api_uid,kind,source,attempts FROM catalog_jobs
            WHERE kind=$1 AND state IN ('pending','retry') AND next_attempt_at<=now()
            ORDER BY priority,next_attempt_at,api_uid,source LIMIT $2`, [kind,limit]);
        for (const job of rows) {
            if (signal?.aborted) break;
            await db.query("BEGIN");
            try {
                let result: Result;
                try { result = await probe(db,job); }
                catch (error) {
                    if (!(error instanceof HostPaced)) throw error;
                    await db.query(`UPDATE catalog_jobs SET next_attempt_at=clock_timestamp()+interval '15 seconds'
                        WHERE api_uid=$1 AND kind=$2 AND source=$3`, [job.api_uid,kind,job.source]);
                    await db.query("COMMIT");
                    counts.deferred++;
                    continue;
                }
                const state = result.state === "retry" && job.attempts >= 2 ? "failed" : result.state;
                if (kind === "documentation") {
                    const status = result.facts.status;
                    await saveDocumentationCheck(db,job.api_uid,{
                        status:status === undefined ? "unknown" : classifyStatus(status),httpStatus:status ?? null,
                        responseTime:result.facts.ms ?? null,error:result.facts.reason ?? null,
                        sourceUrl:job.source,finalUrl:result.facts.finalUrl
                    });
                }
                for (const link of result.facts.links?.slice(0,3) ?? []) {
                    // Expand directly from the catalogue page only. Prevent unbounded link traversals.
                    await db.query(`INSERT INTO catalog_jobs(api_uid,kind,source,priority)
                        SELECT a.uid,$2,$3,-1 FROM apis a WHERE a.uid=$1 AND a.documentation_url=$4
                        ON CONFLICT DO NOTHING`,[job.api_uid,kind,link,job.source]);
                }
                await db.query(`INSERT INTO catalog_job_attempts(api_uid,kind,source,http_status,result)
                    VALUES($1,$2,$3,$4,$5)`, [job.api_uid,kind,job.source,result.facts.status ?? null,JSON.stringify(result.facts)]);
                await db.query(`UPDATE catalog_jobs SET state=$4,attempts=attempts+1,
                    next_attempt_at=clock_timestamp()+$5*interval '1 millisecond',updated_at=clock_timestamp()
                    WHERE api_uid=$1 AND kind=$2 AND source=$3`,
                    [job.api_uid,kind,job.source,state,result.delayMs ?? retryDelay(undefined,job.attempts)]);
                await db.query("COMMIT");
                counts.attempted++;
            } catch (error) {
                await db.query("ROLLBACK").catch(() => {});
                throw error;
            }
        }
        return counts;
    } finally { db.release(true); }
}
