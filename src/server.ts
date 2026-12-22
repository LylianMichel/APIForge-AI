import "dotenv/config";

import express, {
    Request,
    Response,
    NextFunction
} from "express";

import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";

import apiRoutes from "./routes/apis";
import { pool } from "./database/pool";
import platformRoutes from "./routes/platform";
import { runResearch, scheduleStalePricing, seedResearch } from "./verification/research";

const app = express();

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT invalide");

app.disable("x-powered-by");

app.use(helmet());

app.use((req, res, next) => {
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/i.test(req.get("host") ?? "")) {
        res.status(403).json({ error: "Hôte HTTP interdit" });
        return;
    }
    next();
});

app.use(cors({
    origin: [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174"
    ],
    methods: ["GET", "POST", "PATCH", "DELETE"]
}));

app.use(express.json({
    limit: "100kb"
}));

app.use(rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        error: "Trop de requetes"
    }
}));

app.get("/", (_, res) => {
    res.json({
        name: "APIForge AI",
        version: "0.6.0",
        database: "PostgreSQL"
    });
});

app.get("/health", async (_, res) => {
    try {
        await pool.query("SELECT 1");

        res.json({
            status: "online",
            database: "connected"
        });
    } catch {
        res.status(503).json({
            status: "degraded",
            database: "disconnected"
        });
    }
});

app.use("/api/platform", platformRoutes);
app.use("/api", apiRoutes);

app.use((_, res) => {
    res.status(404).json({
        error: "Route introuvable"
    });
});

app.use((
    error: Error,
    _req: Request,
    res: Response,
    _next: NextFunction
) => {
    console.error("Erreur interne HTTP", error.name);

    res.status(500).json({
        error: "Erreur interne du serveur"
    });
});

const server = app.listen(port, "127.0.0.1", (error?: Error) => {
    if (error) {
        console.error("Échec du démarrage HTTP",error.message);
        process.exitCode = 1;
        void pool.end();
        return;
    }
    console.log(`APIForge AI : http://127.0.0.1:${port}`);
    void processResearchBatch();
});

const researchAbort=new AbortController();
let researchBusy=false;
let researchTask:Promise<void>|undefined;
async function processResearchBatch(){
    if(researchBusy||researchAbort.signal.aborted||process.env.APIFORGE_RESEARCH_ENABLED==="0")return;
    researchBusy=true;
    try{
        await seedResearch();
        await scheduleStalePricing();
        for(const kind of ["documentation","pricing","discovery"] as const){
            if(researchAbort.signal.aborted)break;
            const result=await runResearch(kind,1,researchAbort.signal);
            if(result.attempted)console.log("Lot de recherche local terminé",kind,result.attempted);
        }
    }catch(error){
        const code=error&&typeof error==="object"&&"code" in error?String(error.code):"batch_deferred";
        console.error("Lot de recherche local reporté",code);
    }finally{researchBusy=false;}
}
const researchTimer=setInterval(()=>void processResearchBatch(),300_000);
researchTimer.unref();

function shutdown() {
    clearInterval(researchTimer);
    researchAbort.abort();
    server.close(async () => {
        await researchTask?.catch(()=>{});
        await pool.end();
        process.exit(0);
    });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
