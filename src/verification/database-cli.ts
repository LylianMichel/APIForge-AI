import { pool } from "../database/pool";
import { verifyApis } from "./verifier";

async function main() {
    const args = process.argv.slice(2);
    const refreshStale = args.includes("--refresh-stale");
    const positional = args.filter(arg => arg !== "--refresh-stale");
    const limit = Number(positional[0] ?? 10);
    if (positional.length > 1 || !Number.isInteger(limit) || limit < 1 || limit > 3000) {
        throw new Error("Limite autorisée de 1 à 3 000");
    }
    console.table(await verifyApis(limit, refreshStale));
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
}).finally(() => pool.end());
