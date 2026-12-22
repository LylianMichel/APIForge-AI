# API documentation

Existing read endpoints are under `/api` (catalogue, stats, categories, browse, endpoints, operations and history). Additive local-only routes live under `/api/platform` and require `Authorization: Bearer <APIFORGE_ADMIN_TOKEN>`:

- `GET /models`, `GET /generator/targets`, `POST /generator` (`endpointId`, `target`, optional validated parameters).
- `GET /projects`, `GET/POST /vault`, `POST /vault/:id/rotate`, `DELETE /vault/:id`.
- `GET/POST /workflows`, `POST /workflows/:id/run` with explicit `{confirm:true}`.
- `GET/POST /assistant`, `GET/PATCH/DELETE /assistant/:id`, `POST /assistant/:id/stream` (NDJSON).

Inputs use strict Zod schemas. Error bodies deliberately avoid provider/secret details. The generator and execution layers never return stored key material.
