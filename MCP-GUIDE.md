# Local MCP

Use the existing Codex registration and launcher `scripts/mcp-local.cmd`; inspect it using `codex.cmd mcp get apiforge`. Start Codex after registration if the tools do not appear. The existing MCP has ten tools and its direct test passes. This work preserves MCP stdio; platform routes are local HTTP and authenticated separately. No Secure MCP Tunnel was created, no ChatGPT Plus restriction is bypassed, and no service is published.

Available tools depend on the built-in registry in `src/mcp.ts`; do not assume the planned v1 tool list has been implemented. Existing endpoint execution uses project approval gates.
