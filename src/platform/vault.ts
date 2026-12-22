import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { pool } from "../database/pool";

const keyMaterial=()=>{
    const raw=process.env.APIFORGE_VAULT_KEY;
    if(!raw||!/^[a-f0-9]{64}$/i.test(raw))throw new Error("Coffre verrouillé");
    return Buffer.from(raw,"hex");
};
export function encryptSecret(id:string,provider:string,secret:string) {
    const iv=randomBytes(12);
    const cipher=createCipheriv("aes-256-gcm",keyMaterial(),iv);
    cipher.setAAD(Buffer.from(id+"\0"+provider));
    const data=Buffer.concat([cipher.update(secret,"utf8"),cipher.final()]);
    return {version:1,iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),data:data.toString("base64")};
}
export function decryptSecret(id:string,provider:string,value:ReturnType<typeof encryptSecret>) {
    if(value.version!==1)throw new Error("Version de coffre inconnue");
    const decipher=createDecipheriv("aes-256-gcm",keyMaterial(),Buffer.from(value.iv,"base64"));
    decipher.setAAD(Buffer.from(id+"\0"+provider));
    decipher.setAuthTag(Buffer.from(value.tag,"base64"));
    return Buffer.concat([decipher.update(Buffer.from(value.data,"base64")),decipher.final()]).toString("utf8");
}

const keyInput=z.strictObject({
    provider:z.string().trim().min(1).max(80),label:z.string().trim().min(1).max(100),
    projectId:z.uuid().nullable().optional(),expiresAt:z.iso.datetime().nullable().optional(),
    secret:z.string().min(8).max(8192)
});
const rotateInput=z.strictObject({secret:z.string().min(8).max(8192),expiresAt:z.iso.datetime().nullable().optional()});

export async function listVault() {
    return (await pool.query(`SELECT id,project_id AS "projectId",provider,label,expires_at AS "expiresAt",
        revoked_at AS "revokedAt",updated_at AS "updatedAt" FROM vault_keys ORDER BY updated_at DESC LIMIT 200`)).rows;
}

export async function keyHistory(id:string) {
    return (await pool.query(`SELECT action,happened_at AS "happenedAt" FROM vault_events
        WHERE key_id=$1 ORDER BY happened_at DESC LIMIT 50`,[z.uuid().parse(id)])).rows;
}

export async function createVaultKey(input:unknown) {
    const key=keyInput.parse(input);
    const id=randomUUID();
    await pool.query(`
        WITH saved AS (
            INSERT INTO vault_keys(id,project_id,provider,label,encrypted,expires_at)
            VALUES($1,$2,$3,$4,$5,$6) RETURNING id
        )
        INSERT INTO vault_events(key_id,action) SELECT id,'create' FROM saved`,
    [id,key.projectId??null,key.provider,key.label,JSON.stringify(encryptSecret(id,key.provider,key.secret)),key.expiresAt??null]);
    return {id};
}

export async function rotateVaultKey(id:string,input:unknown) {
    const key=rotateInput.parse(input);
    const {rows:[current]}=await pool.query("SELECT provider FROM vault_keys WHERE id=$1 AND revoked_at IS NULL",[z.uuid().parse(id)]);
    if(!current)throw new Error("Clé indisponible");
    const updated=await pool.query(`
        WITH saved AS (
            UPDATE vault_keys SET encrypted=$2,expires_at=$3,updated_at=clock_timestamp()
            WHERE id=$1 AND revoked_at IS NULL RETURNING id
        )
        INSERT INTO vault_events(key_id,action) SELECT id,'rotate' FROM saved`,
    [id,JSON.stringify(encryptSecret(id,current.provider,key.secret)),key.expiresAt??null]);
    if(!updated.rowCount)throw new Error("Clé indisponible");
}

export async function revokeVaultKey(id:string) {
    const result=await pool.query(`
        WITH changed AS (
            UPDATE vault_keys SET encrypted=NULL,revoked_at=clock_timestamp(),updated_at=clock_timestamp()
            WHERE id=$1 AND revoked_at IS NULL RETURNING id
        )
        INSERT INTO vault_events(key_id,action) SELECT id,'revoke' FROM changed`,[z.uuid().parse(id)]);
    if(!result.rowCount)throw new Error("Clé indisponible");
}
