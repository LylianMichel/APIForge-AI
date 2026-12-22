import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const cases = [
    { name:"catalog_stats", valid:{}, invalid:{ unexpected:true } },
    { name:"list_categories", valid:{}, invalid:{ unexpected:true } },
    { name:"search_apis", valid:{ query:"pokemon" }, invalid:{ query:" " } },
    { name:"get_api", valid:{ id:"1" }, invalid:{ id:"?" } },
    { name:"apis_by_category", valid:{ category:"Animals" }, invalid:{ category:4 } },
    { name:"apis_by_pricing", valid:{ pricing:"free" }, invalid:{ pricing:"no" } },
    { name:"no_auth_apis", valid:{}, invalid:{ unexpected:true } },
    { name:"executable_apis", valid:{}, invalid:{ unexpected:true } },
    { name:"list_endpoints", valid:{}, invalid:{ uid:"invalid" } },
    { name:"execute_api", valid:{ endpointId:"0" }, invalid:{ endpointId:"x" }, expectedError:true },
    { name:"find_free_apis", valid:{}, invalid:{ unexpected:true } },
    { name:"compare_apis", valid:{ first:"1",second:"2" }, invalid:{ first:"x",second:"2" } },
    { name:"generate_integration", valid:{ endpointId:"0",target:"typescript" }, invalid:{ endpointId:"x",target:"typescript" }, expectedError:true },
    { name:"get_api_quota", valid:{ endpointId:"0" }, invalid:{ endpointId:"x" }, expectedError:true },
    { name:"list_projects", valid:{}, invalid:{ unexpected:true } },
    { name:"list_workflows", valid:{}, invalid:{ unexpected:true } }
];

async function main() {
    const offline = process.argv.includes("--offline");
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: offline ? ["dist/mcp.js"] : [require.resolve("tsx/cli"), "src/mcp.ts"],
        cwd: process.cwd(),
        ...(offline ? { env: { DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test" } } : {})
    });
    const client = new Client({ name:"apiforge-test", version:"1.0.0" });
    try {
        await client.connect(transport);
        const tools = await client.listTools();
        assert.deepEqual(tools.tools.map(tool => tool.name).sort(), cases.map(test => test.name).sort());
        for (const test of cases) {
            const invalid = await client.callTool({ name:test.name, arguments:test.invalid });
            assert(invalid.isError, "EntrÃ©e invalide acceptÃ©e : " + test.name);
            if (offline) continue;
            const valid = await client.callTool({ name:test.name, arguments:test.valid });
            if (test.expectedError) assert(valid.isError, "Unauthorized or absent resource accepted");
            else assert(!valid.isError, "Ã‰chec de lâ€™outil " + test.name);
        }
        console.log(offline
            ? "MCP compilÃ© : liaison stdio, dÃ©couverte et 10 entrÃ©es invalides"
            : "MCP : 16 tools discovered; invalid inputs rejected; reads pass and unauthorized endpoints are refused");
    } finally {
        await client.close();
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });