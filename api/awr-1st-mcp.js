import { awrFirstApi } from "../lib/awr-1st.js";

const TOOL_DEFS = [
  {
    name: "awr_1st_get_server_policy",
    description: "Get AWR 1st MCP policy and available read-only tools.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "awr_1st_list_projects",
    description: "List Advanced Web Ranking projects available to this API token.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Optional name, ID, or website search." },
        limit: { type: "number", description: "Maximum projects to return." }
      }
    }
  },
  {
    name: "awr_1st_get_project",
    description: "Get one AWR project by project ID.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "AWR project ID." }
      },
      required: ["project_id"]
    }
  },
  {
    name: "awr_1st_get_project_dates",
    description: "List available ranking dates for an AWR project.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "AWR project ID." }
      },
      required: ["project_id"]
    }
  },
  {
    name: "awr_1st_get_project_keywords",
    description: "List tracked keywords for an AWR project.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "AWR project ID." },
        limit: { type: "number", description: "Maximum keyword rows to return." }
      },
      required: ["project_id"]
    }
  }
];

const TOOL_HANDLERS = {
  awr_1st_get_server_policy: (args) => awrFirstApi.getServerPolicy(args),
  awr_1st_list_projects: (args) => awrFirstApi.listProjects(args),
  awr_1st_get_project: (args) => awrFirstApi.getProject(args),
  awr_1st_get_project_dates: (args) => awrFirstApi.getProjectDates(args),
  awr_1st_get_project_keywords: (args) => awrFirstApi.getProjectKeywords(args)
};

function makeTextResult(result) {
  return {
    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    structuredContent: result
  };
}

function makeJsonRpc(id, result, error) {
  return {
    jsonrpc: "2.0",
    id,
    ...(error ? { error } : { result })
  };
}

async function handleMethod(method, params, hasId) {
  if (method === "initialize") {
    return {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "project-monarch-awr-1st-mcp", version: "0.1.0" }
    };
  }

  if (method === "notifications/initialized") return null;
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: TOOL_DEFS };

  if (method === "tools/call") {
    const name = String(params.name || "");
    const args = params.arguments || {};
    const handler = TOOL_HANDLERS[name];
    if (handler) return makeTextResult(await handler(args));
    throw new Error(`Unknown tool: ${name}`);
  }

  if (!hasId && method.startsWith("notifications/")) return null;
  throw new Error(`Unsupported method: ${method}`);
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method === "GET") {
    res.status(200).json({
      name: "AWR 1st MCP",
      endpoint: "/api/awr-1st-mcp",
      tools: TOOL_DEFS.map((tool) => tool.name)
    });
    return;
  }

  const sessionId = req.headers["mcp-session-id"] || `awr-1st-session-${Date.now()}`;
  res.setHeader("Mcp-Session-Id", sessionId);

  if (req.method === "DELETE") {
    res.status(200).json(makeJsonRpc(null, {}));
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const payload = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const hasId = Object.prototype.hasOwnProperty.call(payload || {}, "id");
    const result = await handleMethod(String(payload?.method || ""), payload?.params || {}, hasId);
    if (!hasId && result === null) {
      res.status(202).end();
      return;
    }
    res.status(200).json(makeJsonRpc(payload?.id ?? null, result));
  } catch (error) {
    res.status(200).json(
      makeJsonRpc(null, undefined, {
        code: -32000,
        message: error instanceof Error ? error.message : "Unknown MCP error"
      })
    );
  }
}
