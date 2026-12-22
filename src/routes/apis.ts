import { Router } from "express";

import {
    browseApis,
    getApis,
    getApiById,
    searchApis,
    getCategories,
    getApisByCategory,
    getApisByPricing,
    getExecutableApis,
    getNoAuthApis,
    getStats
} from "../catalog/database-repository";

import { listEndpoints } from "../execution/registry";
import { pricingQueue } from "../verification/pricing";
import { z } from "zod";
import { getOperations, getDocumentationHistory } from "../catalog/operations";
import { pool } from "../database/pool";

const router = Router();
router.get("/browse", async (req,res)=>{
    const args=z.object({
        q:z.string().max(200).default(""),category:z.string().max(100).default(""),
        pricing:z.enum(["","free","freemium","paid","trial","unknown"]).default(""),
        auth:z.enum(["","no"]).default(""),page:z.coerce.number().int().min(1).max(100000).default(1),
        status:z.enum(["","online","offline","restricted","unknown","pending"]).default(""),
        runnable:z.enum(["","yes"]).default(""),
        limit:z.coerce.number().int().min(1).max(100).default(30)
    }).safeParse(req.query);
    if(!args.success){res.status(400).json({error:"Filtres invalides"});return;}
    const a=args.data;
    res.json(await browseApis(a.q,a.category,a.pricing,a.auth,a.page,a.limit,a.status,a.runnable==="yes"));
});
router.get("/operations",async (_,res)=>{res.json(await getOperations());});
router.get("/discoveries/:uid",async (req,res)=>{
    if(!/^[a-f0-9]{64}$/.test(req.params.uid)){res.status(400).json({error:"UID invalide"});return;}
    res.json((await pool.query(`
        SELECT source,protocol,method,path,auth,parameters,discovered_at AS "discoveredAt"
        FROM discovered_operations WHERE api_uid=$1 ORDER BY discovered_at DESC,protocol,operation_key LIMIT 300
    `,[req.params.uid])).rows);
});
router.get("/history/:uid",async (req,res)=>{
    if(!/^[a-f0-9]{64}$/.test(req.params.uid)){res.status(400).json({error:"UID invalide"});return;}
    res.json(await getDocumentationHistory(req.params.uid));
});
router.get("/endpoints",async (_,res)=>{res.json(await listEndpoints(undefined,false));});
router.get("/pricing-queue",async (_,res)=>{res.json(await pricingQueue(100));});


router.get("/stats", async (_, res) => {
    res.json(await getStats());
});

router.get("/categories", async (_, res) => {
    res.json(await getCategories());
});

router.get("/category/:category", async (req, res) => {
    res.json(await getApisByCategory(req.params.category));
});

router.get("/search", async (req, res) => {
    const query = String(req.query.q ?? "").trim();

    if (query.length > 200) {
        res.status(400).json({
            error: "Recherche trop longue"
        });
        return;
    }

    res.json(await searchApis(query));
});

router.get("/free", async (_, res) => {
    res.json(await getApisByPricing("free"));
});

router.get("/freemium", async (_, res) => {
    res.json(await getApisByPricing("freemium"));
});

router.get("/paid", async (_, res) => {
    res.json(await getApisByPricing("paid"));
});

router.get("/unknown-pricing", async (_, res) => {
    res.json(await getApisByPricing("unknown"));
});

router.get("/no-auth", async (_, res) => {
    res.json(await getNoAuthApis());
});

router.get("/executable", async (_, res) => {
    res.json(await getExecutableApis());
});

router.get("/", async (req, res) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 50);

    if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        page > 100000 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        res.status(400).json({
            error: "Pagination invalide"
        });
        return;
    }

    res.json(await getApis(page, limit));
});

router.get("/:id", async (req, res) => {
    const api = await getApiById(req.params.id);

    if (!api) {
        res.status(404).json({
            error: "API introuvable"
        });
        return;
    }

    res.json(api);
});

export default router;
