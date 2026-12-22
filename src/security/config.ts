export const securityConfig = {
  allowedProtocols: ["https:"],

  allowedPorts: [443],

  timeout: 10000,

  maxRedirects: 3,

  maxResponseSize: 1024 * 1024,

  maxConcurrentRequests: 5,

  userAgent: "APIForge-AI/1.0",

  blockedHosts: [
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
  ],

  blockedSuffixes: [
    ".localhost",
    ".local",
    ".internal",
    ".lan",
    ".home",
    ".test",
    ".onion",
  ],
};
