import assert from "node:assert/strict";
import fs from "node:fs";
import { deduplicateApis } from "./deduplicator";
import { parseApis } from "./parser";
import { getAllApis } from "./repository";

const source = fs.readFileSync("sources/public-apis/README.md", "utf8");
const raw = JSON.parse(fs.readFileSync("data/apis.raw.json", "utf8"));
const catalog = getAllApis();
const parsed = parseApis(source);
const rowCount = source.split(/\r?\n/).filter(line => /^\s*\|\s*\[/.test(line)).length;
assert(parsed.length > 0);
assert.equal(parsed.length, rowCount);
assert.deepEqual(raw, JSON.parse(JSON.stringify(parsed)), "Les références brutes diffèrent du README");
assert.deepEqual(catalog, JSON.parse(JSON.stringify(deduplicateApis(parsed))), "Catalogue dédupliqué divergent");
assert.equal(new Set(catalog.map(api => api.uid)).size, catalog.length);
for (const api of catalog) {
    assert(api.name && api.description && api.category && api.auth && api.cors);
    assert([null, true, false].includes(api.https));
    for (const url of [api.documentationUrl, ...(api.additionalLinks ?? []), ...(api.postmanUrl ? [api.postmanUrl] : [])]) {
        assert(["http:", "https:"].includes(new URL(url).protocol));
    }
}
const categories = new Set(catalog.map(api => api.category));
console.log(`Catalogue OK : ${rowCount} références, ${catalog.length} UID uniques, ${categories.size} catégories`);
