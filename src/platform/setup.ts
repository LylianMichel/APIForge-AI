import { randomBytes } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import { parse } from "dotenv";

async function setup() {
    const current=await readFile(".env","utf8");
    const vars=parse(current);
    const keys=["APIFORGE_ADMIN_TOKEN","APIFORGE_VAULT_KEY"];
    for(const key of keys) {
        if(vars[key] && !/^[a-f0-9]{64}$/i.test(vars[key]))throw new Error("Paramètre local invalide : "+key);
    }
    const missing=keys.filter(key=>!vars[key]);
    if(missing.length)await appendFile(".env","\n"+missing.map(key=>key+"="+randomBytes(32).toString("hex")).join("\n")+"\n");
    console.log("Configuration locale présente dans .env. Redémarrer le backend pour la charger.");
}
setup().catch(error=>{console.error(error.message);process.exitCode=1;});
