import { pool } from "../database/pool";
import { getStats } from "./database-repository";
import { getOperations } from "./operations";

Promise.all([getStats(),getOperations()]).then(([catalog,operations])=>{
    console.log(JSON.stringify({generatedAt:new Date(),catalog,operations},null,2));
}).catch(()=>{
    console.error("Rapport indisponible");
    process.exitCode = 1;
}).finally(()=>pool.end());
