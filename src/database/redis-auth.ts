import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createClient } from "redis";

function client(url: string) {
    const connection = createClient({url,socket:{connectTimeout:4000,reconnectStrategy:false},disableOfflineQueue:true});
    connection.on("error",()=>{});
    return connection;
}
function identity(base: string, name: string, password: string) {
    const url = new URL(base);
    url.username = name;
    url.password = password;
    return url.href;
}

const common = ["+ping","+client|setinfo","+client|setname"];
const cache = ["~apiforge:*","~apiforge-test-*","+get","+set","+ttl","+incr","+expire","+pexpire","+exists","+eval",...common];
const backup = ["+info","+bgsave",...common];

async function main() {
    const base = process.env.REDIS_URL;
    if (!base) throw new Error("REDIS_URL manquante");
    if (new URL(base).username) {
        const authenticated = client(base);
        try {
            await authenticated.connect();
            console.log("Redis répond déjà avec un utilisateur dédié");
        } finally { if (authenticated.isOpen) authenticated.destroy(); }
        return;
    }
    const original = client(base);
    const applicationPassword = randomBytes(32).toString("hex");
    const backupPassword = randomBytes(32).toString("hex");
    const application = identity(base,"apiforge",applicationPassword);
    const operator = identity(base,"apiforge-backup",backupPassword);
    const cacheConnection = client(application);
    const backupConnection = client(operator);
    try {
        await original.connect();
        const cmd = original.withAbortSignal(AbortSignal.timeout(10000));
        const users = await cmd.sendCommand<string[]>(["ACL","USERS"]);
        if (users.some(user => !["default","apiforge","apiforge-backup"].includes(user))) {
            throw new Error("ACL tierce détectée. Examiner les utilisateurs avant la bascule.");
        }
        const usersWithPassword = [
            {name:"apiforge",secret:applicationPassword,rules:cache},
            {name:"apiforge-backup",secret:backupPassword,rules:backup}
        ];
        for (const user of usersWithPassword) {
            await cmd.sendCommand(["ACL","SETUSER",user.name,"reset","on",">"+user.secret,...user.rules]);
        }

        await cacheConnection.connect();
        const redis = cacheConnection.withAbortSignal(AbortSignal.timeout(5000));
        await redis.set("apiforge:test:acl","ok",{EX:30});
        if (await redis.get("apiforge:test:acl") !== "ok") throw new Error("Échec du test du compte applicatif");
        await backupConnection.connect();
        await backupConnection.withAbortSignal(AbortSignal.timeout(5000)).info("persistence");

        const lines = usersWithPassword.map(user => `user ${user.name} on #${createHash("sha256").update(user.secret).digest("hex")} ${user.rules.join(" ")}`);
        await mkdir(".redis",{recursive:true});
        await writeFile(".redis/users.acl",["user default off resetpass -@all",...lines,""].join("\n"));
        const copied = spawnSync("docker",["cp",".redis/users.acl","apiforge-redis:/data/apiforge-users.acl"],{timeout:15000});
        if (copied.status !== 0) throw new Error("Impossible de conserver le fichier ACL dans le volume Redis");
        const old = await readFile(".env","utf8");
        const kept = old.split(/\r?\n/).filter(line => !/^\s*(?:export\s+)?REDIS_(?:URL|ADMIN_URL)\s*=/.test(line)).join("\n").trimEnd();
        const temporary = ".redis/env.pending";
        await writeFile(temporary,kept+"\nREDIS_URL="+application+"\nREDIS_ADMIN_URL="+operator+"\n");
        await rename(temporary,".env");

        await cmd.sendCommand(["ACL","SETUSER","default","off","resetpass","-@all","+client|kill"]);
        await cmd.sendCommand(["CLIENT","KILL","USER","default","SKIPME","yes"]);
        console.log("Redis authentifié : compte applicatif et compte de sauvegarde vérifiés, accès anonyme désactivé");
    } finally {
        for (const redis of [original,cacheConnection,backupConnection]) if (redis.isOpen) redis.destroy();
    }
}

main().catch(error => {
    console.error(typeof error?.code === "string" ? error.code : "Échec de la bascule ACL. Examiner la configuration sans afficher les secrets.");
    process.exitCode = 1;
});
