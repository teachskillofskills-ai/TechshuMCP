import { googleSearchConsoleApi } from "../lib/google-search-console.js";

const reportArgs = {
  site_url: { type: "string", description: "Search Console site URL, such as sc-domain:example.com or https://example.com/" },
  start_date: { type: "string", description: "YYYY-MM-DD. Defaults to 30daysAgo when omitted." },
  end_date: { type: "string", description: "YYYY-MM-DD. Defaults to yesterday when omitted." },
  search_type: { type: "string", description: "web, image, video, news, discover, or googleNews." },
  limit: { type: "number" },
  start_row: { type: "number" },
  filters: { type: "array", items: { type: "object" } }
};

const TOOL_DEFS = [
  {
    name: "google_search_console_get_server_policy",
    description: "Get Search Console MCP policy, default site URL, and required OAuth scopes.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "google_search_console_list_sites",
    description: "List Search Console sites/properties accessible to the OAuth user.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "google_search_console_get_site",
    description: "Get permission/status details for a Search Console site.",
    inputSchema: { type: "object", properties: { site_url: reportArgs.site_url } }
  },
  {
    name: "google_search_console_search_analytics",
    description: "Run a flexible Search Analytics query with custom dimensions and filters.",
    inputSchema: {
      type: "object",
      properties: {
        ...reportArgs,
        dimensions: { type: "array", items: { type: "string" } },
        aggregation_type: { type: "string" },
        data_state: { type: "string" },
        filter_group_type: { type: "string" }
      }
    }
  },
  {
    name: "google_search_console_top_queries",
    description: "Top organic search queries by clicks, impressions, CTR, and position.",
    inputSchema: { type: "object", properties: reportArgs }
  },
  {
    name: "google_search_console_top_pages",
    description: "Top organic landing pages by clicks, impressions, CTR, and position.",
    inputSchema: { type: "object", properties: reportArgs }
  },
  {
    name: "google_search_console_query_page_matrix",
    description: "Query and page matrix to understand which pages rank for which queries.",
    inputSchema: { type: "object", properties: reportArgs }
  },
  {
    name: "google_search_console_countries",
    description: "Organic performance by country.",
    inputSchema: { type: "object", properties: reportArgs }
  },
  {
    name: "google_search_console_devices",
    description: "Organic performance by device.",
    inputSchema: { type: "object", properties: reportArgs }
  },
  {
    name: "google_search_console_dates",
    description: "Organic performance by date for trend analysis.",
    inputSchema: { type: "object", properties: reportArgs }
  },
  {
    name: "google_search_console_search_appearance",
    description: "Organic performance by search appearance/rich-result type.",
    inputSchema: { type: "object", properties: reportArgs }
  },
  {
    name: "google_search_console_page_queries",
    description: "Top queries for one specific page URL.",
    inputSchema: {
      type: "object",
      properties: {
        ...reportArgs,
        page_url: { type: "string" }
      },
      required: ["page_url"]
    }
  },
  {
    name: "google_search_console_branded_vs_nonbranded",
    description: "Summarize query performance into branded and non-branded buckets.",
    inputSchema: {
      type: "object",
      properties: {
        ...reportArgs,
        brand_terms: { type: "array", items: { type: "string" } }
      },
      required: ["brand_terms"]
    }
  },
  {
    name: "google_search_console_inspect_url",
    description: "Inspect a URL's Google index status with the URL Inspection API.",
    inputSchema: {
      type: "object",
      properties: {
        site_url: reportArgs.site_url,
        inspection_url: { type: "string" },
        url: { type: "string" },
        language_code: { type: "string" }
      }
    }
  },
  {
    name: "google_search_console_list_sitemaps",
    description: "List submitted sitemaps for a Search Console site.",
    inputSchema: { type: "object", properties: { site_url: reportArgs.site_url } }
  },
  {
    name: "google_search_console_get_sitemap",
    description: "Get details for one sitemap.",
    inputSchema: {
      type: "object",
      properties: {
        site_url: reportArgs.site_url,
        feedpath: { type: "string" },
        sitemap_url: { type: "string" }
      }
    }
  },
  {
    name: "google_search_console_api_request",
    description: "Advanced read-only Search Console API request.",
    inputSchema: {
      type: "object",
      properties: {
        api: { type: "string", description: "search-console or inspection." },
        method: { type: "string" },
        path: { type: "string" },
        params: { type: "object" },
        payload: { type: "object" }
      },
      required: ["path"]
    }
  }
];

const TOOL_HANDLERS = {
  google_search_console_get_server_policy: (args) => googleSearchConsoleApi.getServerPolicy(args),
  google_search_console_list_sites: (args) => googleSearchConsoleApi.listSites(args),
  google_search_console_get_site: (args) => googleSearchConsoleApi.getSite(args),
  google_search_console_search_analytics: (args) => googleSearchConsoleApi.searchAnalyticsQuery(args),
  google_search_console_top_queries: (args) => googleSearchConsoleApi.topQueries(args),
  google_search_console_top_pages: (args) => googleSearchConsoleApi.topPages(args),
  google_search_console_query_page_matrix: (args) => googleSearchConsoleApi.queryPageMatrix(args),
  google_search_console_countries: (args) => googleSearchConsoleApi.countries(args),
  google_search_console_devices: (args) => googleSearchConsoleApi.devices(args),
  google_search_console_dates: (args) => googleSearchConsoleApi.dates(args),
  google_search_console_search_appearance: (args) => googleSearchConsoleApi.searchAppearance(args),
  google_search_console_page_queries: (args) => googleSearchConsoleApi.pageQueries(args),
  google_search_console_branded_vs_nonbranded: (args) => googleSearchConsoleApi.brandedVsNonbranded(args),
  google_search_console_inspect_url: (args) => googleSearchConsoleApi.inspectUrl(args),
  google_search_console_list_sitemaps: (args) => googleSearchConsoleApi.listSitemaps(args),
  google_search_console_get_sitemap: (args) => googleSearchConsoleApi.getSitemap(args),
  google_search_console_api_request: (args) => googleSearchConsoleApi.apiRequest(args)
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
      serverInfo: { name: "project-monarch-search-console-mcp", version: "0.1.0" }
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
      name: "project-monarch-search-console-mcp",
      endpoint: "/api/search-console-mcp",
      tools: TOOL_DEFS.map((tool) => tool.name)
    });
    return;
  }

  const sessionId = req.headers["mcp-session-id"] || `search-console-session-${Date.now()}`;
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
