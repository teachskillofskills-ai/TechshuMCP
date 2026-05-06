function requireEnv(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return String(value).trim();
}

function cleanString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function clampLimit(value, fallback = 100, max = 25000) {
  return Math.max(1, Math.min(max, Number(value || fallback)));
}

function validateDate(value, fieldName) {
  const cleaned = cleanString(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    throw new Error(`${fieldName} must be YYYY-MM-DD`);
  }
  return cleaned;
}

function searchDateRange(input = {}) {
  return {
    startDate: input.start_date ? validateDate(input.start_date, "start_date") : cleanString(input.start || "30daysAgo"),
    endDate: input.end_date ? validateDate(input.end_date, "end_date") : cleanString(input.end || "yesterday")
  };
}

function arrayOfStrings(value, fallback = []) {
  const source = Array.isArray(value) ? value : fallback;
  return source.map((item) => cleanString(item)).filter(Boolean);
}

function encodePathPart(value, fieldName) {
  const cleaned = cleanString(value);
  if (!cleaned) throw new Error(`${fieldName} is required`);
  return encodeURIComponent(cleaned);
}

function normalizeFilters(filters = []) {
  if (!Array.isArray(filters)) return [];
  return filters
    .filter((filter) => filter && typeof filter === "object")
    .map((filter) => ({
      dimension: cleanString(filter.dimension),
      operator: cleanString(filter.operator || "equals"),
      expression: cleanString(filter.expression)
    }))
    .filter((filter) => filter.dimension && filter.expression);
}

function dimensionFilterGroups(filters, groupType = "and") {
  const normalized = normalizeFilters(filters);
  if (!normalized.length) return undefined;
  return [{ groupType, filters: normalized }];
}

class GoogleSearchConsoleApi {
  constructor() {
    this.defaultSiteUrl = cleanString(process.env.GOOGLE_SEARCH_CONSOLE_DEFAULT_SITE_URL);
    this.writeEnabled = cleanString(process.env.GOOGLE_SEARCH_CONSOLE_WRITE_ENABLED).toLowerCase() === "true";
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

  get baseUrl() {
    return "https://www.googleapis.com/webmasters/v3";
  }

  get inspectionBaseUrl() {
    return "https://searchconsole.googleapis.com/v1";
  }

  siteUrl(value) {
    const resolved = cleanString(value || this.defaultSiteUrl);
    if (!resolved) throw new Error("site_url is required");
    return resolved;
  }

  getServerPolicy() {
    return {
      api_family: "Google Search Console API + URL Inspection API",
      default_site_url: this.defaultSiteUrl || null,
      write_enabled: this.writeEnabled,
      oauth_env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN"],
      recommended_read_scope: "https://www.googleapis.com/auth/webmasters.readonly",
      write_scope_for_sitemaps: "https://www.googleapis.com/auth/webmasters"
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
    if (!response.ok) throw new Error(`Google Search Console API error (${response.status}): ${await response.text()}`);
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }

  assertWriteAllowed() {
    if (!this.writeEnabled) {
      throw new Error("Search Console writes are disabled. Set GOOGLE_SEARCH_CONSOLE_WRITE_ENABLED=true to enable sitemap submit/delete.");
    }
  }

  async listSites() {
    return this.request("GET", `${this.baseUrl}/sites`);
  }

  async getSite(input = {}) {
    const siteUrl = this.siteUrl(input.site_url);
    return this.request("GET", `${this.baseUrl}/sites/${encodePathPart(siteUrl, "site_url")}`);
  }

  async searchAnalytics(input = {}, defaultDimensions = ["query"], extraFilters = []) {
    const siteUrl = this.siteUrl(input.site_url);
    const dates = searchDateRange(input);
    const filters = [...normalizeFilters(input.filters), ...normalizeFilters(extraFilters)];
    const payload = {
      startDate: dates.startDate,
      endDate: dates.endDate,
      dimensions: arrayOfStrings(input.dimensions, defaultDimensions),
      rowLimit: clampLimit(input.limit, 100, 25000),
      startRow: Math.max(0, Number(input.start_row || 0)),
      searchType: cleanString(input.search_type || "web"),
      aggregationType: cleanString(input.aggregation_type || "auto"),
      ...(input.data_state ? { dataState: cleanString(input.data_state) } : {})
    };
    const groups = dimensionFilterGroups(filters, input.filter_group_type || "and");
    if (groups) payload.dimensionFilterGroups = groups;
    return this.request("POST", `${this.baseUrl}/sites/${encodePathPart(siteUrl, "site_url")}/searchAnalytics/query`, {
      payload
    });
  }

  async searchAnalyticsQuery(input = {}) {
    return this.searchAnalytics(input, ["query"]);
  }

  async topQueries(input = {}) {
    return this.searchAnalytics(input, ["query"]);
  }

  async topPages(input = {}) {
    return this.searchAnalytics(input, ["page"]);
  }

  async queryPageMatrix(input = {}) {
    return this.searchAnalytics(input, ["query", "page"]);
  }

  async countries(input = {}) {
    return this.searchAnalytics(input, ["country"]);
  }

  async devices(input = {}) {
    return this.searchAnalytics(input, ["device"]);
  }

  async dates(input = {}) {
    return this.searchAnalytics(input, ["date"]);
  }

  async searchAppearance(input = {}) {
    return this.searchAnalytics(input, ["searchAppearance"]);
  }

  async pageQueries(input = {}) {
    const pageUrl = cleanString(input.page_url);
    if (!pageUrl) throw new Error("page_url is required");
    return this.searchAnalytics(input, ["query"], [{ dimension: "page", operator: "equals", expression: pageUrl }]);
  }

  async brandedVsNonbranded(input = {}) {
    const brandTerms = arrayOfStrings(input.brand_terms, []);
    if (!brandTerms.length) throw new Error("brand_terms must include at least one brand term");
    const rows = await this.searchAnalytics(input, ["query"]);
    const brandRegex = new RegExp(brandTerms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
    const summary = {
      branded: { clicks: 0, impressions: 0 },
      nonbranded: { clicks: 0, impressions: 0 }
    };
    for (const row of rows.rows || []) {
      const query = row.keys?.[0] || "";
      const bucket = brandRegex.test(query) ? summary.branded : summary.nonbranded;
      bucket.clicks += Number(row.clicks || 0);
      bucket.impressions += Number(row.impressions || 0);
    }
    return { ...rows, brand_terms: brandTerms, summary };
  }

  async inspectUrl(input = {}) {
    const inspectionUrl = cleanString(input.inspection_url || input.url);
    if (!inspectionUrl) throw new Error("inspection_url is required");
    const siteUrl = this.siteUrl(input.site_url);
    return this.request("POST", `${this.inspectionBaseUrl}/urlInspection/index:inspect`, {
      payload: {
        inspectionUrl,
        siteUrl,
        languageCode: cleanString(input.language_code || "en-US")
      }
    });
  }

  async listSitemaps(input = {}) {
    const siteUrl = this.siteUrl(input.site_url);
    return this.request("GET", `${this.baseUrl}/sites/${encodePathPart(siteUrl, "site_url")}/sitemaps`);
  }

  async getSitemap(input = {}) {
    const siteUrl = this.siteUrl(input.site_url);
    const feedPath = cleanString(input.feedpath || input.sitemap_url);
    if (!feedPath) throw new Error("feedpath or sitemap_url is required");
    return this.request("GET", `${this.baseUrl}/sites/${encodePathPart(siteUrl, "site_url")}/sitemaps/${encodePathPart(feedPath, "feedpath")}`);
  }

  async submitSitemap(input = {}) {
    this.assertWriteAllowed();
    const siteUrl = this.siteUrl(input.site_url);
    const feedPath = cleanString(input.feedpath || input.sitemap_url);
    if (!feedPath) throw new Error("feedpath or sitemap_url is required");
    return this.request("PUT", `${this.baseUrl}/sites/${encodePathPart(siteUrl, "site_url")}/sitemaps/${encodePathPart(feedPath, "feedpath")}`);
  }

  async deleteSitemap(input = {}) {
    this.assertWriteAllowed();
    const siteUrl = this.siteUrl(input.site_url);
    const feedPath = cleanString(input.feedpath || input.sitemap_url);
    if (!feedPath) throw new Error("feedpath or sitemap_url is required");
    return this.request("DELETE", `${this.baseUrl}/sites/${encodePathPart(siteUrl, "site_url")}/sitemaps/${encodePathPart(feedPath, "feedpath")}`);
  }

  async apiRequest(input = {}) {
    const api = cleanString(input.api || "search-console");
    const base = api === "inspection" ? this.inspectionBaseUrl : this.baseUrl;
    const path = cleanString(input.path).replace(/^\/+/, "");
    if (!path || path.includes("..") || /^https?:\/\//i.test(path)) throw new Error("path must be a relative API path");
    const method = cleanString(input.method || "GET").toUpperCase();
    if (input.is_write) throw new Error("google_search_console_api_request is read-only in this MCP");
    if (!["GET", "POST"].includes(method)) throw new Error("Read-only Search Console API requests only allow GET or POST");
    if (method === "POST" && !/searchAnalytics\/query$|urlInspection\/index:inspect$/i.test(path)) {
      throw new Error("POST is only allowed for Search Analytics query or URL Inspection read endpoints");
    }
    return this.request(method, `${base}/${path}`, {
      params: input.params,
      payload: input.payload
    });
  }
}

export const googleSearchConsoleApi = new GoogleSearchConsoleApi();
