function requireEnv(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return String(value).trim();
}

function cleanId(value) {
  if (value === undefined || value === null) return null;
  const cleaned = String(value).replace(/^properties\//, "").replace(/^accounts\//, "").trim();
  return cleaned || null;
}

function propertyName(value, fallback) {
  const resolved = String(value || fallback || "").trim();
  if (!resolved) throw new Error("property_id is required");
  return resolved.startsWith("properties/") ? resolved : `properties/${resolved}`;
}

function accountName(value) {
  const resolved = String(value || "").trim();
  if (!resolved) throw new Error("account_id is required");
  return resolved.startsWith("accounts/") ? resolved : `accounts/${resolved}`;
}

function clampLimit(value, fallback = 100, max = 100000) {
  return Math.max(1, Math.min(max, Number(value || fallback)));
}

function validateDate(value, fieldName) {
  const cleaned = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    throw new Error(`${fieldName} must be YYYY-MM-DD`);
  }
  return cleaned;
}

function dateRange(input = {}, fallbackStart = "30daysAgo", fallbackEnd = "yesterday") {
  const startDate = input.start_date ? validateDate(input.start_date, "start_date") : String(input.start || fallbackStart);
  const endDate = input.end_date ? validateDate(input.end_date, "end_date") : String(input.end || fallbackEnd);
  return [{ startDate, endDate }];
}

function arrayOfStrings(value, fallback = []) {
  const source = Array.isArray(value) ? value : fallback;
  return source.map((item) => String(item).trim()).filter(Boolean);
}

function dimensions(names) {
  return arrayOfStrings(names).map((name) => ({ name }));
}

function metrics(names) {
  return arrayOfStrings(names).map((name) => ({ name }));
}

function orderBys(metricName, desc = true) {
  if (!metricName) return [];
  return [{ metric: { metricName }, desc }];
}

function stringFilter(dimensionName, value, matchType = "EXACT") {
  if (!value) return undefined;
  return {
    filter: {
      fieldName: dimensionName,
      stringFilter: {
        matchType,
        value: String(value),
        caseSensitive: false
      }
    }
  };
}

function inListFilter(dimensionName, values) {
  const list = arrayOfStrings(values);
  if (!list.length) return undefined;
  return {
    filter: {
      fieldName: dimensionName,
      inListFilter: {
        values: list,
        caseSensitive: false
      }
    }
  };
}

function andFilter(expressions) {
  const filtered = expressions.filter(Boolean);
  if (!filtered.length) return undefined;
  if (filtered.length === 1) return filtered[0];
  return { andGroup: { expressions: filtered } };
}

function buildReportPayload({
  input = {},
  defaultDimensions = [],
  defaultMetrics = [],
  defaultOrderMetric,
  dimensionFilter,
  metricFilter
}) {
  return {
    dateRanges: dateRange(input),
    dimensions: dimensions(input.dimensions || defaultDimensions),
    metrics: metrics(input.metrics || defaultMetrics),
    limit: String(clampLimit(input.limit, 100, 250000)),
    offset: String(Math.max(0, Number(input.offset || 0))),
    keepEmptyRows: Boolean(input.keep_empty_rows),
    ...(input.currency_code ? { currencyCode: String(input.currency_code).trim().toUpperCase() } : {}),
    ...(dimensionFilter ? { dimensionFilter } : {}),
    ...(metricFilter ? { metricFilter } : {}),
    ...(defaultOrderMetric ? { orderBys: orderBys(input.order_by_metric || defaultOrderMetric, input.desc !== false) } : {})
  };
}

class GoogleAnalyticsApi {
  constructor() {
    this.defaultPropertyId = cleanId(process.env.GOOGLE_ANALYTICS_DEFAULT_PROPERTY_ID);
  }

  get oauthClientId() {
    return requireEnv("GOOGLE_OAUTH_CLIENT_ID");
  }

  get oauthClientSecret() {
    return requireEnv("GOOGLE_OAUTH_CLIENT_SECRET");
  }

  get oauthRefreshToken() {
    return requireEnv("GOOGLE_OAUTH_REFRESH_TOKEN");
  }

  get adminBaseUrl() {
    return "https://analyticsadmin.googleapis.com/v1beta";
  }

  get dataBaseUrl() {
    return "https://analyticsdata.googleapis.com/v1beta";
  }

  getServerPolicy() {
    return {
      api_family: "Google Analytics 4 Admin API + Data API",
      default_property_id: this.defaultPropertyId,
      write_enabled: false,
      oauth_env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN"],
      recommended_scope: "https://www.googleapis.com/auth/analytics.readonly"
    };
  }

  async getAccessToken() {
    const body = new URLSearchParams({
      client_id: this.oauthClientId,
      client_secret: this.oauthClientSecret,
      refresh_token: this.oauthRefreshToken,
      grant_type: "refresh_token"
    });
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    if (!response.ok) throw new Error(`OAuth token refresh failed (${response.status}): ${await response.text()}`);
    const payload = await response.json();
    if (!payload.access_token) throw new Error("OAuth token refresh did not return an access token");
    return payload.access_token;
  }

  async request(method, url, options = {}) {
    const targetUrl = new URL(url);
    if (options.params && typeof options.params === "object") {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== null && value !== "") targetUrl.searchParams.set(key, String(value));
      }
    }
    const response = await fetch(targetUrl, {
      method,
      headers: {
        Authorization: `Bearer ${await this.getAccessToken()}`,
        "Content-Type": "application/json"
      },
      body: options.payload ? JSON.stringify(options.payload) : undefined
    });
    if (!response.ok) throw new Error(`Google Analytics API error (${response.status}): ${await response.text()}`);
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }

  async adminGet(path, params) {
    return this.request("GET", `${this.adminBaseUrl}/${path.replace(/^\/+/, "")}`, { params });
  }

  async dataPost(propertyId, method, payload) {
    return this.request("POST", `${this.dataBaseUrl}/${propertyName(propertyId, this.defaultPropertyId)}:${method}`, {
      payload
    });
  }

  async listAccounts(input = {}) {
    return this.adminGet("accounts", { pageSize: clampLimit(input.page_size, 200, 200), pageToken: input.page_token });
  }

  async listProperties(input = {}) {
    const filter = input.account_id ? `parent:${accountName(input.account_id)}` : input.filter;
    return this.adminGet("properties", {
      filter,
      pageSize: clampLimit(input.page_size, 200, 200),
      pageToken: input.page_token,
      showDeleted: Boolean(input.show_deleted)
    });
  }

  async listConnectedProperties(input = {}) {
    const maxAccounts = clampLimit(input.max_accounts, 200, 200);
    const maxPropertiesPerAccount = clampLimit(input.max_properties_per_account, 200, 200);
    const accounts = [];
    const properties = [];
    let accountPageToken = input.account_page_token;

    do {
      const accountPage = await this.listAccounts({
        page_size: Math.min(200, maxAccounts - accounts.length),
        page_token: accountPageToken
      });
      const pageAccounts = Array.isArray(accountPage.accounts) ? accountPage.accounts : [];
      accounts.push(...pageAccounts);
      accountPageToken = accountPage.nextPageToken;
    } while (accountPageToken && accounts.length < maxAccounts);

    for (const account of accounts.slice(0, maxAccounts)) {
      let propertyPageToken = undefined;
      let propertyCount = 0;
      do {
        const propertyPage = await this.listProperties({
          account_id: account.name,
          page_size: Math.min(200, maxPropertiesPerAccount - propertyCount),
          page_token: propertyPageToken,
          show_deleted: Boolean(input.show_deleted)
        });
        const pageProperties = Array.isArray(propertyPage.properties) ? propertyPage.properties : [];
        propertyCount += pageProperties.length;
        for (const property of pageProperties) {
          properties.push({
            property_id: cleanId(property.name),
            property_name: property.name,
            display_name: property.displayName || "",
            account_id: cleanId(account.name),
            account_name: account.name,
            account_display_name: account.displayName || "",
            time_zone: property.timeZone || "",
            currency_code: property.currencyCode || "",
            industry_category: property.industryCategory || "",
            create_time: property.createTime || "",
            update_time: property.updateTime || ""
          });
        }
        propertyPageToken = propertyPage.nextPageToken;
      } while (propertyPageToken && propertyCount < maxPropertiesPerAccount);
    }

    return {
      account_count: accounts.length,
      property_count: properties.length,
      properties
    };
  }

  async getProperty(input = {}) {
    return this.adminGet(propertyName(input.property_id, this.defaultPropertyId));
  }

  async listDataStreams(input = {}) {
    return this.adminGet(`${propertyName(input.property_id, this.defaultPropertyId)}/dataStreams`, {
      pageSize: clampLimit(input.page_size, 200, 200),
      pageToken: input.page_token
    });
  }

  async listConversionEvents(input = {}) {
    return this.adminGet(`${propertyName(input.property_id, this.defaultPropertyId)}/conversionEvents`, {
      pageSize: clampLimit(input.page_size, 200, 200),
      pageToken: input.page_token
    });
  }

  async listCustomDimensions(input = {}) {
    return this.adminGet(`${propertyName(input.property_id, this.defaultPropertyId)}/customDimensions`, {
      pageSize: clampLimit(input.page_size, 200, 200),
      pageToken: input.page_token
    });
  }

  async listCustomMetrics(input = {}) {
    return this.adminGet(`${propertyName(input.property_id, this.defaultPropertyId)}/customMetrics`, {
      pageSize: clampLimit(input.page_size, 200, 200),
      pageToken: input.page_token
    });
  }

  async getMetadata(input = {}) {
    return this.request("GET", `${this.dataBaseUrl}/${propertyName(input.property_id, this.defaultPropertyId)}/metadata`);
  }

  async runReport(input = {}) {
    const payload = buildReportPayload({
      input,
      defaultDimensions: ["sessionDefaultChannelGroup"],
      defaultMetrics: ["sessions", "totalUsers", "conversions", "totalRevenue"],
      defaultOrderMetric: "sessions"
    });
    if (input.dimension_filter) payload.dimensionFilter = input.dimension_filter;
    if (input.metric_filter) payload.metricFilter = input.metric_filter;
    return this.dataPost(input.property_id, "runReport", payload);
  }

  async runRealtimeReport(input = {}) {
    const payload = {
      dimensions: dimensions(input.dimensions || ["unifiedScreenName"]),
      metrics: metrics(input.metrics || ["activeUsers"]),
      limit: String(clampLimit(input.limit, 100, 10000)),
      ...(input.dimension_filter ? { dimensionFilter: input.dimension_filter } : {}),
      ...(input.metric_filter ? { metricFilter: input.metric_filter } : {})
    };
    return this.dataPost(input.property_id, "runRealtimeReport", payload);
  }

  async audienceOverview(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["date"],
        defaultMetrics: ["totalUsers", "newUsers", "activeUsers", "sessions", "engagedSessions", "engagementRate"],
        defaultOrderMetric: "totalUsers"
      })
    );
  }

  async acquisitionOverview(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["sessionDefaultChannelGroup"],
        defaultMetrics: ["sessions", "totalUsers", "newUsers", "engagedSessions", "conversions", "totalRevenue"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async trafficSources(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["sessionSource", "sessionMedium"],
        defaultMetrics: ["sessions", "totalUsers", "engagedSessions", "conversions", "totalRevenue"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async campaignPerformance(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["sessionCampaignName", "sessionSource", "sessionMedium"],
        defaultMetrics: ["sessions", "totalUsers", "conversions", "totalRevenue", "engagementRate"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async googleAdsCampaignPerformance(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["sessionGoogleAdsCampaignName", "sessionGoogleAdsAdGroupName"],
        defaultMetrics: ["sessions", "totalUsers", "conversions", "totalRevenue", "engagementRate"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async topPages(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["pagePath", "pageTitle"],
        defaultMetrics: ["screenPageViews", "activeUsers", "sessions", "engagementRate", "conversions"],
        defaultOrderMetric: "screenPageViews"
      })
    );
  }

  async landingPages(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["landingPagePlusQueryString"],
        defaultMetrics: ["sessions", "totalUsers", "newUsers", "engagedSessions", "conversions", "totalRevenue"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async conversions(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["eventName"],
        defaultMetrics: ["conversions", "eventCount", "totalRevenue"],
        defaultOrderMetric: "conversions"
      })
    );
  }

  async events(input = {}) {
    const filter = input.event_names ? inListFilter("eventName", input.event_names) : undefined;
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["eventName"],
        defaultMetrics: ["eventCount", "totalUsers", "conversions", "totalRevenue"],
        defaultOrderMetric: "eventCount",
        dimensionFilter: filter
      })
    );
  }

  async ecommercePurchases(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["itemName", "itemCategory"],
        defaultMetrics: ["itemsViewed", "itemsAddedToCart", "itemsPurchased", "itemRevenue", "purchaseRevenue"],
        defaultOrderMetric: "itemRevenue"
      })
    );
  }

  async deviceBreakdown(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["deviceCategory", "operatingSystem", "browser"],
        defaultMetrics: ["sessions", "totalUsers", "engagementRate", "conversions", "totalRevenue"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async geoReport(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["country", "region", "city"],
        defaultMetrics: ["sessions", "totalUsers", "newUsers", "engagementRate", "conversions", "totalRevenue"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async demographicsReport(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["userAgeBracket", "userGender"],
        defaultMetrics: ["totalUsers", "sessions", "engagementRate", "conversions", "totalRevenue"],
        defaultOrderMetric: "totalUsers"
      })
    );
  }

  async techReport(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["platform", "operatingSystem", "browser", "deviceCategory"],
        defaultMetrics: ["sessions", "totalUsers", "engagementRate", "conversions"],
        defaultOrderMetric: "sessions"
      })
    );
  }

  async searchTerms(input = {}) {
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["searchTerm"],
        defaultMetrics: ["eventCount", "totalUsers", "conversions"],
        defaultOrderMetric: "eventCount"
      })
    );
  }

  async fileDownloads(input = {}) {
    return this.events({ ...input, event_names: input.event_names || ["file_download"] });
  }

  async outboundClicks(input = {}) {
    const filter = andFilter([stringFilter("eventName", "click"), stringFilter("linkOutbound", "true")]);
    return this.dataPost(
      input.property_id,
      "runReport",
      buildReportPayload({
        input,
        defaultDimensions: ["linkUrl", "linkDomain"],
        defaultMetrics: ["eventCount", "totalUsers"],
        defaultOrderMetric: "eventCount",
        dimensionFilter: filter
      })
    );
  }

  async checkCompatibility(input = {}) {
    const payload = {
      dimensions: dimensions(input.dimensions || []),
      metrics: metrics(input.metrics || []),
      compatibilityFilter: input.compatibility_filter || "COMPATIBLE"
    };
    return this.dataPost(input.property_id, "checkCompatibility", payload);
  }

  async apiRequest(input = {}) {
    const base = input.api === "admin" ? this.adminBaseUrl : this.dataBaseUrl;
    const path = String(input.path || "").trim().replace(/^\/+/, "");
    if (!path || path.includes("..") || /^https?:\/\//i.test(path)) throw new Error("path must be a relative API path");
    return this.request(String(input.method || "GET").toUpperCase(), `${base}/${path}`, {
      params: input.params,
      payload: input.payload
    });
  }
}

export const googleAnalyticsApi = new GoogleAnalyticsApi();

const propertyArgs = {
  property_id: { type: "string", description: "GA4 property ID, with or without properties/ prefix." },
  start_date: { type: "string", description: "YYYY-MM-DD. Defaults to 30daysAgo when omitted." },
  end_date: { type: "string", description: "YYYY-MM-DD. Defaults to yesterday when omitted." },
  limit: { type: "number" }
};

function reportTool(name, description, extraProperties = {}) {
  return {
    name,
    description,
    inputSchema: {
      type: "object",
      properties: {
        ...propertyArgs,
        ...extraProperties
      }
    }
  };
}

export const ANALYTICS_TOOL_DEFS = [
  {
    name: "google_analytics_get_server_policy",
    description: "Get Google Analytics policy and expected environment variables.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "google_analytics_list_accounts",
    description: "List GA accounts available to the OAuth user.",
    inputSchema: { type: "object", properties: { page_size: { type: "number" }, page_token: { type: "string" } } }
  },
  {
    name: "google_analytics_list_connected_properties",
    description: "List connected GA4 property IDs with property names and parent account names for easy user selection.",
    inputSchema: {
      type: "object",
      properties: {
        max_accounts: { type: "number" },
        max_properties_per_account: { type: "number" },
        show_deleted: { type: "boolean" }
      }
    }
  },
  {
    name: "google_analytics_list_properties",
    description: "List GA4 properties, optionally under one account.",
    inputSchema: {
      type: "object",
      properties: {
        account_id: { type: "string" },
        filter: { type: "string" },
        show_deleted: { type: "boolean" },
        page_size: { type: "number" },
        page_token: { type: "string" }
      }
    }
  },
  {
    name: "google_analytics_get_property",
    description: "Get GA4 property details.",
    inputSchema: { type: "object", properties: { property_id: { type: "string" } } }
  },
  {
    name: "google_analytics_list_data_streams",
    description: "List web/app data streams for a GA4 property.",
    inputSchema: { type: "object", properties: { property_id: { type: "string" }, page_size: { type: "number" }, page_token: { type: "string" } } }
  },
  {
    name: "google_analytics_list_conversion_events",
    description: "List configured GA4 conversion events.",
    inputSchema: { type: "object", properties: { property_id: { type: "string" }, page_size: { type: "number" }, page_token: { type: "string" } } }
  },
  {
    name: "google_analytics_list_custom_dimensions",
    description: "List custom dimensions for a GA4 property.",
    inputSchema: { type: "object", properties: { property_id: { type: "string" }, page_size: { type: "number" }, page_token: { type: "string" } } }
  },
  {
    name: "google_analytics_list_custom_metrics",
    description: "List custom metrics for a GA4 property.",
    inputSchema: { type: "object", properties: { property_id: { type: "string" }, page_size: { type: "number" }, page_token: { type: "string" } } }
  },
  {
    name: "google_analytics_get_metadata",
    description: "Get available GA4 dimensions and metrics metadata for a property.",
    inputSchema: { type: "object", properties: { property_id: { type: "string" } } }
  },
  reportTool("google_analytics_run_report", "Run a flexible GA4 report with custom dimensions and metrics.", {
    dimensions: { type: "array", items: { type: "string" } },
    metrics: { type: "array", items: { type: "string" } },
    offset: { type: "number" },
    order_by_metric: { type: "string" },
    desc: { type: "boolean" },
    keep_empty_rows: { type: "boolean" },
    currency_code: { type: "string" },
    dimension_filter: { type: "object" },
    metric_filter: { type: "object" }
  }),
  {
    name: "google_analytics_realtime_report",
    description: "Run a GA4 realtime report for active users and realtime dimensions.",
    inputSchema: {
      type: "object",
      properties: {
        property_id: { type: "string" },
        dimensions: { type: "array", items: { type: "string" } },
        metrics: { type: "array", items: { type: "string" } },
        limit: { type: "number" },
        dimension_filter: { type: "object" },
        metric_filter: { type: "object" }
      }
    }
  },
  reportTool("google_analytics_audience_overview", "Audience trend: users, new users, active users, sessions, engaged sessions, engagement rate."),
  reportTool("google_analytics_acquisition_overview", "Acquisition by default channel group with users, sessions, conversions, and revenue."),
  reportTool("google_analytics_traffic_sources", "Traffic performance by session source and medium."),
  reportTool("google_analytics_campaign_performance", "Campaign performance by session campaign/source/medium."),
  reportTool("google_analytics_google_ads_campaign_performance", "GA4 performance for linked Google Ads campaigns and ad groups."),
  reportTool("google_analytics_top_pages", "Top pages by views, users, sessions, engagement, and conversions."),
  reportTool("google_analytics_landing_pages", "Landing page performance with sessions, new users, conversions, and revenue."),
  reportTool("google_analytics_conversions", "Conversion events and revenue report."),
  reportTool("google_analytics_events", "Events report, optionally filtered to selected event names.", {
    event_names: { type: "array", items: { type: "string" } }
  }),
  reportTool("google_analytics_ecommerce_purchases", "Ecommerce item performance and purchase revenue."),
  reportTool("google_analytics_device_breakdown", "Device, OS, and browser performance breakdown."),
  reportTool("google_analytics_geo_report", "Country, region, and city performance report."),
  reportTool("google_analytics_demographics_report", "Age and gender performance report where available."),
  reportTool("google_analytics_tech_report", "Platform, operating system, browser, and device category report."),
  reportTool("google_analytics_search_terms", "Internal site search terms report if GA4 searchTerm is collected."),
  reportTool("google_analytics_file_downloads", "File download event report."),
  reportTool("google_analytics_outbound_clicks", "Outbound link click report."),
  {
    name: "google_analytics_check_compatibility",
    description: "Check whether requested dimensions and metrics are compatible.",
    inputSchema: {
      type: "object",
      properties: {
        property_id: { type: "string" },
        dimensions: { type: "array", items: { type: "string" } },
        metrics: { type: "array", items: { type: "string" } },
        compatibility_filter: { type: "string" }
      }
    }
  },
  {
    name: "google_analytics_api_request",
    description: "Advanced read-only Google Analytics Admin/Data API request.",
    inputSchema: {
      type: "object",
      properties: {
        api: { type: "string", description: "admin or data. Defaults to data." },
        method: { type: "string" },
        path: { type: "string" },
        params: { type: "object" },
        payload: { type: "object" }
      },
      required: ["path"]
    }
  }
];

export const ANALYTICS_TOOL_HANDLERS = {
  google_analytics_get_server_policy: (args) => googleAnalyticsApi.getServerPolicy(args),
  google_analytics_list_accounts: (args) => googleAnalyticsApi.listAccounts(args),
  google_analytics_list_connected_properties: (args) => googleAnalyticsApi.listConnectedProperties(args),
  google_analytics_list_properties: (args) => googleAnalyticsApi.listProperties(args),
  google_analytics_get_property: (args) => googleAnalyticsApi.getProperty(args),
  google_analytics_list_data_streams: (args) => googleAnalyticsApi.listDataStreams(args),
  google_analytics_list_conversion_events: (args) => googleAnalyticsApi.listConversionEvents(args),
  google_analytics_list_custom_dimensions: (args) => googleAnalyticsApi.listCustomDimensions(args),
  google_analytics_list_custom_metrics: (args) => googleAnalyticsApi.listCustomMetrics(args),
  google_analytics_get_metadata: (args) => googleAnalyticsApi.getMetadata(args),
  google_analytics_run_report: (args) => googleAnalyticsApi.runReport(args),
  google_analytics_realtime_report: (args) => googleAnalyticsApi.runRealtimeReport(args),
  google_analytics_audience_overview: (args) => googleAnalyticsApi.audienceOverview(args),
  google_analytics_acquisition_overview: (args) => googleAnalyticsApi.acquisitionOverview(args),
  google_analytics_traffic_sources: (args) => googleAnalyticsApi.trafficSources(args),
  google_analytics_campaign_performance: (args) => googleAnalyticsApi.campaignPerformance(args),
  google_analytics_google_ads_campaign_performance: (args) => googleAnalyticsApi.googleAdsCampaignPerformance(args),
  google_analytics_top_pages: (args) => googleAnalyticsApi.topPages(args),
  google_analytics_landing_pages: (args) => googleAnalyticsApi.landingPages(args),
  google_analytics_conversions: (args) => googleAnalyticsApi.conversions(args),
  google_analytics_events: (args) => googleAnalyticsApi.events(args),
  google_analytics_ecommerce_purchases: (args) => googleAnalyticsApi.ecommercePurchases(args),
  google_analytics_device_breakdown: (args) => googleAnalyticsApi.deviceBreakdown(args),
  google_analytics_geo_report: (args) => googleAnalyticsApi.geoReport(args),
  google_analytics_demographics_report: (args) => googleAnalyticsApi.demographicsReport(args),
  google_analytics_tech_report: (args) => googleAnalyticsApi.techReport(args),
  google_analytics_search_terms: (args) => googleAnalyticsApi.searchTerms(args),
  google_analytics_file_downloads: (args) => googleAnalyticsApi.fileDownloads(args),
  google_analytics_outbound_clicks: (args) => googleAnalyticsApi.outboundClicks(args),
  google_analytics_check_compatibility: (args) => googleAnalyticsApi.checkCompatibility(args),
  google_analytics_api_request: (args) => googleAnalyticsApi.apiRequest(args)
};
