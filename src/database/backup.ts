import "dotenv/config";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "redis";

function docker(args: string[], env = process.env) {
    const result = spawnSync("docker",args,{env,encoding:"utf8",timeout:120000});
    if (result.status !== 0) throw new Error("Échec Docker : " + args[0] + " " + (result.stderr ?? "").trim().slice(0,200));
    return result.stdout.trim();
}
async function checksum(file: string) {
    const digest = createHash("sha256");
    for await (const chunk of createReadStream(file)) digest.update(chunk);
    return digest.digest("hex");
}

const files = ["postgres.dump","redis.rdb"] as const;
async function save(testCache = false) {
    const tag = randomUUID();
    const folder = path.resolve("backups",new Date().toISOString().replace(/[:.]/g,"-") + "-" + tag.slice(0,8));
    await mkdir(folder,{recursive:true});
    const pg = "/tmp/apiforge-" + tag + ".dump";
    const redisUrl = process.env.REDIS_ADMIN_URL ?? process.env.REDIS_URL;
    if (!redisUrl) throw new Error("Adresse Redis requise");
    const redis = createClient({url:redisUrl,socket:{connectTimeout:4000,reconnectStrategy:false}});
    redis.on("error",()=>{});
    const marker = testCache ? {key:"apiforge:test:backup:" + tag,value:randomBytes(8).toString("hex"),expiresAt:Date.now()+3600000} : undefined;
    if (marker) {
        const app = createClient({url:process.env.REDIS_URL,socket:{connectTimeout:4000,reconnectStrategy:false}});
        app.on("error",()=>{});
        try {
            await app.connect();
            await app.withAbortSignal(AbortSignal.timeout(4000)).set(marker.key,marker.value,{EX:3600,NX:true});
        } finally { if (app.isOpen) app.destroy(); }
    }
    docker(["exec","apiforge-postgres","pg_dump","-U","apiforge","-d","apiforge","-Fc","-f",pg]);
    try {
        docker(["cp","apiforge-postgres:"+pg,path.join(folder,files[0])]);
    } finally { docker(["exec","apiforge-postgres","rm","--",pg]); }

    try {
        await redis.connect();
        const cmd = redis.withAbortSignal(AbortSignal.timeout(10000));
        const count = async () => Number((await cmd.info("persistence")).match(/^rdb_saves:(\d+)/m)?.[1]);
        const before = await count();
        if (!Number.isInteger(before)) throw new Error("Redis ne publie pas le compteur de sauvegardes");
        await cmd.sendCommand(["BGSAVE"]);
        let complete = false;
        for (let i=0;i<80;i++) {
            const info = await cmd.info("persistence");
            if (Number(info.match(/^rdb_saves:(\d+)/m)?.[1]) > before && /rdb_bgsave_in_progress:0/.test(info)) {
                if (!/rdb_last_bgsave_status:ok/.test(info)) throw new Error("Échec du snapshot Redis");
                complete = true;
                break;
            }
            await delay(250);
        }
        if (!complete) throw new Error("Délai de sauvegarde Redis dépassé");
        docker(["cp","apiforge-redis:/data/dump.rdb",path.join(folder,files[1])]);
    } finally { if (redis.isOpen) redis.destroy(); }

    await writeFile(path.join(folder,"manifest.json"),JSON.stringify({
        version:1,marker,
        files:Object.fromEntries(await Promise.all(files.map(async file => [file,await checksum(path.join(folder,file))])))
    },null,2),{flag:"wx"});
    console.log("Sauvegarde créée",path.relative(process.cwd(),folder));
}

async function verified(folder: string) {
    const manifest = JSON.parse(await readFile(path.join(folder,"manifest.json"),"utf8"));
    if (manifest.version !== 1) throw new Error("Version de manifeste inconnue");
    for (const file of files) {
        if (await checksum(path.join(folder,file)) !== manifest.files?.[file]) throw new Error("Empreinte invalide : " + file);
    }
    console.log("Empreintes PostgreSQL et Redis vérifiées");
    return manifest;
}

async function restore(folder: string) {
    const manifest = await verified(folder);
    const tag = randomUUID();
    const pg = "apiforge-restore-pg-"+tag;
    const redis = "apiforge-restore-redis-"+tag;
    const containers: string[] = [];
    try {
        docker(["run","-d","--name",pg,"--network","none","-e","POSTGRES_PASSWORD","-e","POSTGRES_DB=restoredb","postgres:17-alpine"],
            {...process.env,POSTGRES_PASSWORD:randomBytes(32).toString("hex")});
        containers.push(pg);
        docker(["create","--name",redis,"--network","none","redis:7-alpine","redis-server","--appendonly","no"]);
        containers.push(redis);
        docker(["cp",path.join(folder,files[1]),redis+":/data/dump.rdb"]);
        docker(["start",redis]);
        for (let attempt=0;;attempt++) {
            try {
                docker(["exec",pg,"pg_isready","-U","postgres","-h","127.0.0.1","-d","restoredb"]);
                docker(["exec",redis,"redis-cli","PING"]);
                break;
            } catch (error) {
                if (attempt === 40) throw error;
                await delay(500);
            }
        }
        docker(["cp",path.join(folder,files[0]),pg+":/tmp/restore.dump"]);
        docker(["exec",pg,"pg_restore","-U","postgres","-d","restoredb","--no-owner","--no-acl","--exit-on-error","/tmp/restore.dump"]);
        const counts = docker(["exec",pg,"psql","-X","-A","-t","-U","postgres","-d","restoredb","-v","ON_ERROR_STOP=1","-c",
            "SELECT count(*),(SELECT count(*) FROM categories),(SELECT count(checked_at) FROM verifications) FROM apis"]);
        if (!/^\d+\|\d+\|\d+$/.test(counts)) throw new Error("Le catalogue restauré est illisible");
        docker(["exec",redis,"redis-check-rdb","/data/dump.rdb"]);
        const keys = docker(["exec",redis,"redis-cli","DBSIZE"]);
        if (!/^\d+$/.test(keys)) throw new Error("Le Redis restauré est illisible");
        const marker = manifest.marker;
        if (marker && marker.expiresAt>Date.now()) {
            if (!/^apiforge:test:backup:[a-f0-9-]{36}$/.test(marker.key)) throw new Error("Marqueur de test invalide");
            const value = docker(["exec",redis,"redis-cli","--raw","GET",marker.key]);
            const ttl = Number(docker(["exec",redis,"redis-cli","--raw","TTL",marker.key]));
            if (value !== marker.value || ttl <= 0) throw new Error("Valeur ou expiration Redis restaurée incorrecte");
            console.log("Valeur témoin et TTL Redis restaurés");
        }
        console.log("Restauration isolée : API|catégories|vérifications",counts,"clés Redis encore valides",keys);
    } finally {
        for (const name of containers) {
            try { docker(["rm","-f","-v",name]); }
            catch { console.error("Nettoyage à reprendre sur le conteneur de test",name); process.exitCode = 1; }
        }
    }
}

async function main() {
    const [mode,folder] = process.argv.slice(2);
    if (mode === "save") await save(folder === "--test-cache");
    else if (mode === "verify" && folder) await verified(folder);
    else if (mode === "restore-test" && folder) await restore(folder);
    else throw new Error("Utilisation : backup -- save | verify <dossier> | restore-test <dossier>");
}
main().catch(error => {
    console.error(error instanceof Error && !/NOAUTH|WRONGPASS/i.test(error.message) ? error.message : "Échec de la sauvegarde");
    process.exitCode = 1;
});
