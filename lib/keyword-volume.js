import { googleAdsApi } from "./google-ads.js";

function arrayOfStrings(value, fieldName, { required = false, max = 100 } = {}) {
  const items = Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
  if (required && items.length === 0) {
    throw new Error(`${fieldName} must include at least one value`);
  }
  return items.slice(0, max);
}

function optionalBoolean(value) {
  if (value === undefined || value === null || value === "") return undefined;
  return Boolean(value);
}

function normalizeNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function microsToCurrency(value) {
  const micros = normalizeNumber(value);
  return micros === null ? null : micros / 1000000;
}

function normalizeMonthlySearches(monthlySearchVolumes) {
  if (!Array.isArray(monthlySearchVolumes)) return [];
  return monthlySearchVolumes
    .map((item) => ({
      year: normalizeNumber(item?.year),
      month: item?.month ?? null,
      monthly_searches: normalizeNumber(item?.monthlySearches)
    }))
    .filter((item) => item.year !== null || item.month !== null || item.monthly_searches !== null);
}

function normalizeKeywordItem(result) {
  const metrics = result?.keywordMetrics || {};
  return {
    keyword: result?.text ?? null,
    close_variants: Array.isArray(result?.closeVariants) ? result.closeVariants : [],
    avg_monthly_searches: normalizeNumber(metrics?.avgMonthlySearches),
    monthly_search_volumes: normalizeMonthlySearches(metrics?.monthlySearchVolumes),
    competition_level: metrics?.competition ?? null,
    competition_index: normalizeNumber(metrics?.competitionIndex),
    low_top_of_page_bid: microsToCurrency(metrics?.lowTopOfPageBidMicros),
    high_top_of_page_bid: microsToCurrency(metrics?.highTopOfPageBidMicros),
    average_cpc: microsToCurrency(metrics?.averageCpcMicros),
    low_top_of_page_bid_micros: normalizeNumber(metrics?.lowTopOfPageBidMicros),
    high_top_of_page_bid_micros: normalizeNumber(metrics?.highTopOfPageBidMicros),
    average_cpc_micros: normalizeNumber(metrics?.averageCpcMicros)
  };
}

function sortResults(results, sortBy) {
  if (!sortBy) return results;

  const sortable = [...results];
  const byNumberDesc = (field) => sortable.sort((left, right) => (right[field] ?? -Infinity) - (left[field] ?? -Infinity));
  const byNumberAsc = (field) => sortable.sort((left, right) => (left[field] ?? Infinity) - (right[field] ?? Infinity));

  switch (String(sortBy).trim().toLowerCase()) {
    case "search_volume_desc":
    case "avg_monthly_searches_desc":
      return byNumberDesc("avg_monthly_searches");
    case "search_volume_asc":
    case "avg_monthly_searches_asc":
      return byNumberAsc("avg_monthly_searches");
    case "cpc_desc":
    case "average_cpc_desc":
      return byNumberDesc("average_cpc");
    case "cpc_asc":
    case "average_cpc_asc":
      return byNumberAsc("average_cpc");
    case "competition_desc":
    case "competition_index_desc":
      return byNumberDesc("competition_index");
    case "competition_asc":
    case "competition_index_asc":
      return byNumberAsc("competition_index");
    default:
      return results;
  }
}

function summarizeResults(results) {
  const volumes = results.map((item) => item.avg_monthly_searches).filter((value) => value !== null);
  const avgVolume = volumes.length
    ? Math.round(volumes.reduce((sum, value) => sum + value, 0) / volumes.length)
    : null;

  const topByVolume = [...results]
    .filter((item) => item.avg_monthly_searches !== null)
    .sort((left, right) => (right.avg_monthly_searches || 0) - (left.avg_monthly_searches || 0))[0] || null;

  const topByCpc = [...results]
    .filter((item) => item.average_cpc !== null)
    .sort((left, right) => (right.average_cpc || 0) - (left.average_cpc || 0))[0] || null;

  return {
    total_keywords: results.length,
    avg_monthly_searches: avgVolume,
    top_keyword_by_volume: topByVolume
      ? {
          keyword: topByVolume.keyword,
          avg_monthly_searches: topByVolume.avg_monthly_searches
        }
      : null,
    top_keyword_by_cpc: topByCpc
      ? {
          keyword: topByCpc.keyword,
          average_cpc: topByCpc.average_cpc
        }
      : null
  };
}

class KeywordVolumeApi {
  getServerPolicy() {
    const policy = googleAdsApi.getServerPolicy();
    return {
      name: "project-monarch-keyword-volume-mcp",
      provider: "Google Ads API",
      endpoint_family: "keyword historical metrics only",
      default_customer_id: policy.default_customer_id,
      default_login_customer_id: policy.default_login_customer_id,
      default_language_id: "1000",
      default_location_ids: ["2356"],
      note:
        "This MCP uses Google Ads KeywordPlanIdeaService.GenerateKeywordHistoricalMetrics. " +
        "Keywords alone are enough; customer and login IDs default from the server env."
    };
  }

  async lookup(input = {}) {
    const keywords = arrayOfStrings(input.keywords, "keywords", { required: true, max: 100 });
    const request = {
      customer_id: input.customer_id || googleAdsApi.defaultCustomerId,
      login_customer_id: input.login_customer_id || googleAdsApi.defaultLoginCustomerId,
      keywords,
      language_id: input.language_id || "1000",
      location_ids: arrayOfStrings(input.location_ids, "location_ids", { max: 20 }),
      keyword_plan_network: input.keyword_plan_network || "GOOGLE_SEARCH_AND_PARTNERS",
      include_adult_keywords: optionalBoolean(input.include_adult_keywords) ?? false
    };

    if (!request.location_ids.length) {
      if (input.location_code !== undefined && input.location_code !== null && input.location_code !== "") {
        request.location_ids = [String(input.location_code).trim()];
      } else {
        request.location_ids = ["2356"];
      }
    }

    const raw = await googleAdsApi.generateKeywordHistoricalMetrics(request);
    const rawResults = Array.isArray(raw?.results) ? raw.results : [];
    const normalizedResults = sortResults(rawResults.map((item) => normalizeKeywordItem(item)), input.sort_by);

    return {
      keywords_requested: keywords,
      customer_context: {
        customer_id: request.customer_id,
        login_customer_id: request.login_customer_id
      },
      targeting: {
        language_id: request.language_id,
        location_ids: request.location_ids,
        keyword_plan_network: request.keyword_plan_network,
        include_adult_keywords: request.include_adult_keywords
      },
      results: normalizedResults,
      summary: summarizeResults(normalizedResults),
      meta: {
        provider: "Google Ads API",
        result_count: rawResults.length
      },
      raw
    };
  }
}

export const keywordVolumeApi = new KeywordVolumeApi();

export const KEYWORD_VOLUME_TOOL_DEFS = [
  {
    name: "keyword_volume_lookup",
    description:
      "Get Google Ads historical keyword metrics including average monthly searches, monthly trend, competition, and bid ranges.",
    inputSchema: {
      type: "object",
      properties: {
        keywords: {
          type: "array",
          items: { type: "string" },
          description: "List of keywords to analyze."
        },
        customer_id: {
          type: "string",
          description: "Optional Google Ads customer ID. Defaults from server configuration."
        },
        login_customer_id: {
          type: "string",
          description: "Optional Google Ads login customer ID. Defaults from server configuration."
        },
        language_id: {
          type: "string",
          description: "Google Ads language constant ID. Defaults to 1000 (English)."
        },
        location_ids: {
          type: "array",
          items: { type: "string" },
          description: "Google Ads geo target constant IDs, such as 2356."
        },
        location_code: {
          type: "number",
          description: "Legacy single location ID shortcut. Used only if location_ids is omitted."
        },
        keyword_plan_network: {
          type: "string",
          description: "GOOGLE_SEARCH or GOOGLE_SEARCH_AND_PARTNERS."
        },
        include_adult_keywords: {
          type: "boolean",
          description: "Include adult keywords when supported."
        },
        sort_by: {
          type: "string",
          description:
            "Optional output sort: search_volume_desc, search_volume_asc, average_cpc_desc, average_cpc_asc, competition_index_desc, competition_index_asc."
        }
      },
      required: ["keywords"]
    }
  },
  {
    name: "keyword_volume_get_server_policy",
    description: "Get the keyword-volume MCP defaults and Google Ads provider configuration.",
    inputSchema: {
      type: "object",
      properties: {}
    }
  }
];

export const KEYWORD_VOLUME_TOOL_HANDLERS = {
  keyword_volume_lookup: (args) => keywordVolumeApi.lookup(args),
  keyword_volume_get_server_policy: () => keywordVolumeApi.getServerPolicy()
};
