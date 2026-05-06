function requireEnv(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return String(value).trim();
}

function clampLimit(value, fallback = 100, max = 1000) {
  return Math.max(1, Math.min(max, Number(value || fallback)));
}

function cleanPath(value) {
  const path = String(value || "").trim().replace(/^\/+/, "");
  if (!path) throw new Error("path is required");
  if (path.includes("..") || /^https?:\/\//i.test(path)) {
    throw new Error("path must be relative to the DataForSEO API base URL");
  }
  return path;
}

function arrayOfStrings(value, fieldName, { required = false, max = 1000 } = {}) {
  const items = Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
  if (required && items.length === 0) throw new Error(`${fieldName} must include at least one value`);
  return items.slice(0, max);
}

function optionalInteger(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function optionalBoolean(value) {
  if (value === undefined || value === null || value === "") return undefined;
  return Boolean(value);
}

function removeUndefined(input) {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined && value !== null && value !== ""));
}

class DataForSeoApi {
  constructor() {
    this.baseUrl = "https://api.dataforseo.com/v3";
    this.defaultLocationCode = optionalInteger(process.env.DATAFORSEO_DEFAULT_LOCATION_CODE) || 1007828;
    this.defaultLocationName = String(
      process.env.DATAFORSEO_DEFAULT_LOCATION_NAME || "Kolkata,Kolkata,West Bengal,India"
    ).trim();
    this.defaultLanguageCode = String(process.env.DATAFORSEO_DEFAULT_LANGUAGE_CODE || "en").trim();
    this.defaultLanguageName = String(process.env.DATAFORSEO_DEFAULT_LANGUAGE_NAME || "English").trim();
  }

  get authHeader() {
    const encoded = process.env.DATAFORSEO_AUTH_BASE64;
    if (encoded) return `Basic ${String(encoded).trim()}`;

    const login = requireEnv("DATAFORSEO_LOGIN");
    const password = requireEnv("DATAFORSEO_PASSWORD");
    return `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`;
  }

  getServerPolicy() {
    return {
      api_family: "DataForSEO API v3",
      base_url: this.baseUrl,
      default_location_code: this.defaultLocationCode,
      default_location_name: this.defaultLocationName,
      default_language_code: this.defaultLanguageCode,
      default_language_name: this.defaultLanguageName,
      auth_env: ["DATAFORSEO_AUTH_BASE64"],
      note: "Live SERP, keyword, backlinks, labs, and on-page calls may consume DataForSEO credits."
    };
  }

  defaultTask(input = {}) {
    return removeUndefined({
      location_code: optionalInteger(input.location_code) || this.defaultLocationCode,
      language_code: input.language_code || this.defaultLanguageCode,
      device: input.device,
      os: input.os,
      tag: input.tag
    });
  }

  async request(method, path, options = {}) {
    const targetUrl = new URL(`${this.baseUrl}/${cleanPath(path)}`);
    if (options.params && typeof options.params === "object") {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== null && value !== "") targetUrl.searchParams.set(key, String(value));
      }
    }

    const response = await fetch(targetUrl, {
      method,
      headers: {
        Authorization: this.authHeader,
        "Content-Type": "application/json"
      },
      body: options.payload ? JSON.stringify(options.payload) : undefined
    });

    const text = await response.text();
    const payload = text ? JSON.parse(text) : {};
    if (!response.ok) {
      throw new Error(`DataForSEO API error (${response.status}): ${text}`);
    }
    if (payload.status_code && payload.status_code >= 40000) {
      throw new Error(`DataForSEO API error (${payload.status_code}): ${payload.status_message || "Unknown error"}`);
    }
    return payload;
  }

  get(path, params) {
    return this.request("GET", path, { params });
  }

  post(path, tasks) {
    const payload = Array.isArray(tasks) ? tasks : [tasks];
    return this.request("POST", path, { payload });
  }

  userData() {
    return this.get("appendix/user_data");
  }

  serpGoogleOrganicLive(input = {}) {
    const task = removeUndefined({
      ...this.defaultTask(input),
      keyword: String(input.keyword || "").trim(),
      location_name: input.location_name,
      language_name: input.language_name,
      depth: clampLimit(input.depth, 10, 100),
      calculate_rectangles: optionalBoolean(input.calculate_rectangles),
      load_async_ai_overview: optionalBoolean(input.load_async_ai_overview),
      people_also_ask_click_depth: optionalInteger(input.people_also_ask_click_depth)
    });
    if (!task.keyword) throw new Error("keyword is required");
    return this.post("serp/google/organic/live/advanced", task);
  }

  keywordsSearchVolume(input = {}) {
    const task = removeUndefined({
      ...this.defaultTask(input),
      keywords: arrayOfStrings(input.keywords, "keywords", { required: true, max: 1000 }),
      date_from: input.date_from,
      date_to: input.date_to,
      search_partners: optionalBoolean(input.search_partners),
      include_adult_keywords: optionalBoolean(input.include_adult_keywords),
      sort_by: input.sort_by
    });
    return this.post("keywords_data/google_ads/search_volume/live", task);
  }

  keywordsForSite(input = {}) {
    const target = String(input.target || input.url || input.domain || "").trim();
    if (!target) throw new Error("target, url, or domain is required");
    const task = removeUndefined({
      ...this.defaultTask(input),
      target,
      date_from: input.date_from,
      date_to: input.date_to,
      search_partners: optionalBoolean(input.search_partners),
      include_adult_keywords: optionalBoolean(input.include_adult_keywords),
      sort_by: input.sort_by
    });
    return this.post("keywords_data/google_ads/keywords_for_site/live", task);
  }

  keywordsForKeywords(input = {}) {
    const task = removeUndefined({
      ...this.defaultTask(input),
      keywords: arrayOfStrings(input.keywords, "keywords", { required: true, max: 1000 }),
      date_from: input.date_from,
      date_to: input.date_to,
      search_partners: optionalBoolean(input.search_partners),
      include_adult_keywords: optionalBoolean(input.include_adult_keywords),
      sort_by: input.sort_by
    });
    return this.post("keywords_data/google_ads/keywords_for_keywords/live", task);
  }

  labsKeywordIdeas(input = {}) {
    const task = removeUndefined({
      ...this.defaultTask(input),
      keywords: arrayOfStrings(input.keywords, "keywords", { required: true, max: 200 }),
      limit: clampLimit(input.limit, 100, 1000),
      offset: Math.max(0, Number(input.offset || 0)),
      filters: input.filters,
      order_by: input.order_by,
      include_seed_keyword: optionalBoolean(input.include_seed_keyword)
    });
    return this.post("dataforseo_labs/google/keyword_ideas/live", task);
  }

  labsRankedKeywords(input = {}) {
    const target = String(input.target || input.domain || "").trim();
    if (!target) throw new Error("target or domain is required");
    const task = removeUndefined({
      ...this.defaultTask(input),
      target,
      limit: clampLimit(input.limit, 100, 1000),
      offset: Math.max(0, Number(input.offset || 0)),
      filters: input.filters,
      order_by: input.order_by,
      ignore_synonyms: optionalBoolean(input.ignore_synonyms)
    });
    return this.post("dataforseo_labs/google/ranked_keywords/live", task);
  }

  labsDomainRankOverview(input = {}) {
    const target = String(input.target || input.domain || "").trim();
    if (!target) throw new Error("target or domain is required");
    const task = removeUndefined({
      ...this.defaultTask(input),
      target
    });
    return this.post("dataforseo_labs/google/domain_rank_overview/live", task);
  }

  backlinksSummary(input = {}) {
    const target = String(input.target || input.domain || input.url || "").trim();
    if (!target) throw new Error("target, domain, or url is required");
    const task = removeUndefined({
      target,
      include_subdomains: input.include_subdomains !== false,
      include_indirect_links: optionalBoolean(input.include_indirect_links),
      internal_list_limit: clampLimit(input.internal_list_limit, 10, 1000),
      backlinks_status_type: input.backlinks_status_type
    });
    return this.post("backlinks/summary/live", task);
  }

  onPageTaskPost(input = {}) {
    const target = String(input.target || input.url || "").trim();
    if (!target) throw new Error("target or url is required");
    const task = removeUndefined({
      target,
      max_crawl_pages: clampLimit(input.max_crawl_pages, 100, 100000),
      start_url: input.start_url,
      force_sitewide_checks: optionalBoolean(input.force_sitewide_checks),
      enable_javascript: optionalBoolean(input.enable_javascript),
      enable_browser_rendering: optionalBoolean(input.enable_browser_rendering),
      custom_js: input.custom_js,
      check_spell: optionalBoolean(input.check_spell),
      store_raw_html: optionalBoolean(input.store_raw_html),
      accept_language: input.accept_language || "en",
      tag: input.tag
    });
    return this.post("on_page/task_post", task);
  }

  onPageTasksReady() {
    return this.get("on_page/tasks_ready");
  }

  onPageSummary(input = {}) {
    const id = String(input.id || input.task_id || "").trim();
    if (!id) throw new Error("id or task_id is required");
    return this.get(`on_page/summary/${encodeURIComponent(id)}`);
  }

  onPagePages(input = {}) {
    const id = String(input.id || input.task_id || "").trim();
    if (!id) throw new Error("id or task_id is required");
    return this.post(`on_page/pages/${encodeURIComponent(id)}`, {
      limit: clampLimit(input.limit, 100, 1000),
      offset: Math.max(0, Number(input.offset || 0)),
      filters: input.filters,
      order_by: input.order_by
    });
  }

  locations(input = {}) {
    const country = String(input.country_iso_code || input.country || "in").trim().toLowerCase();
    return this.get(`serp/google/locations/${country}`);
  }

  async apiRequest(input = {}) {
    const method = String(input.method || "GET").trim().toUpperCase();
    if (!["GET", "POST"].includes(method)) throw new Error("method must be GET or POST");
    const path = cleanPath(input.path);
    if (method === "GET") return this.get(path, input.params);
    return this.request("POST", path, { params: input.params, payload: input.payload });
  }
}

export const dataForSeoApi = new DataForSeoApi();

const locationArgs = {
  location_code: { type: "number", description: "Defaults to Kolkata, India: 1007828." },
  language_code: { type: "string", description: "Defaults to English: en." },
  device: { type: "string", description: "desktop or mobile where supported." },
  os: { type: "string" }
};

const keywordArray = { type: "array", items: { type: "string" } };

export const DATAFORSEO_TOOL_DEFS = [
  {
    name: "dataforseo_get_server_policy",
    description: "Get DataForSEO MCP defaults, API family, and expected environment variables.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "dataforseo_user_data",
    description: "Get DataForSEO account usage, balance, limits, and pricing metadata.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "dataforseo_serp_google_organic_live",
    description: "Run a live Google Organic SERP Advanced request. This may consume DataForSEO credits.",
    inputSchema: {
      type: "object",
      properties: {
        keyword: { type: "string" },
        depth: { type: "number" },
        ...locationArgs,
        location_name: { type: "string" },
        language_name: { type: "string" },
        calculate_rectangles: { type: "boolean" },
        load_async_ai_overview: { type: "boolean" },
        people_also_ask_click_depth: { type: "number" }
      },
      required: ["keyword"]
    }
  },
  {
    name: "dataforseo_keywords_search_volume",
    description: "Get Google Ads keyword search volume, CPC, and competition data.",
    inputSchema: {
      type: "object",
      properties: {
        keywords: keywordArray,
        ...locationArgs,
        date_from: { type: "string" },
        date_to: { type: "string" },
        search_partners: { type: "boolean" },
        include_adult_keywords: { type: "boolean" },
        sort_by: { type: "string" }
      },
      required: ["keywords"]
    }
  },
  {
    name: "dataforseo_keywords_for_site",
    description: "Get Google Ads keyword ideas for a site, domain, or URL.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string" },
        url: { type: "string" },
        domain: { type: "string" },
        ...locationArgs,
        date_from: { type: "string" },
        date_to: { type: "string" },
        search_partners: { type: "boolean" },
        include_adult_keywords: { type: "boolean" },
        sort_by: { type: "string" }
      }
    }
  },
  {
    name: "dataforseo_keywords_for_keywords",
    description: "Get Google Ads keyword ideas from seed keywords.",
    inputSchema: {
      type: "object",
      properties: {
        keywords: keywordArray,
        ...locationArgs,
        date_from: { type: "string" },
        date_to: { type: "string" },
        search_partners: { type: "boolean" },
        include_adult_keywords: { type: "boolean" },
        sort_by: { type: "string" }
      },
      required: ["keywords"]
    }
  },
  {
    name: "dataforseo_labs_keyword_ideas",
    description: "Get DataForSEO Labs Google keyword ideas from seed keywords.",
    inputSchema: {
      type: "object",
      properties: {
        keywords: keywordArray,
        ...locationArgs,
        limit: { type: "number" },
        offset: { type: "number" },
        filters: { type: "array" },
        order_by: { type: "array", items: { type: "string" } },
        include_seed_keyword: { type: "boolean" }
      },
      required: ["keywords"]
    }
  },
  {
    name: "dataforseo_labs_ranked_keywords",
    description: "Find keywords a domain ranks for in Google organic results.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string" },
        domain: { type: "string" },
        ...locationArgs,
        limit: { type: "number" },
        offset: { type: "number" },
        filters: { type: "array" },
        order_by: { type: "array", items: { type: "string" } },
        ignore_synonyms: { type: "boolean" }
      }
    }
  },
  {
    name: "dataforseo_labs_domain_rank_overview",
    description: "Get organic ranking overview for a domain from DataForSEO Labs.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string" },
        domain: { type: "string" },
        ...locationArgs
      }
    }
  },
  {
    name: "dataforseo_backlinks_summary",
    description: "Get backlink summary metrics for a target domain or URL.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string" },
        domain: { type: "string" },
        url: { type: "string" },
        include_subdomains: { type: "boolean" },
        include_indirect_links: { type: "boolean" },
        internal_list_limit: { type: "number" },
        backlinks_status_type: { type: "string" }
      }
    }
  },
  {
    name: "dataforseo_onpage_task_post",
    description: "Create an OnPage crawl task for a target site. This may consume DataForSEO credits.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string" },
        url: { type: "string" },
        max_crawl_pages: { type: "number" },
        start_url: { type: "string" },
        force_sitewide_checks: { type: "boolean" },
        enable_javascript: { type: "boolean" },
        enable_browser_rendering: { type: "boolean" },
        check_spell: { type: "boolean" },
        store_raw_html: { type: "boolean" },
        accept_language: { type: "string" },
        tag: { type: "string" }
      }
    }
  },
  {
    name: "dataforseo_onpage_tasks_ready",
    description: "List completed OnPage tasks ready to retrieve.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "dataforseo_onpage_summary",
    description: "Get the OnPage summary for a completed task.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, task_id: { type: "string" } } }
  },
  {
    name: "dataforseo_onpage_pages",
    description: "Get crawled pages for an OnPage task.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        task_id: { type: "string" },
        limit: { type: "number" },
        offset: { type: "number" },
        filters: { type: "array" },
        order_by: { type: "array", items: { type: "string" } }
      }
    }
  },
  {
    name: "dataforseo_google_locations",
    description: "List Google SERP locations for a country. Defaults to India.",
    inputSchema: {
      type: "object",
      properties: {
        country_iso_code: { type: "string" },
        country: { type: "string" }
      }
    }
  },
  {
    name: "dataforseo_api_request",
    description: "Advanced DataForSEO API request. Supports GET and POST with a relative v3 path.",
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string" },
        path: { type: "string" },
        params: { type: "object" },
        payload: { type: "array" }
      },
      required: ["path"]
    }
  }
];

export const DATAFORSEO_TOOL_HANDLERS = {
  dataforseo_get_server_policy: () => dataForSeoApi.getServerPolicy(),
  dataforseo_user_data: () => dataForSeoApi.userData(),
  dataforseo_serp_google_organic_live: (args) => dataForSeoApi.serpGoogleOrganicLive(args),
  dataforseo_keywords_search_volume: (args) => dataForSeoApi.keywordsSearchVolume(args),
  dataforseo_keywords_for_site: (args) => dataForSeoApi.keywordsForSite(args),
  dataforseo_keywords_for_keywords: (args) => dataForSeoApi.keywordsForKeywords(args),
  dataforseo_labs_keyword_ideas: (args) => dataForSeoApi.labsKeywordIdeas(args),
  dataforseo_labs_ranked_keywords: (args) => dataForSeoApi.labsRankedKeywords(args),
  dataforseo_labs_domain_rank_overview: (args) => dataForSeoApi.labsDomainRankOverview(args),
  dataforseo_backlinks_summary: (args) => dataForSeoApi.backlinksSummary(args),
  dataforseo_onpage_task_post: (args) => dataForSeoApi.onPageTaskPost(args),
  dataforseo_onpage_tasks_ready: () => dataForSeoApi.onPageTasksReady(),
  dataforseo_onpage_summary: (args) => dataForSeoApi.onPageSummary(args),
  dataforseo_onpage_pages: (args) => dataForSeoApi.onPagePages(args),
  dataforseo_google_locations: (args) => dataForSeoApi.locations(args),
  dataforseo_api_request: (args) => dataForSeoApi.apiRequest(args)
};
