function requireEnv(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return String(value).trim();
}

function clampLimit(value, fallback = 100, max = 500) {
  return Math.max(1, Math.min(max, Number(value || fallback)));
}

function cleanId(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function cleanAdAccountId(value, fallback) {
  const resolved = cleanId(value || fallback).replace(/^act_/, "");
  if (!resolved) throw new Error("ad_account_id is required");
  return `act_${resolved}`;
}

function cleanPath(value) {
  const path = cleanId(value).replace(/^\/+/, "");
  if (!path) throw new Error("path is required");
  if (path.includes("..") || /^https?:\/\//i.test(path)) {
    throw new Error("path must be relative to the Meta Graph API version root");
  }
  return path;
}

function arrayOfStrings(value, fallback = []) {
  const source = Array.isArray(value) ? value : fallback;
  return source.map((item) => String(item).trim()).filter(Boolean);
}

function csv(value, fallback = []) {
  return arrayOfStrings(value, fallback).join(",");
}

function maybeJson(value) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function compact(input) {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined && value !== null && value !== ""));
}

const DEFAULT_INSIGHT_FIELDS = [
  "account_id",
  "account_name",
  "campaign_id",
  "campaign_name",
  "adset_id",
  "adset_name",
  "ad_id",
  "ad_name",
  "impressions",
  "reach",
  "frequency",
  "clicks",
  "inline_link_clicks",
  "ctr",
  "cpc",
  "cpm",
  "spend",
  "actions",
  "cost_per_action_type",
  "purchase_roas",
  "date_start",
  "date_stop"
];

const CAMPAIGN_FIELDS =
  "id,name,status,effective_status,objective,buying_type,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time,created_time,updated_time,configured_status";
const ADSET_FIELDS =
  "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,budget_remaining,billing_event,optimization_goal,bid_strategy,targeting,start_time,end_time,created_time,updated_time,configured_status";
const AD_FIELDS =
  "id,name,campaign_id,adset_id,status,effective_status,creative,tracking_specs,created_time,updated_time,configured_status";
const CREATIVE_FIELDS =
  "id,name,title,body,object_story_spec,image_url,thumbnail_url,video_id,call_to_action_type,url_tags,asset_feed_spec,effective_object_story_id";
const ACCOUNT_SUMMARY_FIELDS =
  "id,account_id,name,account_status,currency,timezone_name,business,amount_spent,balance,spend_cap,disable_reason";
const CAMPAIGN_SUMMARY_FIELDS = "id,name,status,effective_status,objective,created_time,updated_time";

class MetaAdsApi {
  constructor() {
    this.version = String(process.env.META_GRAPH_API_VERSION || "v25.0").trim();
    this.defaultAdAccountId = cleanId(process.env.META_DEFAULT_AD_ACCOUNT_ID);
    this.writeEnabled = String(process.env.META_ADS_WRITE_ENABLED || "false").trim().toLowerCase() === "true";
  }

  get accessToken() {
    return requireEnv("META_ACCESS_TOKEN");
  }

  get baseUrl() {
    return `https://graph.facebook.com/${this.version}`;
  }

  getServerPolicy() {
    return {
      api_family: "Meta Graph API / Marketing API",
      graph_api_version: this.version,
      default_ad_account_id: this.defaultAdAccountId || null,
      write_enabled: this.writeEnabled,
      auth_env: ["META_ACCESS_TOKEN"],
      recommended_permissions: ["ads_read", "read_insights", "ads_management", "business_management"]
    };
  }

  async request(method, path, options = {}) {
    const targetUrl = new URL(`${this.baseUrl}/${cleanPath(path)}`);
    if (options.params && typeof options.params === "object") {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== null && value !== "") {
          targetUrl.searchParams.set(key, String(value));
        }
      }
    }

    const body =
      options.payload && typeof options.payload === "object"
        ? new URLSearchParams(
            Object.fromEntries(
              Object.entries(options.payload)
                .filter(([, value]) => value !== undefined && value !== null && value !== "")
                .map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)])
            )
          )
        : undefined;

    const response = await fetch(targetUrl, {
      method,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {})
      },
      body
    });

    const text = await response.text();
    const payload = text ? JSON.parse(text) : {};
    if (!response.ok || payload.error) {
      const message = payload.error?.message || text || "Unknown Meta API error";
      const code = payload.error?.code ? ` code=${payload.error.code}` : "";
      throw new Error(`Meta API error (${response.status}${code}): ${message}`);
    }
    return payload;
  }

  get(path, params) {
    return this.request("GET", path, { params });
  }

  post(path, payload) {
    return this.request("POST", path, { payload });
  }

  assertWriteAllowed(input = {}) {
    if (input.validate_only === true || input.validate_only === "true") return;
    if (!this.writeEnabled) {
      throw new Error("Meta Ads writes are disabled. Set META_ADS_WRITE_ENABLED=true to allow live changes.");
    }
  }

  me(input = {}) {
    return this.get("me", {
      fields: input.fields || "id,name"
    });
  }

  listAdAccounts(input = {}) {
    return this.get("me/adaccounts", {
      fields:
        input.fields || ACCOUNT_SUMMARY_FIELDS,
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  getAdAccount(input = {}) {
    const account = cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(account, {
      fields:
        input.fields ||
        "id,account_id,name,account_status,currency,timezone_name,business,amount_spent,balance,spend_cap,disable_reason,created_time"
    });
  }

  listCampaigns(input = {}) {
    const account = cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${account}/campaigns`, {
      fields: input.fields || CAMPAIGN_FIELDS,
      effective_status: maybeJson(input.effective_status),
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  async getAllPages(path, params = {}, options = {}) {
    const dataKey = options.dataKey || "data";
    const pageLimit = clampLimit(options.pageLimit || params.limit, 100, 500);
    const items = [];
    let after = params.after;

    do {
      const payload = await this.get(path, {
        ...params,
        limit: pageLimit,
        after
      });
      items.push(...(Array.isArray(payload?.[dataKey]) ? payload[dataKey] : []));
      after = payload?.paging?.cursors?.after;
    } while (after);

    return items;
  }

  async listAllAdAccounts(input = {}) {
    const accounts = await this.getAllPages(
      "me/adaccounts",
      {
        fields: input.fields || ACCOUNT_SUMMARY_FIELDS,
        limit: input.limit
      },
      {
        pageLimit: input.limit
      }
    );

    return {
      total_accounts: accounts.length,
      data: accounts
    };
  }

  async accountCampaignInventory(input = {}) {
    const includeCampaigns = input.include_campaigns !== false;
    const includeAllCampaigns = input.include_all_campaigns === true;
    const campaignLimitPerAccount = includeAllCampaigns ? Infinity : clampLimit(input.campaign_limit_per_account, 10, 200);
    const accountPageLimit = clampLimit(input.account_page_limit, 100, 500);
    const campaignPageLimit = clampLimit(input.campaign_page_limit, 100, 500);
    const effectiveStatus = Array.isArray(input.effective_status) && input.effective_status.length ? input.effective_status : undefined;

    const accounts = await this.getAllPages(
      "me/adaccounts",
      {
        fields: ACCOUNT_SUMMARY_FIELDS,
        limit: accountPageLimit
      },
      {
        pageLimit: accountPageLimit
      }
    );

    const inventory = await Promise.all(
      accounts.map(async (account) => {
        const accountId = cleanAdAccountId(account.id || account.account_id);
        const campaigns = await this.getAllPages(
          `${accountId}/campaigns`,
          {
            fields: CAMPAIGN_SUMMARY_FIELDS,
            effective_status: maybeJson(effectiveStatus),
            limit: campaignPageLimit
          },
          {
            pageLimit: campaignPageLimit
          }
        );

        const compactCampaigns = campaigns.map((campaign) => ({
          id: campaign.id,
          name: campaign.name,
          status: campaign.status,
          effective_status: campaign.effective_status,
          objective: campaign.objective,
          created_time: campaign.created_time,
          updated_time: campaign.updated_time
        }));

        return {
          id: account.id,
          account_id: account.account_id,
          name: account.name,
          account_status: account.account_status,
          currency: account.currency,
          timezone_name: account.timezone_name,
          business: account.business || undefined,
          amount_spent: account.amount_spent,
          balance: account.balance,
          spend_cap: account.spend_cap,
          disable_reason: account.disable_reason,
          campaign_count: compactCampaigns.length,
          active_campaign_count: compactCampaigns.filter((campaign) => campaign.effective_status === "ACTIVE").length,
          campaigns:
            includeCampaigns
              ? includeAllCampaigns
                ? compactCampaigns
                : compactCampaigns.slice(0, campaignLimitPerAccount)
              : undefined,
          campaigns_truncated:
            includeCampaigns && !includeAllCampaigns ? Math.max(0, compactCampaigns.length - campaignLimitPerAccount) : undefined
        };
      })
    );

    return {
      total_accounts: inventory.length,
      total_campaigns: inventory.reduce((sum, account) => sum + account.campaign_count, 0),
      include_campaigns: includeCampaigns,
      include_all_campaigns: includeAllCampaigns,
      campaign_limit_per_account: includeCampaigns && !includeAllCampaigns ? campaignLimitPerAccount : null,
      accounts: inventory
    };
  }

  listAdsets(input = {}) {
    const parent = cleanId(input.campaign_id) || cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${parent}/adsets`, {
      fields: input.fields || ADSET_FIELDS,
      effective_status: maybeJson(input.effective_status),
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  listAds(input = {}) {
    const parent = cleanId(input.adset_id) || cleanId(input.campaign_id) || cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${parent}/ads`, {
      fields: input.fields || AD_FIELDS,
      effective_status: maybeJson(input.effective_status),
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  listCreatives(input = {}) {
    const account = cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${account}/adcreatives`, {
      fields: input.fields || CREATIVE_FIELDS,
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  getObject(input = {}) {
    const id = cleanId(input.id || input.object_id);
    if (!id) throw new Error("id or object_id is required");
    return this.get(id, {
      fields: input.fields || "id,name,status,effective_status,created_time,updated_time"
    });
  }

  insightsPath(input = {}) {
    if (input.object_id) return `${cleanId(input.object_id)}/insights`;
    if (input.ad_id) return `${cleanId(input.ad_id)}/insights`;
    if (input.adset_id) return `${cleanId(input.adset_id)}/insights`;
    if (input.campaign_id) return `${cleanId(input.campaign_id)}/insights`;
    return `${cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId)}/insights`;
  }

  insights(input = {}) {
    return this.get(this.insightsPath(input), {
      fields: input.fields ? csv(input.fields) : DEFAULT_INSIGHT_FIELDS.join(","),
      level: input.level,
      date_preset: input.date_preset || (input.time_range ? undefined : "last_30d"),
      time_range: maybeJson(input.time_range),
      time_increment: input.time_increment,
      breakdowns: input.breakdowns ? csv(input.breakdowns) : undefined,
      action_breakdowns: input.action_breakdowns ? csv(input.action_breakdowns) : undefined,
      filtering: maybeJson(input.filtering),
      sort: input.sort,
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  asyncInsights(input = {}) {
    const payload = compact({
      fields: input.fields ? csv(input.fields) : DEFAULT_INSIGHT_FIELDS.join(","),
      level: input.level || "campaign",
      date_preset: input.date_preset || (input.time_range ? undefined : "last_30d"),
      time_range: maybeJson(input.time_range),
      time_increment: input.time_increment,
      breakdowns: input.breakdowns ? csv(input.breakdowns) : undefined,
      action_breakdowns: input.action_breakdowns ? csv(input.action_breakdowns) : undefined,
      filtering: maybeJson(input.filtering)
    });
    return this.post(`${cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId)}/insights`, payload);
  }

  getAsyncReport(input = {}) {
    const id = cleanId(input.report_run_id || input.id);
    if (!id) throw new Error("report_run_id or id is required");
    return this.get(id, {
      fields: input.fields || "id,account_id,async_status,async_percent_completion,date_start,date_stop,time_ref"
    });
  }

  getAsyncReportInsights(input = {}) {
    const id = cleanId(input.report_run_id || input.id);
    if (!id) throw new Error("report_run_id or id is required");
    return this.get(`${id}/insights`, {
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  listPixels(input = {}) {
    const account = cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${account}/adspixels`, {
      fields: input.fields || "id,name,code,last_fired_time,creation_time,is_unavailable",
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  listCustomAudiences(input = {}) {
    const account = cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${account}/customaudiences`, {
      fields: input.fields || "id,name,description,subtype,approximate_count,data_source,delivery_status,operation_status,time_created,time_updated",
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  listLeadForms(input = {}) {
    const pageId = cleanId(input.page_id);
    if (!pageId) throw new Error("page_id is required");
    return this.get(`${pageId}/leadgen_forms`, {
      fields: input.fields || "id,name,status,created_time,leads_count,locale,questions",
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  listFormLeads(input = {}) {
    const formId = cleanId(input.form_id);
    if (!formId) throw new Error("form_id is required");
    return this.get(`${formId}/leads`, {
      fields: input.fields || "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform",
      limit: clampLimit(input.limit, 100, 500),
      after: input.after
    });
  }

  targetingSearch(input = {}) {
    return this.get("search", {
      type: input.type || "adinterest",
      q: input.q,
      class: input.class,
      limit: clampLimit(input.limit, 50, 200)
    });
  }

  deliveryEstimate(input = {}) {
    const account = cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${account}/delivery_estimate`, {
      targeting_spec: maybeJson(input.targeting_spec),
      optimization_goal: input.optimization_goal,
      promoted_object: maybeJson(input.promoted_object)
    });
  }

  reachEstimate(input = {}) {
    const account = cleanAdAccountId(input.ad_account_id, this.defaultAdAccountId);
    return this.get(`${account}/reachestimate`, {
      targeting_spec: maybeJson(input.targeting_spec),
      optimization_goal: input.optimization_goal
    });
  }

  updateStatus(input = {}) {
    this.assertWriteAllowed(input);
    const id = cleanId(input.id || input.object_id);
    if (!id) throw new Error("id or object_id is required");
    const status = cleanId(input.status).toUpperCase();
    if (!["ACTIVE", "PAUSED", "ARCHIVED", "DELETED"].includes(status)) {
      throw new Error("status must be ACTIVE, PAUSED, ARCHIVED, or DELETED");
    }
    if (input.validate_only) return { validate_only: true, id, status };
    return this.post(id, { status });
  }

  apiRequest(input = {}) {
    const method = cleanId(input.method || "GET").toUpperCase();
    if (!["GET", "POST"].includes(method)) throw new Error("method must be GET or POST");
    const path = cleanPath(input.path);
    if (method === "GET") return this.get(path, input.params);
    this.assertWriteAllowed(input);
    if (input.validate_only) return { validate_only: true, method, path, payload: input.payload || {} };
    return this.post(path, input.payload || {});
  }
}

export const metaAdsApi = new MetaAdsApi();

const accountArg = { ad_account_id: { type: "string", description: "Meta ad account ID, with or without act_ prefix." } };
const pagingArgs = { limit: { type: "number" }, after: { type: "string" } };
const insightsArgs = {
  ...accountArg,
  object_id: { type: "string" },
  campaign_id: { type: "string" },
  adset_id: { type: "string" },
  ad_id: { type: "string" },
  fields: { type: "array", items: { type: "string" } },
  level: { type: "string", description: "account, campaign, adset, or ad." },
  date_preset: { type: "string" },
  time_range: { type: "object" },
  time_increment: { type: "string" },
  breakdowns: { type: "array", items: { type: "string" } },
  action_breakdowns: { type: "array", items: { type: "string" } },
  filtering: { type: "array" },
  sort: { type: "string" },
  ...pagingArgs
};

export const META_ADS_TOOL_DEFS = [
  {
    name: "meta_ads_get_server_policy",
    description: "Get Meta Ads MCP policy, Graph API version, defaults, and write policy.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "meta_ads_me",
    description: "Get the Meta identity for the current token.",
    inputSchema: { type: "object", properties: { fields: { type: "string" } } }
  },
  {
    name: "meta_ads_list_ad_accounts",
    description: "List ad accounts available to the token.",
    inputSchema: { type: "object", properties: { fields: { type: "string" }, ...pagingArgs } }
  },
  {
    name: "meta_ads_list_all_ad_accounts",
    description: "Fetch all ad accounts available to the token across every page in one compact response.",
    inputSchema: { type: "object", properties: { fields: { type: "string" }, limit: { type: "number" } } }
  },
  {
    name: "meta_ads_get_ad_account",
    description: "Get details for one ad account.",
    inputSchema: { type: "object", properties: { ...accountArg, fields: { type: "string" } } }
  },
  {
    name: "meta_ads_list_campaigns",
    description: "List campaigns in an ad account.",
    inputSchema: {
      type: "object",
      properties: { ...accountArg, fields: { type: "string" }, effective_status: { type: "array", items: { type: "string" } }, ...pagingArgs }
    }
  },
  {
    name: "meta_ads_account_campaign_inventory",
    description:
      "Fetch all accessible ad accounts and their campaign inventory in one server-side call. Defaults to a compact response to reduce token usage.",
    inputSchema: {
      type: "object",
      properties: {
        include_campaigns: { type: "boolean", description: "Include campaign rows for each account. Defaults to true." },
        include_all_campaigns: {
          type: "boolean",
          description: "When true, return every campaign for every account. Defaults to false to keep the response compact."
        },
        campaign_limit_per_account: {
          type: "number",
          description: "When include_all_campaigns is false, cap the number of campaign rows returned per account. Defaults to 10."
        },
        effective_status: { type: "array", items: { type: "string" }, description: "Optional campaign effective statuses to filter on." },
        account_page_limit: { type: "number", description: "Internal page size for account fetches." },
        campaign_page_limit: { type: "number", description: "Internal page size for campaign fetches." }
      }
    }
  },
  {
    name: "meta_ads_list_adsets",
    description: "List ad sets in an account or campaign.",
    inputSchema: {
      type: "object",
      properties: { ...accountArg, campaign_id: { type: "string" }, fields: { type: "string" }, effective_status: { type: "array", items: { type: "string" } }, ...pagingArgs }
    }
  },
  {
    name: "meta_ads_list_ads",
    description: "List ads in an account, campaign, or ad set.",
    inputSchema: {
      type: "object",
      properties: {
        ...accountArg,
        campaign_id: { type: "string" },
        adset_id: { type: "string" },
        fields: { type: "string" },
        effective_status: { type: "array", items: { type: "string" } },
        ...pagingArgs
      }
    }
  },
  {
    name: "meta_ads_list_creatives",
    description: "List ad creatives in an ad account.",
    inputSchema: { type: "object", properties: { ...accountArg, fields: { type: "string" }, ...pagingArgs } }
  },
  {
    name: "meta_ads_get_object",
    description: "Get a campaign, ad set, ad, creative, pixel, or other Graph object by ID.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, object_id: { type: "string" }, fields: { type: "string" } } }
  },
  {
    name: "meta_ads_insights",
    description: "Get Meta Ads insights at account, campaign, adset, or ad level.",
    inputSchema: { type: "object", properties: insightsArgs }
  },
  {
    name: "meta_ads_async_insights_start",
    description: "Start an async insights report for larger date ranges or datasets.",
    inputSchema: { type: "object", properties: insightsArgs }
  },
  {
    name: "meta_ads_async_report_status",
    description: "Get async insights report status.",
    inputSchema: { type: "object", properties: { report_run_id: { type: "string" }, id: { type: "string" }, fields: { type: "string" } } }
  },
  {
    name: "meta_ads_async_report_results",
    description: "Get rows from a completed async insights report.",
    inputSchema: { type: "object", properties: { report_run_id: { type: "string" }, id: { type: "string" }, ...pagingArgs } }
  },
  {
    name: "meta_ads_list_pixels",
    description: "List Meta pixels connected to an ad account.",
    inputSchema: { type: "object", properties: { ...accountArg, fields: { type: "string" }, ...pagingArgs } }
  },
  {
    name: "meta_ads_list_custom_audiences",
    description: "List custom audiences for an ad account.",
    inputSchema: { type: "object", properties: { ...accountArg, fields: { type: "string" }, ...pagingArgs } }
  },
  {
    name: "meta_ads_list_lead_forms",
    description: "List lead generation forms for a Facebook page.",
    inputSchema: { type: "object", properties: { page_id: { type: "string" }, fields: { type: "string" }, ...pagingArgs }, required: ["page_id"] }
  },
  {
    name: "meta_ads_list_form_leads",
    description: "List leads submitted to a lead generation form.",
    inputSchema: { type: "object", properties: { form_id: { type: "string" }, fields: { type: "string" }, ...pagingArgs }, required: ["form_id"] }
  },
  {
    name: "meta_ads_targeting_search",
    description: "Search Meta targeting interests, behaviors, geo locations, or other targeting entities.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string" },
        q: { type: "string" },
        class: { type: "string" },
        limit: { type: "number" }
      }
    }
  },
  {
    name: "meta_ads_delivery_estimate",
    description: "Estimate delivery for a targeting spec.",
    inputSchema: {
      type: "object",
      properties: { ...accountArg, targeting_spec: { type: "object" }, optimization_goal: { type: "string" }, promoted_object: { type: "object" } }
    }
  },
  {
    name: "meta_ads_reach_estimate",
    description: "Estimate audience reach for a targeting spec.",
    inputSchema: {
      type: "object",
      properties: { ...accountArg, targeting_spec: { type: "object" }, optimization_goal: { type: "string" } }
    }
  },
  {
    name: "meta_ads_update_status",
    description: "Pause, activate, archive, or delete a campaign/ad set/ad. Writes require META_ADS_WRITE_ENABLED=true unless validate_only=true.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        object_id: { type: "string" },
        status: { type: "string" },
        validate_only: { type: "boolean" }
      },
      required: ["status"]
    }
  },
  {
    name: "meta_ads_api_request",
    description: "Advanced Graph API request. GET is allowed; POST requires write enablement unless validate_only=true.",
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string" },
        path: { type: "string" },
        params: { type: "object" },
        payload: { type: "object" },
        validate_only: { type: "boolean" }
      },
      required: ["path"]
    }
  }
];

export const META_ADS_TOOL_HANDLERS = {
  meta_ads_get_server_policy: () => metaAdsApi.getServerPolicy(),
  meta_ads_me: (args) => metaAdsApi.me(args),
  meta_ads_list_ad_accounts: (args) => metaAdsApi.listAdAccounts(args),
  meta_ads_list_all_ad_accounts: (args) => metaAdsApi.listAllAdAccounts(args),
  meta_ads_get_ad_account: (args) => metaAdsApi.getAdAccount(args),
  meta_ads_list_campaigns: (args) => metaAdsApi.listCampaigns(args),
  meta_ads_account_campaign_inventory: (args) => metaAdsApi.accountCampaignInventory(args),
  meta_ads_list_adsets: (args) => metaAdsApi.listAdsets(args),
  meta_ads_list_ads: (args) => metaAdsApi.listAds(args),
  meta_ads_list_creatives: (args) => metaAdsApi.listCreatives(args),
  meta_ads_get_object: (args) => metaAdsApi.getObject(args),
  meta_ads_insights: (args) => metaAdsApi.insights(args),
  meta_ads_async_insights_start: (args) => metaAdsApi.asyncInsights(args),
  meta_ads_async_report_status: (args) => metaAdsApi.getAsyncReport(args),
  meta_ads_async_report_results: (args) => metaAdsApi.getAsyncReportInsights(args),
  meta_ads_list_pixels: (args) => metaAdsApi.listPixels(args),
  meta_ads_list_custom_audiences: (args) => metaAdsApi.listCustomAudiences(args),
  meta_ads_list_lead_forms: (args) => metaAdsApi.listLeadForms(args),
  meta_ads_list_form_leads: (args) => metaAdsApi.listFormLeads(args),
  meta_ads_targeting_search: (args) => metaAdsApi.targetingSearch(args),
  meta_ads_delivery_estimate: (args) => metaAdsApi.deliveryEstimate(args),
  meta_ads_reach_estimate: (args) => metaAdsApi.reachEstimate(args),
  meta_ads_update_status: (args) => metaAdsApi.updateStatus(args),
  meta_ads_api_request: (args) => metaAdsApi.apiRequest(args)
};
