# APIForge AI

APIForge is a local TypeScript API catalogue, verification queue, guarded endpoint runner and MCP server. The dashboard and backend bind to loopback. Existing PostgreSQL and Redis data are retained.

## Start locally

1. Start the existing PostgreSQL and Redis containers: `docker compose up -d`.
2. Install/check local admin settings once: `npm.cmd run local:setup` (creates only missing random local keys in ignored `.env`).
3. Run additive migrations: `npm.cmd run db:migrate`.
4. Start backend: `npm.cmd run dev` (port 3001).
5. In another terminal: `npm.cmd --prefix dashboard run dev` (port 5174).

Use the dashboard's local admin token from `.env` for Platform pages. Do not paste it into chat. Ollama is optional; install/start it and pull a model yourself. API qualification jobs do not need an AI model.

See [INSTALLATION.md](INSTALLATION.md), [MCP-GUIDE.md](MCP-GUIDE.md), [OLLAMA-GUIDE.md](OLLAMA-GUIDE.md), and [FINAL-REPORT.md](FINAL-REPORT.md). The v0.6–v1.0 work is incremental; the remaining gaps are listed in the report.
