import https from "node:https";
import { securityConfig } from "./config";
import { resolveSafeHost } from "./dns";
import { validateUrl } from "./url";
export { validateUrl } from "./url";
export { isPublicIp } from "./ip";

type HttpResult = {
    status: number;
    body: string;
    location?: string;
    contentType: string;
    retryAfter?: string;
};

function request(url: URL, ip: string, signal: AbortSignal, maxBytes: number): Promise<HttpResult> {
    return new Promise((resolve, reject) => {
        const req = https.request({
            hostname: ip,
            servername: url.hostname,
            port: 443,
            path: url.pathname + url.search,
            method: "GET",
            agent: false,
            signal,
            headers: { Host: url.hostname, "User-Agent": securityConfig.userAgent, "Accept-Encoding": "identity" },
            rejectUnauthorized: true
        }, res => {
            const chunks: Buffer[] = [];
            let size = 0;
            res.on("error", reject);
            res.on("aborted", () => reject(new Error("Réponse interrompue")));
            res.on("data", (chunk: Buffer) => {
                size += chunk.length;
                if (size > maxBytes) {
                    req.destroy(new Error("Réponse trop grande"));
                    return;
                }
                chunks.push(chunk);
            });
            res.on("end", () => resolve({
                status: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString("utf8"),
                location: res.headers.location,
                contentType: res.headers["content-type"] ?? "",
                retryAfter: res.headers["retry-after"]
            }));
        });
        req.on("error", reject);
        req.end();
    });
}

export function redirectTarget(url: URL, status: number, location?: string, follow = true) {
    if (![301, 302, 303, 307, 308].includes(status) || !location) return null;
    if (!follow) throw new Error("Redirection interdite");
    return validateUrl(new URL(location, url).href);
}

let active = 0;

export async function safeGet(input: string, options: {
    followRedirects?: boolean;
    beforeRequest?: (url: URL) => Promise<void>;
    maxBytes?: number;
} = {}) {
    if (active >= securityConfig.maxConcurrentRequests) throw new Error("Limite de concurrence");
    active++;
    const start = Date.now();
    const signal = AbortSignal.timeout(securityConfig.timeout);
    const maxBytes = Math.min(options.maxBytes ?? securityConfig.maxResponseSize,securityConfig.maxResponseSize);
    try {
        let url = validateUrl(input);
        for (let hop = 0; hop <= securityConfig.maxRedirects; hop++) {
            await options.beforeRequest?.(url);
            signal.throwIfAborted();
            const [address] = await resolveSafeHost(url.hostname, signal);
            signal.throwIfAborted();
            // Dial the validated address directly and keep the original TLS hostname.
            const result = await request(url, address.address, signal,maxBytes);
            const target = redirectTarget(url, result.status, result.location, options.followRedirects);
            if (!target) return { ...result, url: url.href, ms: Date.now() - start };
            url = target;
        }
        throw new Error("Trop de redirections");
    } finally {
        active--;
    }
}
