import fs from "node:fs";
import path from "node:path";
import { parseApis } from "./parser";
import { getAllApis } from "./repository";

const sourcePath = path.resolve("sources/public-apis/README.md");

const content = fs.readFileSync(sourcePath, "utf-8");
const lines = content.split(/\r?\n/);
const apis = getAllApis();

let category = "";

const ignored = [];
const duplicates = [];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];

  if (line.startsWith("### ")) {
    category = line.substring(4).trim();
  }

  if (!/^\s*\|\s*\[/.test(line)) {
    continue;
  }

  const result = parseApis(`### ${category}\n${line}`);

  if (result.length === 0 || !category) {
    ignored.push({
      lineNumber: i + 1,
      category,
      content: line,
    });
  }
}

for (const api of apis) {
  const matches = apis.filter(
    (item) => item.name === api.name && item.category === api.category,
  );

  if (matches.length > 1 && matches[0].id === api.id) {
    duplicates.push({
      name: api.name,
      category: api.category,
      entries: matches,
    });
  }
}

const report = {
  ignoredCount: ignored.length,
  duplicateGroups: duplicates.length,
  ignored,
  duplicates,
};

fs.writeFileSync(
  "data/diagnostic.json",
  JSON.stringify(report, null, 2),
  "utf-8",
);

console.log("=== DIAGNOSTIC ===");
console.log(`Lignes ignorées : ${ignored.length}`);
console.log(`Groupes de doublons : ${duplicates.length}`);
console.log("Rapport : data/diagnostic.json");

console.log("\nPremières lignes ignorées :");
console.log(ignored.slice(0, 10));

console.log("\nDoublons :");
console.log(
  duplicates.map((item) => ({
    name: item.name,
    category: item.category,
    count: item.entries.length,
  })),
);
