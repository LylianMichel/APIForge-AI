import { spawnSync } from "node:child_process";
import { pool } from "../database/pool";
async function main(){
    const lock=await pool.connect();let id:string|undefined;
    try{
        const {rows:[r]}=await lock.query("SELECT pg_try_advisory_lock(174321) AS locked");
        if(!r.locked)throw Error("Synchronisation déjà active");
        id=(await lock.query("INSERT INTO sync_runs DEFAULT VALUES RETURNING id")).rows[0].id;
        function run(command:string,args:string[]){
            const r=spawnSync(command,args,{stdio:"inherit",shell:false});
            if(r.status!==0) throw Error("Échec : "+command+" "+args.join(" "));
        }
        const repo = ["-C", "sources/public-apis"];
        run("git", [...repo, "diff", "--quiet", "HEAD", "--", "README.md"]);
        run("git", [...repo, "fetch", "--no-tags", "https://github.com/public-apis/public-apis.git", "HEAD"]);
        run("git", [...repo, "merge-base", "--is-ancestor", "HEAD", "FETCH_HEAD"]);
        run("git", [...repo, "merge", "--ff-only", "FETCH_HEAD"]);
        const tsx=require.resolve("tsx/cli");
        for(const file of ["src/catalog/importer.ts","src/catalog/validator.ts","src/database/seed.ts"]) run(process.execPath,[tsx,file]);
        await lock.query("UPDATE sync_runs SET status='success',finished_at=NOW(),imported=(SELECT count(*) FROM apis) WHERE id=$1",[id]);
    }catch(e){if(id)await lock.query("UPDATE sync_runs SET status='failed',finished_at=NOW(),error=$2 WHERE id=$1",[id,"Échec de la synchronisation"]);throw e;}
    finally{await lock.query("SELECT pg_advisory_unlock(174321)").catch(()=>{});lock.release();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());
