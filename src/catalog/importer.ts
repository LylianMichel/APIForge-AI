import fs from "node:fs";
import { deduplicateApis } from "./deduplicator";
import { parseApis } from "./parser";

const source = fs.readFileSync("sources/public-apis/README.md", "utf8");
const raw = parseApis(source);
const markdownRows = source.split(/\r?\n/).filter(line => /^\s*\|\s*\[/.test(line)).length;
if (!raw.length || raw.length !== markdownRows) throw new Error("Catalogue source incomplet");
const unique = deduplicateApis(raw);

for (const [file, entries] of [["data/apis.raw.json", raw], ["data/apis.json", unique]] as const) {
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(entries, null, 2), { flag: "wx" });
    fs.renameSync(temporary, file);
}
console.log(`${raw.length} références source, ${unique.length} uniques`);
