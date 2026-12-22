import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { createClient } from "redis";

async function main() {
    if (!process.env.DATABASE_URL || !process.env.REDIS_URL) {
        throw new Error("DATABASE_URL et REDIS_URL sont requises");
    }
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
    const redis = createClient({
        url: process.env.REDIS_URL,
        socket: { connectTimeout: 5000, reconnectStrategy: false }
    });
    redis.on("error", () => {});

    try {
        const { rows: [database] } = await pool.query("SELECT current_database() AS database, NOW() AS date");
        console.log("PostgreSQL OK", database);
        await redis.connect();
        const client = redis.withAbortSignal(AbortSignal.timeout(5000));
        assert.equal(await client.ping(), "PONG");
        const key = "apiforge:test:" + randomUUID();
        assert.equal(await client.set(key, "OK", { EX: 60, NX: true }), "OK");
        assert.equal(await client.get(key), "OK");
        assert((await client.ttl(key)) > 0);
        console.log("Redis OK (PING, écriture, lecture, expiration)");
    } finally {
        if (redis.isOpen) redis.destroy();
        await pool.end();
    }
}

main().catch(error => {
    console.error("Échec du test PostgreSQL ou Redis", error.code ?? error.name);
    process.exitCode = 1;
});
