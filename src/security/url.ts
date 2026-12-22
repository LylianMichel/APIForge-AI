import { isIP } from "node:net";

import { securityConfig } from "./config";
import { SecurityError } from "./errors";

export function validateUrl(value: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new SecurityError("URL invalide");
  }

  if (!securityConfig.allowedProtocols.includes(url.protocol)) {
    throw new SecurityError("Protocole interdit");
  }

  if (url.username || url.password) {
    throw new SecurityError("Identifiants interdits dans l'URL");
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");

  if (!hostname || !hostname.includes(".")) {
    throw new SecurityError("Nom de domaine invalide");
  }

  if (isIP(hostname) || hostname.includes(":")) {
    throw new SecurityError("Adresse IP directe interdite");
  }

  if (securityConfig.blockedHosts.includes(hostname)) {
    throw new SecurityError("Hôte interdit");
  }

  if (
    securityConfig.blockedSuffixes.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new SecurityError("Domaine interne interdit");
  }

  const port = url.port ? Number(url.port) : 443;

  if (!securityConfig.allowedPorts.includes(port)) {
    throw new SecurityError("Port interdit");
  }

  url.hostname = hostname;
  url.hash = "";

  return url;
}
