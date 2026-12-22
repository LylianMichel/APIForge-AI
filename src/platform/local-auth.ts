import { timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

const allowed=new Set(["http://localhost:3001","http://127.0.0.1:3001","http://localhost:5174","http://127.0.0.1:5174"]);
export function localAuth(req:Request,res:Response,next:NextFunction) {
    const origin=req.get("origin");
    if(origin && !allowed.has(origin)){res.sendStatus(403);return;}
    const configured=process.env.APIFORGE_ADMIN_TOKEN;
    if(!configured||!/^[a-f0-9]{64}$/i.test(configured)){res.status(503).json({error:"Administrateur local à configurer"});return;}
    const candidate=req.get("authorization");
    const expected=Buffer.from("Bearer "+configured);
    const actual=Buffer.from(candidate??"");
    if(actual.length!==expected.length||!timingSafeEqual(expected,actual)){res.sendStatus(401);return;}
    res.set("Cache-Control","no-store");
    next();
}
