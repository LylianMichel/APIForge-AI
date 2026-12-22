# Architecture

- `src/catalog`, `src/verification`: PostgreSQL-backed public-apis catalogue and resumable deterministic queues.
- `src/execution`: approved endpoint registry and bounded public request execution.
- `src/platform`: OpenAPI/Postman/MCP inventory, code templates, AES-GCM local vault, bounded workflow interpreter and optional model adapters.
- `src/routes`: loopback Express API; all platform mutations and private views require a timing-safe local bearer token.
- `src/mcp.ts`: stdio MCP. MCP is not an Internet tunnel and cannot reveal the vault.
- `dashboard`: React/Vite; `/api` is proxied to local backend. The platform token is held in page memory only.
- PostgreSQL is authoritative and Redis is used by existing rate/cache services. Migrations are additive.

AI providers cannot call arbitrary endpoints or access filesystem/secrets through a tool. API execution remains subject to existing approval and free-use policy.
