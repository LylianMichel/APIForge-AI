import { createHash } from "node:crypto";

export function normalizeUrl(value: string): string {
  const url = new URL(value.trim());

  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_")) {
      url.searchParams.delete(key);
    }
  }

  url.searchParams.sort();

  return url.toString().replace(/\/$/, "");
}

export function createApiUid(
  name: string,
  category: string,
  documentationUrl: string,
): string {
  const identity = JSON.stringify([
    name.trim().toLowerCase(),
    category.trim().toLowerCase(),
    normalizeUrl(documentationUrl),
  ]);

  return createHash("sha256").update(identity).digest("hex");
}
