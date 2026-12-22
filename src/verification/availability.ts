import { safeGet } from "../security/client";

export type DocumentationStatus =
    "online" | "offline" | "restricted" | "unknown";

export interface AvailabilityResult {
    status: DocumentationStatus;
    httpStatus: number | null;
    responseTime: number | null;
    error: string | null;
    finalUrl?: string;
    sourceUrl?: string;
}

export function classifyStatus(code: number): DocumentationStatus {
    if (code >= 200 && code < 300) return "online";
    if ([401, 403, 429].includes(code)) return "restricted";
    if ([404, 410].includes(code)) return "offline";
    return "unknown";
}

export async function checkAvailability(
    url: string
): Promise<AvailabilityResult> {

    try {
        const response = await safeGet(url);

        return {
            status: classifyStatus(response.status),
            httpStatus: response.status,
            responseTime: response.ms,
            finalUrl: response.url,
            error: null
        };

    } catch (error) {
        return {
            status: "unknown",
            httpStatus: null,
            responseTime: null,
            error: error instanceof Error
                ? error.message
                : String(error)
        };
    }
}
