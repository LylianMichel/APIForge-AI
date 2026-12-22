import { pool } from "../database/pool";
import { z } from "zod";
import { validateUrl } from "../security/client";

export const pricingValues = ["free", "freemium", "paid", "trial", "unknown"] as const;
const triState = z.enum(["yes","no","unknown"]).default("unknown");
const quota = z.number().int().positive().max(1_000_000_000).nullable().default(null);
const detailsSchema = z.strictObject({
    freePlan: triState,
    perMinute: quota,
    perDay: quota,
    perMonth: quota,
    signup: triState,
    apiKey: triState,
    card: triState,
    commercial: triState,
    nonCommercial: triState,
    license: z.string().trim().max(200).nullable().default(null),
    evidence: z.array(z.string().url().max(2048)).max(12).default([])
});

export const reviewSchema = z.object({
    uid: z.string().regex(/^[a-f0-9]{64}$/),
    pricing: z.enum(pricingValues),
    source: z.string().url(),
    quota: z.string().max(500),
    notes: z.string().trim().min(10).max(1000),
    details: detailsSchema.optional()
}).refine(review => !["free", "freemium"].includes(review.pricing) || Boolean(review.quota.trim()), {
    path: ["quota"],
    message: "Indiquer le quota ou préciser ce que le fournisseur publie"
});

export async function savePricing(input: unknown, onlyUnreviewed = false) {
    const review = reviewSchema.parse(input);
    validateUrl(review.source);
    for (const link of review.details?.evidence ?? []) validateUrl(link);
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const updated = await client.query(
            `UPDATE verifications SET pricing=$2, pricing_source=$3, free_quota=$4, pricing_checked_at=clock_timestamp()
             WHERE api_uid=$1 AND (NOT $5::boolean OR (pricing='unknown' AND pricing_checked_at IS NULL))`,
            [review.uid, review.pricing, review.source, review.quota, onlyUnreviewed]
        );
        if (!updated.rowCount && onlyUnreviewed) {
            await client.query("COMMIT");
            return;
        }
        if (!updated.rowCount) throw Error("UID absent du catalogue");
        await client.query("INSERT INTO pricing_reviews(api_uid,pricing,source,quota,notes,details) VALUES($1,$2,$3,$4,$5,$6)",
            [review.uid,review.pricing,review.source,review.quota,review.notes,JSON.stringify(review.details ?? {})]);
        if (!["free","freemium"].includes(review.pricing)) {
            await client.query("UPDATE endpoints SET enabled=false WHERE api_uid=$1",[review.uid]);
            await client.query("UPDATE verifications SET executable=false WHERE api_uid=$1",[review.uid]);
        }
        await client.query("COMMIT");
    } catch (e) { await client.query("ROLLBACK"); throw e; }
    finally { client.release(); }
}

export async function pricingQueue(limit = 100) {
    return (await pool.query(
        "SELECT a.uid,a.name,a.auth,a.documentation_url AS source,c.name AS category FROM apis a JOIN categories c ON a.category_id=c.id JOIN verifications v ON a.uid=v.api_uid WHERE v.pricing='unknown' OR v.pricing_checked_at IS NULL OR v.pricing_checked_at < NOW()-INTERVAL '30 days' ORDER BY CASE WHEN lower(a.auth)='no' THEN 0 ELSE 1 END,a.catalog_id LIMIT $1",
        [limit]
    )).rows;
}
