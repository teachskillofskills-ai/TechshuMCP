import { BLOB_STORAGE_TOOL_DEFS, BLOB_STORAGE_TOOL_HANDLERS } from "../lib/blob-storage-mcp.js";

const TOOL_DEFS = BLOB_STORAGE_TOOL_DEFS;
const TOOL_HANDLERS = BLOB_STORAGE_TOOL_HANDLERS;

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
      serverInfo: { name: "project-monarch-blob-storage-mcp", version: "0.1.0" }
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
      name: "project-monarch-blob-storage-mcp",
      endpoint: "/api/blob-storage-mcp",
      tools: TOOL_DEFS.map((tool) => tool.name)
    });
    return;
  }

  const sessionId = req.headers["mcp-session-id"] || `blob-storage-session-${Date.now()}`;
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
