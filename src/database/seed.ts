import fs from "node:fs";
import { pool } from "./pool";
import { PublicApi } from "../types/api";

async function seed() {
    const apis: PublicApi[] = JSON.parse(
        fs.readFileSync("data/apis.json", "utf8")
            .replace(/^\uFEFF/, "")
    );

    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(174323)");

        const { rows } = await client.query<{ uid: string; catalog_id: number }>("SELECT uid,catalog_id FROM apis");
        const ids = new Map(rows.map(row => [row.uid, row.catalog_id]));
        const usedIds = new Set(rows.map(row => row.catalog_id));
        let nextId = rows.reduce((max, row) => Math.max(max, row.catalog_id), 0) + 1;

        const categories = new Map<string, number>();

        for (const api of apis) {
            const catalogId = ids.get(api.uid) ?? (usedIds.has(api.id) ? nextId++ : api.id);
            usedIds.add(catalogId);
            nextId = Math.max(nextId, catalogId + 1);
            let categoryId = categories.get(api.category);

            if (categoryId === undefined) {
                const result = await client.query(
                    `INSERT INTO categories(name)
                     VALUES ($1)
                     ON CONFLICT(name)
                     DO UPDATE SET name = EXCLUDED.name
                     RETURNING id`,
                    [api.category]
                );

                categoryId = Number(result.rows[0].id);
                categories.set(api.category, categoryId);
            }

            await client.query(
                `INSERT INTO apis (
                    uid, catalog_id, name, description,
                    category_id, documentation_url,
                    auth, https, cors, postman_url,
                    additional_links
                )
                VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
                )
                ON CONFLICT(uid) DO UPDATE SET
                    name = EXCLUDED.name,
                    description = EXCLUDED.description,
                    category_id = EXCLUDED.category_id,
                    documentation_url = EXCLUDED.documentation_url,
                    auth = EXCLUDED.auth,
                    https = EXCLUDED.https,
                    cors = EXCLUDED.cors,
                    postman_url = EXCLUDED.postman_url,
                    additional_links = EXCLUDED.additional_links,
                    updated_at = NOW()`,
                [
                    api.uid,
                    catalogId,
                    api.name,
                    api.description,
                    categoryId,
                    api.documentationUrl,
                    api.auth,
                    api.https,
                    api.cors,
                    api.postmanUrl ?? null,
                    JSON.stringify(api.additionalLinks ?? [])
                ]
            );

            await client.query(
                `INSERT INTO verifications(api_uid)
                 VALUES ($1)
                 ON CONFLICT(api_uid) DO NOTHING`,
                [api.uid]
            );
        }

        await client.query("COMMIT");

        console.log("API importees :", apis.length);
        console.log("Categories :", categories.size);

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

seed()
    .catch(error => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
