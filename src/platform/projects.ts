import { pool } from "../database/pool";
export async function listProjects() {
 return (await pool.query(`SELECT p.id,p.name,p.created_at AS "createdAt",
 COALESCE(json_agg(json_build_object('uid',a.uid,'name',a.name)) FILTER(WHERE a.uid IS NOT NULL),'[]') AS apis
 FROM platform_projects p LEFT JOIN project_apis pa ON pa.project_id=p.id
 LEFT JOIN apis a ON a.uid=pa.api_uid GROUP BY p.id ORDER BY p.name`)).rows;
}
export async function linkProjectApi(projectId:string,uid:string) {
 const result=await pool.query(`INSERT INTO project_apis(project_id,api_uid)
 SELECT $1,a.uid FROM apis a WHERE a.uid=$2 ON CONFLICT DO NOTHING`,[projectId,uid]);
 if(!result.rowCount)throw new Error("Projet ou API introuvable");
}
export async function unlinkProjectApi(projectId:string,uid:string) {
 await pool.query("DELETE FROM project_apis WHERE project_id=$1 AND api_uid=$2",[projectId,uid]);
}
