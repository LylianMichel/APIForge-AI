# Security

Local backend and dashboard bind to 127.0.0.1. Platform APIs require `APIFORGE_ADMIN_TOKEN`; responses are no-store. Keep `.env` private and ignored. `APIFORGE_VAULT_KEY` is a 32-byte hex key for AES-256-GCM; back it up separately from encrypted database backups. Losing it makes vault entries unrecoverable.

Never send provider keys to models/MCP or commit them. Remote model use can transmit prompts and may incur charges; it is disabled unless the environment explicitly enables it and the request also consents. No provider key is needed for deterministic catalog chat.

Endpoint execution remains governed by existing URL/IP/redirect validation, host-specific quotas, approval, timeout and body limits. Do not expose local ports publicly. `npm audit` could not contact the configured npm registry in the recorded run, so dependency advisories were not verified.
