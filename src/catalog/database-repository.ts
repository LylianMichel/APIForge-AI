import { pool } from "../database/pool";
import { PublicApi, Verification } from "../types/api";
import { activeEndpoint } from "../execution/policy";

export interface CatalogApi extends PublicApi {
    verification: Verification;
}

const executable = `EXISTS (
    SELECT 1 FROM endpoints e WHERE e.api_uid = a.uid AND ${activeEndpoint}
)`;
const searchQuery = "regexp_replace(lower(normalize($1, NFD)), '[\u0300-\u036f]', '', 'g')";
const searchText = "regexp_replace(lower(normalize(a.name || ' ' || a.description || ' ' || c.name, NFD)), '[\u0300-\u036f]', '', 'g')";

const selectApis = `
    SELECT
        a.catalog_id AS id,
        a.uid,
        a.name,
        a.description,
        c.name AS category,
        a.documentation_url AS "documentationUrl",
        a.auth,
        a.https,
        a.cors,
        a.postman_url AS "postmanUrl",
        a.additional_links AS "additionalLinks",
        jsonb_build_object(
            'apiUid', a.uid,
            'pricing', v.pricing,
            'pricingSource', v.pricing_source,
            'freeQuota', v.free_quota,
            'documentationStatus', v.documentation_status,
            'endpointStatus', CASE WHEN tested.url IS NOT NULL THEN 'online' ELSE v.endpoint_status END,
            'endpointUrl', COALESCE(tested.url, v.endpoint_url),
            'checkedAt', v.checked_at,
            'httpStatus', v.http_status,
            'responseTime', v.response_time,
            'executable', ${executable},
            'error', v.error
        ) AS verification
    FROM apis a
    JOIN categories c ON c.id = a.category_id
    JOIN verifications v ON v.api_uid = a.uid
    LEFT JOIN LATERAL (
        SELECT e.url FROM endpoints e
        WHERE e.api_uid = a.uid AND e.last_test_ok
        ORDER BY e.tested_at DESC NULLS LAST, e.id LIMIT 1
    ) tested ON true
`;

export async function getApis(page = 1, limit = 50) {
    const result = await pool.query<CatalogApi>(
        `${selectApis}
         ORDER BY a.catalog_id
         LIMIT $1 OFFSET $2`,
        [limit, (page - 1) * limit]
    );

    return result.rows;
}

export async function getApiById(id: string) {
    const result = await pool.query<CatalogApi>(
        `${selectApis}
         WHERE a.uid::text = $1 OR a.catalog_id::text = $1
         ORDER BY a.uid
         LIMIT 1`,
        [id]
    );

    return result.rows[0] ?? null;
}

export async function searchApis(query: string, limit = 100) {
    const result = await pool.query<CatalogApi>(
        `${selectApis}
         WHERE strpos(${searchText}, ${searchQuery}) > 0
         ORDER BY a.catalog_id
         LIMIT $2`,
        [query, limit]
    );

    return result.rows;
}

export async function getCategories() {
    const result = await pool.query(
        `SELECT name FROM categories ORDER BY name`
    );

    return result.rows.map(row => row.name as string);
}

export async function getApisByCategory(category: string) {
    const result = await pool.query<CatalogApi>(
        `${selectApis}
         WHERE LOWER(c.name) = LOWER($1)
         ORDER BY a.catalog_id`,
        [category]
    );

    return result.rows;
}

export async function getApisByPricing(pricing: string) {
    const result = await pool.query<CatalogApi>(
        `${selectApis}
         WHERE v.pricing = $1
         ORDER BY a.catalog_id`,
        [pricing]
    );

    return result.rows;
}

export async function getExecutableApis() {
    const result = await pool.query<CatalogApi>(
        `${selectApis}
         WHERE ${executable}
         ORDER BY a.catalog_id`
    );

    return result.rows;
}

export async function getNoAuthApis() {
    const result = await pool.query<CatalogApi>(
        `${selectApis}
         WHERE LOWER(TRIM(a.auth)) IN ('no', 'none')
         ORDER BY a.catalog_id`
    );

    return result.rows;
}

export async function getStats() {
    const result = await pool.query(`
        SELECT
            COUNT(*)::int AS total,
            COUNT(DISTINCT a.category_id)::int AS categories,
            COUNT(v.checked_at)::int AS checked,

            COUNT(*) FILTER (
                WHERE v.checked_at IS NULL
            )::int AS pending,

            COUNT(*) FILTER (
                WHERE v.documentation_status = 'online'
            )::int AS online,

            COUNT(*) FILTER (
                WHERE v.documentation_status = 'offline'
            )::int AS offline,

            COUNT(*) FILTER (
                WHERE v.documentation_status = 'restricted'
            )::int AS restricted,

            COUNT(*) FILTER (
                WHERE v.documentation_status = 'unknown'
                AND v.checked_at IS NOT NULL
            )::int AS unknown,

            COUNT(*) FILTER (
                WHERE v.pricing = 'free'
            )::int AS free,

            COUNT(*) FILTER (
                WHERE v.pricing = 'freemium'
            )::int AS freemium,

            COUNT(*) FILTER (
                WHERE v.pricing = 'paid'
            )::int AS paid,

            COUNT(*) FILTER (WHERE v.pricing = 'trial')::int AS trial,

            COUNT(*) FILTER (
                WHERE v.pricing = 'unknown'
            )::int AS "unknownPricing",

            COUNT(*) FILTER (
                WHERE LOWER(TRIM(a.auth)) IN ('no', 'none')
            )::int AS "noAuth",

            COUNT(*) FILTER (WHERE ${executable})::int AS executable

        FROM apis a
        JOIN verifications v ON v.api_uid = a.uid
    `);

    const stats = result.rows[0];

    return {
        ...stats,
        progression: stats.total === 0
            ? 0
            : Number(
                (stats.checked / stats.total * 100).toFixed(2)
            )
    };
}

export async function browseApis(query: string, category: string, pricing: string, auth: string, page: number, limit: number, status = "", runnable = false) {
    const where = `WHERE ($1='' OR strpos(${searchText}, ${searchQuery})>0)
        AND ($2='' OR c.name=$2) AND ($3='' OR v.pricing=$3)
        AND ($4='' OR lower(trim(a.auth)) IN ('no','none'))
        AND ($7='' OR ($7='pending' AND v.checked_at IS NULL) OR ($7=v.documentation_status AND v.checked_at IS NOT NULL))
        AND (NOT $8::boolean OR ${executable})`;
    const { rows: [result] } = await pool.query<{ items: CatalogApi[]; total: number }>(
        `WITH matches AS (${selectApis} ${where}),
            items AS (SELECT * FROM matches ORDER BY id,uid LIMIT $5 OFFSET $6)
         SELECT (SELECT count(*)::int FROM matches) AS total,
            COALESCE(jsonb_agg(items ORDER BY id,uid), '[]'::jsonb) AS items
         FROM items`,
        [query, category, pricing, auth, limit, (page - 1) * limit,status,runnable]
    );
    return { ...result, page, limit };
}

