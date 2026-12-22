import { z } from "zod";
import { validateUrl } from "../security/client";

const parameterName = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/);
const credentialName = /^(api[-_]?key|key|token|access[-_]?token|secret|password|authorization|signature|client[-_]?secret)$/i;

export const parameterSchema = z.record(parameterName, z.discriminatedUnion("type", [
    z.object({type: z.literal("enum"), values: z.array(z.string().min(1).max(80)).min(1).max(100)}),
    z.object({type: z.literal("number"), min: z.number(), max: z.number(), integer: z.literal(true).optional()}),
    z.object({type: z.literal("text"), max: z.number().int().min(1).max(100)})
])).refine(rules => Object.entries(rules).length <= 10 && Object.entries(rules).every(([name, rule]) =>
    !credentialName.test(name) && (rule.type !== "number" || rule.min <= rule.max)));
export const argsSchema = z.record(parameterName, z.union([z.string().max(100), z.number()]));

export function buildUrl(base: string, rules: unknown, input: unknown): string {
    const url = validateUrl(base);
    if ([...url.searchParams.keys()].some(name => credentialName.test(name))) {
        throw new Error("Identifiants interdits dans l’URL");
    }
    const schema = parameterSchema.parse(rules);
    const args = argsSchema.parse(input);
    if (Object.keys(args).length > 10) throw Error("Trop de paramètres");
    for (const [key, value] of Object.entries(args)) {
        if (!Object.hasOwn(schema, key)) throw Error("Paramètre non autorisé");
        const rule = schema[key];
        if (rule.type === "enum" && (typeof value !== "string" || !rule.values.includes(value))) throw Error("Valeur non autorisée");
        if (rule.type === "number" && (typeof value !== "number" || !Number.isFinite(value) || value < rule.min || value > rule.max || (rule.integer && !Number.isInteger(value)))) throw Error("Nombre hors limites");
        if (rule.type === "text" && (typeof value !== "string" || value.length > rule.max || !value.trim() || /[\u0000-\u001f\u007f]/.test(value))) throw Error("Texte invalide");
        url.searchParams.set(key, String(value));
    }
    return url.href;
}
