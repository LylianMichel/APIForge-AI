import fs from "node:fs";
import path from "node:path";
import { pool } from "./pool";

async function migrate() {
    const sql = fs.readFileSync(
        path.resolve("src/database/schema.sql"),
        "utf8"
    ).replace(/^\uFEFF/, "");

    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("COMMIT");

        console.log("Schema PostgreSQL cree");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

migrate()
    .catch(error => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
