import { PublicApi } from "../types/api";
import { createApiUid } from "./identity";
function cleanValue(value: string): string {
  return value.replace(/`/g, "").trim();
}
export function parseApis(content: string): PublicApi[] {
  const apis: PublicApi[] = [];
  const lines = content.split(/\r?\n/);

  let category = "";
  let id = 1;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    // Détection de la catégorie
    if (line.startsWith("### ")) {
      category = line.substring(4).trim();
      continue;
    }

    // Ignorer les lignes hors catalogue
    if (!category || !line.startsWith("|")) {
      continue;
    }

    // Séparation des colonnes Markdown
    const columns = line
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split(/(?<!\\)\|/)
      .map((column) => column.trim());

    if (columns.length < 2) {
      continue;
    }

    // Extraction du nom et de l'URL
    const match = columns[0].match(/^\[([^\]]+)\]\((.+)\)$/);

    if (!match) {
      continue;
    }

    const name = match[1].trim();

    const documentationUrl = match[2].trim();

    const description = columns[1].replace(/\\\|/g, "|").trim();

    let auth = "Unknown";
    let https: boolean | null = null;
    let cors = "Unknown";

    let extraColumns: string[] = [];

    // Format classique : 5 colonnes ou plus
    if (columns.length >= 5) {
      auth = cleanValue(columns[2]) || "Unknown";

      const httpsValue = cleanValue(columns[3]).toLowerCase();

      if (httpsValue === "yes") {
        https = true;
      } else if (httpsValue === "no") {
        https = false;
      }

      cors = cleanValue(columns[4]) || "Unknown";
      extraColumns = columns.slice(5);
    } else {
      // Format APILayer ou tableau incomplet
      extraColumns = columns.slice(2);
    }

    const additionalLinks: string[] = [];

    // Extraction des liens supplémentaires
    for (const column of extraColumns) {
      const matches = column.matchAll(/\]\((https?:\/\/[^)]+)\)/gi);

      for (const link of matches) {
        const url = link[1].trim();

        if (!additionalLinks.includes(url)) {
          additionalLinks.push(url);
        }
      }
    }

    const postmanUrl = additionalLinks.find((link) => {
      try {
        const hostname = new URL(link).hostname;

        return (
          hostname === "postman.com" ||
          hostname.endsWith(".postman.com") ||
          hostname === "getpostman.com" ||
          hostname.endsWith(".getpostman.com")
        );
      } catch {
        return false;
      }
    });

    apis.push({
      id: id++,

      uid: createApiUid(name, category, documentationUrl),

      name,
      description,
      category,
      documentationUrl,
      auth,
      https,
      cors,
      additionalLinks,
      postmanUrl,
    });
  }

  return apis;
}
