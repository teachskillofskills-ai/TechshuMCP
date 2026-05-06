import { googleAdsApi } from "../lib/google-ads.js";

const GOOGLE_ADS_TOOL_DEFS = [
  {
    name: "google_ads_get_server_policy",
    description: "Get current server policy and default Google Ads configuration.",
    inputSchema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "google_ads_list_accessible_customers",
    description: "List Google Ads customer resource names accessible to the OAuth user.",
    inputSchema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "google_ads_list_accessible_account_profiles",
    description: "List accessible Google Ads accounts with names and manager flags. Use this before asking the user for an account ID.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number" }
      }
    }
  },
  {
    name: "google_ads_discover_manager_accounts",
    description: "Discover all accessible manager/MCC accounts, optionally with their connected child accounts. Use this to find mother accounts across all accessible roots.",
    inputSchema: {
      type: "object",
      properties: {
        include_children: { type: "boolean" },
        children_manager_only: { type: "boolean" },
        child_limit: { type: "number" },
        accessible_limit: { type: "number" },
        status_filter: { type: "string" },
        level_max: { type: "number" }
      }
    }
  },
  {
    name: "google_ads_search_accounts",
    description: "Search accessible Google Ads accounts and child accounts by name or customer ID, such as 'Sattva'. Use this whenever the user gives an account/client/MCC name instead of an ID. Returns matching account IDs and parent manager context.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        name: { type: "string" },
        customer_id: { type: "string" },
        include_children: { type: "boolean" },
        manager_only: { type: "boolean" },
        status_filter: { type: "string" },
        level_max: { type: "number" },
        child_limit: { type: "number" },
        accessible_limit: { type: "number" },
        limit: { type: "number" }
      }
    }
  },
  {
    name: "google_ads_find_customer",
    description: "Find a Google Ads customer, client account, or MCC/manager by human name or customer ID. This is the simplest lookup tool for prompts like 'find Sattva', 'show Sattva campaigns', or 'which account is Sattva?'.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Account name or customer ID, for example Sattva or 497-433-5123." },
        name: { type: "string", description: "Alias for query." },
        customer_name: { type: "string", description: "Alias for query." },
        customer_id: { type: "string", description: "Google Ads customer ID, with or without dashes." },
        include_children: { type: "boolean", description: "Defaults to true so child accounts under MCCs are searched." },
        manager_only: { type: "boolean", description: "Set true to return only MCC/manager accounts." },
        status_filter: { type: "string" },
        level_max: { type: "number" },
        child_limit: { type: "number" },
        accessible_limit: { type: "number" },
        limit: { type: "number" }
      }
    }
  },
  {
    name: "google_ads_list_connected_accounts",
    description: "List direct or nested accounts under a known manager account. If the manager ID is unknown, use google_ads_search_accounts or google_ads_discover_manager_accounts first.",
    inputSchema: {
      type: "object",
      properties: {
        manager_customer_id: { type: "string" },
        include_root: { type: "boolean" },
        status_filter: { type: "string" },
        level_max: { type: "number" },
        manager_only: { type: "boolean" },
        limit: { type: "number" },
        login_customer_id: { type: "string" }
      }
    }
  },
  {
    name: "google_ads_run_gaql_query",
    description: "Run a read-only GAQL SELECT query against a Google Ads customer. Use customer_id and query; use login_customer_id when querying a client through a manager/MCC.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string", description: "Google Ads customer ID, with or without dashes." },
        query: { type: "string", description: "Read-only GAQL query beginning with SELECT." },
        login_customer_id: { type: "string", description: "Optional manager/MCC customer ID for the login-customer-id header." },
        max_rows: { type: "number", description: "Maximum rows to return. Defaults to 10000." }
      },
      required: ["customer_id", "query"]
    }
  },
  {
    name: "google_ads_get_account_overview",
    description: "Get live Google Ads account overview metrics for a customer.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_campaigns",
    description: "List live Google Ads campaigns with metrics for a customer.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        campaign_status: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_ad_groups",
    description: "List ad groups with metrics for a customer.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        campaign_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        status: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_keywords",
    description: "List keyword criteria with metrics for a customer.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        campaign_id: { type: "string" },
        ad_group_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        status: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_search_terms_report",
    description: "Get search term performance report.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        campaign_id: { type: "string" },
        ad_group_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_ads_and_creatives",
    description: "List ads and creative fields with metrics.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        campaign_id: { type: "string" },
        ad_group_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        status: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_generate_keyword_ideas",
    description: "Generate keyword ideas from keywords and/or a page URL.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        keywords: { type: "array", items: { type: "string" } },
        page_url: { type: "string" },
        language_constant: { type: "string" },
        language_id: { type: "string" },
        geo_target_constants: { type: "array", items: { type: "string" } },
        location_ids: { type: "array", items: { type: "string" } },
        keyword_plan_network: { type: "string" },
        include_adult_keywords: { type: "boolean" },
        limit: { type: "number" },
        login_customer_id: { type: "string" }
      }
    }
  },
  {
    name: "google_ads_suggest_geo_targets",
    description: "Suggest Google Ads geo target constants by location names.",
    inputSchema: {
      type: "object",
      properties: {
        location_names: { type: "array", items: { type: "string" } },
        query: { type: "string" },
        locale: { type: "string" },
        country_code: { type: "string" },
        login_customer_id: { type: "string" }
      }
    }
  },
  {
    name: "google_ads_list_language_constants",
    description: "List Google Ads language constants, optionally filtered by name.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        name_contains: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" }
      },
      required: ["customer_id"]
    }
  },
  {
    name: "google_ads_list_assets",
    description: "List account assets/extensions.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        asset_type: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_user_lists",
    description: "List remarketing user lists.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" }
      },
      required: ["customer_id"]
    }
  },
  {
    name: "google_ads_list_audiences",
    description: "List Google Ads audiences.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" }
      },
      required: ["customer_id"]
    }
  },
  {
    name: "google_ads_list_recommendations",
    description: "List Google Ads recommendations.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        recommendation_type: { type: "string" },
        include_dismissed: { type: "boolean" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_shared_negative_keyword_lists",
    description: "List shared negative keyword lists.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" }
      },
      required: ["customer_id"]
    }
  },
  {
    name: "google_ads_list_performance_max_asset_groups",
    description: "List Performance Max asset groups with metrics.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        campaign_id: { type: "string" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_shopping_product_performance",
    description: "List Shopping product performance metrics.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        date_range: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        campaign_id: { type: "string" },
        min_impressions: { type: "number" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_list_conversion_actions",
    description: "List conversion actions.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        include_removed: { type: "boolean" },
        limit: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      }
    }
  },
  {
    name: "google_ads_conversion_tracking_diagnostics",
    description: "Summarize conversion tracking setup and conversion action health.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        login_customer_id: { type: "string" }
      },
      required: ["customer_id"]
    }
  },
  {
    name: "google_ads_generate_keyword_historical_metrics",
    description: "Generate historical keyword metrics.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        keywords: { type: "array", items: { type: "string" } },
        language_constant: { type: "string" },
        language_id: { type: "string" },
        geo_target_constants: { type: "array", items: { type: "string" } },
        location_ids: { type: "array", items: { type: "string" } },
        keyword_plan_network: { type: "string" },
        include_adult_keywords: { type: "boolean" },
        login_customer_id: { type: "string" }
      },
      required: ["customer_id", "keywords"]
    }
  },
  {
    name: "google_ads_detect_performance_anomalies",
    description: "Compare recent and previous 7-day windows for spend, conversion, and CTR anomalies.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: { type: "string" },
        spend_spike_ratio: { type: "number" },
        conversion_drop_ratio: { type: "number" },
        ctr_drop_ratio: { type: "number" },
        login_customer_id: { type: "string" },
        auto_resolve_manager: { type: "boolean" }
      },
      required: ["customer_id"]
    }
  },
  {
    name: "google_ads_api_request",
    description: "Advanced read-only Google Ads REST API request.",
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string" },
        path: { type: "string" },
        params: { type: "object" },
        login_customer_id: { type: "string" }
      },
      required: ["method", "path"]
    }
  }
];

const TOOL_DEFS = GOOGLE_ADS_TOOL_DEFS;

const GOOGLE_ADS_TOOL_HANDLERS = {
  google_ads_get_server_policy: (args) => googleAdsApi.getServerPolicy(args),
  google_ads_list_accessible_customers: (args) => googleAdsApi.listAccessibleCustomers(args),
  google_ads_list_accessible_account_profiles: (args) => googleAdsApi.listAccessibleAccountProfiles(args),
  google_ads_discover_manager_accounts: (args) => googleAdsApi.discoverManagerAccounts(args),
  google_ads_search_accounts: (args) => googleAdsApi.searchAccounts(args),
  google_ads_find_customer: (args) => googleAdsApi.findCustomer(args),
  google_ads_list_connected_accounts: (args) => googleAdsApi.listConnectedAccounts(args),
  google_ads_run_gaql_query: (args) => googleAdsApi.runGaqlQuery(args),
  google_ads_get_account_overview: (args) => googleAdsApi.getAccountOverview(args),
  google_ads_list_campaigns: (args) => googleAdsApi.listCampaigns(args),
  google_ads_list_ad_groups: (args) => googleAdsApi.listAdGroups(args),
  google_ads_list_keywords: (args) => googleAdsApi.listKeywords(args),
  google_ads_search_terms_report: (args) => googleAdsApi.searchTermsReport(args),
  google_ads_list_ads_and_creatives: (args) => googleAdsApi.listAdsAndCreatives(args),
  google_ads_generate_keyword_ideas: (args) => googleAdsApi.generateKeywordIdeas(args),
  google_ads_suggest_geo_targets: (args) => googleAdsApi.suggestGeoTargets(args),
  google_ads_list_language_constants: (args) => googleAdsApi.listLanguageConstants(args),
  google_ads_list_assets: (args) => googleAdsApi.listAssets(args),
  google_ads_list_user_lists: (args) => googleAdsApi.listUserLists(args),
  google_ads_list_audiences: (args) => googleAdsApi.listAudiences(args),
  google_ads_list_recommendations: (args) => googleAdsApi.listRecommendations(args),
  google_ads_list_shared_negative_keyword_lists: (args) => googleAdsApi.listSharedNegativeKeywordLists(args),
  google_ads_list_performance_max_asset_groups: (args) => googleAdsApi.listPerformanceMaxAssetGroups(args),
  google_ads_list_shopping_product_performance: (args) => googleAdsApi.listShoppingProductPerformance(args),
  google_ads_list_conversion_actions: (args) => googleAdsApi.listConversionActions(args),
  google_ads_conversion_tracking_diagnostics: (args) => googleAdsApi.conversionTrackingDiagnostics(args),
  google_ads_generate_keyword_historical_metrics: (args) => googleAdsApi.generateKeywordHistoricalMetrics(args),
  google_ads_detect_performance_anomalies: (args) => googleAdsApi.detectPerformanceAnomalies(args),
  google_ads_api_request: (args) => googleAdsApi.apiRequest(args)
};

const TOOL_HANDLERS = GOOGLE_ADS_TOOL_HANDLERS;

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
      capabilities: {
        tools: {}
      },
      serverInfo: {
        name: "project-monarch-vercel-mcp",
        version: "0.1.0"
      }
    };
  }

  if (method === "notifications/initialized") return null;
  if (method === "ping") return {};

  if (method === "tools/list") {
    return { tools: TOOL_DEFS };
  }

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

async function handlePayload(payload) {
  const hasId = Object.prototype.hasOwnProperty.call(payload || {}, "id");
  try {
    const result = await handleMethod(String(payload?.method || ""), payload?.params || {}, hasId);
    if (!hasId && result === null) return null;
    return makeJsonRpc(payload?.id ?? null, result);
  } catch (error) {
    if (!hasId) return null;
    return makeJsonRpc(payload?.id ?? null, undefined, {
      code: -32000,
      message: error instanceof Error ? error.message : "Unknown MCP error"
    });
  }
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
      name: "project-monarch-vercel-mcp",
      endpoint: "/api/mcp",
      tools: TOOL_DEFS.map((tool) => tool.name),
      tool_definitions: TOOL_DEFS
    });
    return;
  }

  if (req.method !== "POST" && req.method !== "DELETE") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const sessionId = req.headers["mcp-session-id"] || `session-${Date.now()}`;
  res.setHeader("Mcp-Session-Id", sessionId);

  if (req.method === "DELETE") {
    res.status(200).json(makeJsonRpc(null, {}));
    return;
  }

  try {
    const payload = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    if (Array.isArray(payload)) {
      const responses = (await Promise.all(payload.map((item) => handlePayload(item)))).filter(Boolean);
      if (!responses.length) {
        res.status(202).end();
        return;
      }
      res.status(200).json(responses);
      return;
    }

    const response = await handlePayload(payload);
    if (response === null) {
      res.status(202).end();
      return;
    }
    res.status(200).json(response);
  } catch (error) {
    res.status(200).json(
      makeJsonRpc(null, undefined, {
        code: -32000,
        message: error instanceof Error ? error.message : "Unknown MCP error"
      })
    );
  }
}
