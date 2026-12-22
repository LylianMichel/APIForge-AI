import { PublicApi } from "../types/api";

export function deduplicateApis(apis: PublicApi[]): PublicApi[] {
  const uniqueApis = new Map<string, PublicApi>();

  for (const api of apis) {
    const existing = uniqueApis.get(api.uid);

    if (!existing) {
      uniqueApis.set(api.uid, { ...api });
      continue;
    }

    existing.additionalLinks = [
      ...new Set([
        ...(existing.additionalLinks ?? []),
        ...(api.additionalLinks ?? []),
      ]),
    ];

    existing.postmanUrl = existing.postmanUrl ?? api.postmanUrl;

    if (existing.auth === "Unknown") {
      existing.auth = api.auth;
    }

    if (existing.https === null) {
      existing.https = api.https;
    }

    if (existing.cors === "Unknown") {
      existing.cors = api.cors;
    }

    console.log(`Fusion : ${api.name}`);
  }

  return [...uniqueApis.values()].map((api, index) => ({
    ...api,
    id: index + 1,
  }));
}
