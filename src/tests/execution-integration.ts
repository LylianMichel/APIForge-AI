import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { pool } from "../database/pool";
import { executeEndpoint } from "../execution/execute";
import { approveEndpoint, disableEndpoint } from "../execution/registry";
import * as outbound from "../security/client";

test("approbation, exécution, cache, journal, limite et retrait de l’autorisation", async t => {
    process.env.APIFORGE_REDIS_NAMESPACE = "apiforge-test-" + randomUUID();
    try {
        // Tables visible only in this test's PostgreSQL session. No production table is written.
        await pool.query(`
            CREATE TEMP TABLE apis(uid text PRIMARY KEY, auth text);
            CREATE TEMP TABLE verifications(api_uid text PRIMARY KEY, pricing text,
                pricing_source text, free_quota text, pricing_checked_at timestamptz);
            CREATE TEMP TABLE endpoints(id bigint PRIMARY KEY, api_uid text, url text, parameters jsonb,
                method text, approved boolean DEFAULT false, enabled boolean DEFAULT false,
                last_test_ok boolean DEFAULT false, free_use_confirmed boolean DEFAULT false, tested_at timestamptz);
            CREATE TEMP TABLE execution_logs(endpoint_id bigint, http_status int, response_time int,
                success boolean, error text);
            CREATE TEMP TABLE provider_limits(hostname text PRIMARY KEY,quota_group text,spacing_ms int,
                per_minute int,per_day int,per_month int);
            INSERT INTO provider_limits VALUES ('example.com','fixture',0,5,5,10);
            INSERT INTO apis VALUES ('fixture', 'No');
            INSERT INTO verifications VALUES ('fixture', 'free', 'https://example.com/usage', 'Fixture', now());
            INSERT INTO endpoints(id, api_uid, url, parameters, method) VALUES
                (1, 'fixture', 'https://example.com/data', '{"limit":{"type":"number","min":1,"max":10}}', 'GET');
        `);

        const send = t.mock.method(outbound, "safeGet", async (url: string, options: {followRedirects?: boolean}) => {
            assert.equal(options.followRedirects, false);
            return { status: 200, ms: 1, body: '{"value":1}', contentType: "application/json", url };
        });

        await assert.rejects(executeEndpoint("1"), /non autorisé/);
        await assert.rejects(approveEndpoint("1", false), /confirm-free-use/);
        assert.equal(send.mock.callCount(), 0);

        await approveEndpoint("1", true);
        const first = await executeEndpoint("1", { limit: 1 });
        const cached = await executeEndpoint("1", { limit: 1 });
        assert.deepEqual(first.data, { value: 1 });
        assert.equal(first.cached, false);
        assert.equal(cached.cached, true);
        assert.equal(send.mock.callCount(), 2);

        await assert.rejects(executeEndpoint("1", { limit: 50 }), /hors limites/);
        for (const limit of [2,3,4]) await executeEndpoint("1", { limit });
        await assert.rejects(executeEndpoint("1", { limit: 5 }), /Limite locale/);
        assert.equal(send.mock.callCount(), 5);

        await pool.query("UPDATE pg_temp.verifications SET pricing='freemium'");
        await assert.rejects(executeEndpoint("1", { limit: 1 }), /non autorisé/);
        await pool.query("UPDATE pg_temp.verifications SET pricing='paid'");
        await assert.rejects(executeEndpoint("1", { limit: 1 }), /non autorisé/);
        await pool.query("UPDATE pg_temp.verifications SET pricing='free',pricing_checked_at=clock_timestamp()+interval '1 second'");
        await assert.rejects(executeEndpoint("1", { limit: 1 }), /non autorisé/);
        await disableEndpoint("1");
        await assert.rejects(executeEndpoint("1", { limit: 1 }), /non autorisé/);
        assert.equal(send.mock.callCount(), 5);
        const { rows } = await pool.query(
            "SELECT success,count(*)::int AS total FROM pg_temp.execution_logs GROUP BY success ORDER BY success"
        );
        assert.deepEqual(rows, [{ success:false, total:2 }, { success:true, total:4 }]);
    } finally {
        await pool.end();
    }
});
