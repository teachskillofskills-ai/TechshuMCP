const ALLOWED_DATE_RANGES = new Set([
  "TODAY",
  "YESTERDAY",
  "LAST_7_DAYS",
  "LAST_14_DAYS",
  "LAST_30_DAYS",
  "LAST_90_DAYS",
  "THIS_WEEK_MON_TODAY",
  "THIS_WEEK_SUN_TODAY",
  "THIS_MONTH",
  "LAST_MONTH",
  "THIS_QUARTER",
  "LAST_QUARTER",
  "THIS_YEAR",
  "LAST_YEAR",
  "ALL_TIME"
]);
const ALLOWED_ENTITY_STATUSES = new Set(["ENABLED", "PAUSED", "REMOVED"]);
const ALLOWED_MATCH_TYPES = new Set(["EXACT", "PHRASE", "BROAD"]);
const ALLOWED_KEYWORD_PLAN_NETWORKS = new Set(["GOOGLE_SEARCH", "GOOGLE_SEARCH_AND_PARTNERS"]);

function requireEnv(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(value).trim();
}

function cleanCustomerId(value) {
  if (value === undefined || value === null) return null;
  const cleaned = String(value).replace(/-/g, "").trim();
  return cleaned || null;
}

function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cleanResourceName(value) {
  if (value === undefined || value === null) return null;
  const cleaned = String(value).trim();
  return cleaned || null;
}

function validateDate(value, fieldName) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${fieldName} must be in YYYY-MM-DD format`);
  }
  return value;
}

function validateEnumLiteral(value, fieldName) {
  const candidate = String(value).trim().toUpperCase();
  if (!/^[A-Z0-9_]+$/.test(candidate)) {
    throw new Error(`${fieldName} must be uppercase enum-like text`);
  }
  return candidate;
}

function validateAllowedEnum(value, fieldName, allowed) {
  const candidate = validateEnumLiteral(value, fieldName);
  if (!allowed.has(candidate)) {
    throw new Error(`${fieldName} must be one of ${Array.from(allowed).sort().join(", ")}`);
  }
  return candidate;
}

function clampLimit(value, fallback = 20, max = 200) {
  return Math.max(1, Math.min(max, Number(value || fallback)));
}

function arrayOfStrings(value, fieldName, { required = false, max = 100 } = {}) {
  const items = Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
  if (required && items.length === 0) {
    throw new Error(`${fieldName} must include at least one value`);
  }
  return items.slice(0, max);
}

function arrayOfObjects(value, fieldName) {
  const items = Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
  if (items.length === 0) throw new Error(`${fieldName} must include at least one object`);
  return items;
}

function cleanPath(value) {
  const path = String(value || "").trim().replace(/^\/+/, "");
  if (!path) throw new Error("path is required");
  if (/^https?:\/\//i.test(path)) throw new Error("path must be relative to the Google Ads API base URL");
  if (path.includes("..")) throw new Error("path must not contain '..'");
  return path;
}

function escapeGaqlLike(value) {
  return String(value || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function resourceName(value, prefix, fieldName) {
  const cleaned = cleanResourceName(value);
  if (!cleaned) throw new Error(`${fieldName} is required`);
  return cleaned.includes("/") ? cleaned : `${prefix}/${cleanCustomerId(cleaned) || cleaned}`;
}

function optionalResourceName(value, prefix) {
  const cleaned = cleanResourceName(value);
  if (!cleaned) return null;
  return cleaned.includes("/") ? cleaned : `${prefix}/${cleanCustomerId(cleaned) || cleaned}`;
}

function dateToYmd(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function safeRatio(numerator, denominator) {
  return denominator === 0 ? null : numerator / denominator;
}

function incrementCounter(counter, key) {
  const normalized = key || "UNKNOWN";
  counter[normalized] = (counter[normalized] || 0) + 1;
}

class GoogleAdsApi {
  constructor() {
    this.developerToken = requireEnv("GOOGLE_ADS_DEVELOPER_TOKEN");
    this.apiVersion = process.env.GOOGLE_ADS_API_VERSION || "v22";
    this.defaultLoginCustomerId = cleanCustomerId(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || "9293650427");
    this.defaultCustomerId = cleanCustomerId(
      process.env.GOOGLE_ADS_DEFAULT_CUSTOMER_ID || this.defaultLoginCustomerId || "9293650427"
    );
    this.writeEnabled = (process.env.GOOGLE_ADS_WRITE_ENABLED || "false").trim().toLowerCase() === "true";
  }

  getServerPolicy() {
    return {
      write_enabled: this.writeEnabled,
      api_version: this.apiVersion,
      default_login_customer_id: this.defaultLoginCustomerId,
      default_customer_id: this.defaultCustomerId
    };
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
    return `https://googleads.googleapis.com/${this.apiVersion}`;
  }

  resolveLoginCustomerId(loginCustomerId, allowNone = false) {
    const resolved = cleanCustomerId(loginCustomerId) || this.defaultLoginCustomerId;
    if (allowNone) return resolved;
    if (!resolved) throw new Error("login_customer_id is required");
    return resolved;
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
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body
    });

    if (!response.ok) {
      throw new Error(`OAuth token refresh failed (${response.status}): ${await response.text()}`);
    }

    const payload = await response.json();
    if (!payload.access_token) {
      throw new Error("OAuth token refresh did not return an access token");
    }
    return payload.access_token;
  }

  async buildHeaders(loginCustomerId, allowNone = false) {
    const accessToken = await this.getAccessToken();
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      "developer-token": this.developerToken,
      "Content-Type": "application/json"
    };
    const resolved = this.resolveLoginCustomerId(loginCustomerId, allowNone);
    if (resolved) headers["login-customer-id"] = resolved;
    return headers;
  }

  async request(method, url, options = {}) {
    const targetUrl = new URL(url);
    if (options.params && typeof options.params === "object") {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== null) targetUrl.searchParams.set(key, String(value));
      }
    }
    const response = await fetch(targetUrl, {
      method,
      headers: await this.buildHeaders(options.loginCustomerId, options.allowNoneLogin || false),
      body: options.payload ? JSON.stringify(options.payload) : undefined
    });

    if (!response.ok) {
      throw new Error(`Google Ads API error (${response.status}): ${await response.text()}`);
    }

    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }

  async mutateRequest(method, url, options = {}) {
    if (!this.writeEnabled) {
      throw new Error("Write requests are disabled. Set GOOGLE_ADS_WRITE_ENABLED=true to allow live writes.");
    }
    return this.request(method, url, options);
  }

  assertWriteAllowed(validateOnly = false) {
    if (!validateOnly && !this.writeEnabled) {
      throw new Error(
        "Live write requests are disabled. Use validate_only=true for dry-runs or set GOOGLE_ADS_WRITE_ENABLED=true."
      );
    }
  }

  async mutate({
    customerId,
    service,
    operations,
    loginCustomerId,
    partialFailure = false,
    validateOnly = true,
    responseContentType = "MUTABLE_RESOURCE"
  }) {
    const cleanedCustomerId = cleanCustomerId(customerId);
    if (!cleanedCustomerId) throw new Error("customer_id is required");
    const serviceName = String(service || "").trim();
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(serviceName)) {
      throw new Error("service must be a Google Ads mutate service name like campaigns or adGroupCriteria");
    }
    const ops = arrayOfObjects(operations, "operations");
    this.assertWriteAllowed(Boolean(validateOnly));
    const responseType = validateEnumLiteral(responseContentType, "response_content_type");
    const payload = {
      operations: ops,
      partialFailure,
      validateOnly,
      responseContentType: responseType
    };
    return this.request("POST", `${this.baseUrl}/customers/${cleanedCustomerId}/${serviceName}:mutate`, {
      loginCustomerId,
      payload
    });
  }

  async searchStream({ customerId, query, loginCustomerId, maxRows = 10000 }) {
    const cleanedCustomerId = cleanCustomerId(customerId);
    if (!cleanedCustomerId) throw new Error("customer_id is required");
    const chunks = await this.request("POST", `${this.baseUrl}/customers/${cleanedCustomerId}/googleAds:searchStream`, {
      loginCustomerId,
      payload: { query }
    });

    const rows = [];
    const requestIds = [];
    const fieldMasks = [];
    let queryResourceConsumption = 0;

    for (const chunk of chunks) {
      if (typeof chunk.requestId === "string") requestIds.push(chunk.requestId);
      if (typeof chunk.fieldMask === "string") fieldMasks.push(chunk.fieldMask);
      if (chunk.queryResourceConsumption !== undefined) {
        queryResourceConsumption += Number(chunk.queryResourceConsumption) || 0;
      }
      const chunkRows = Array.isArray(chunk.results) ? chunk.results : [];
      for (const row of chunkRows) {
        rows.push(row);
        if (rows.length >= maxRows) break;
      }
      if (rows.length >= maxRows) break;
    }

    return {
      customer_id: cleanedCustomerId,
      row_count: rows.length,
      rows,
      request_ids: requestIds,
      field_masks: fieldMasks,
      query_resource_consumption: queryResourceConsumption,
      query
    };
  }

  async listAccessibleCustomers() {
    const payload = await this.request("GET", `${this.baseUrl}/customers:listAccessibleCustomers`, {
      allowNoneLogin: true
    });
    const resourceNames = Array.isArray(payload.resourceNames) ? payload.resourceNames : [];
    return {
      count: resourceNames.length,
      customer_ids: resourceNames.map((name) => String(name).replace("customers/", "")),
      resource_names: resourceNames
    };
  }

  dateClause(dateRange = "LAST_30_DAYS", startDate, endDate) {
    if (startDate || endDate) {
      if (!startDate || !endDate) {
        throw new Error("Provide both start_date and end_date, or neither");
      }
      return `segments.date BETWEEN '${validateDate(startDate, "start_date")}' AND '${validateDate(endDate, "end_date")}'`;
    }
    const normalized = validateEnumLiteral(dateRange, "date_range");
    if (!ALLOWED_DATE_RANGES.has(normalized)) {
      throw new Error(`date_range must be one of ${Array.from(ALLOWED_DATE_RANGES).sort().join(", ")}`);
    }
    return `segments.date DURING ${normalized}`;
  }

  async getCustomerProfile(customerId, loginCustomerId) {
    const query = `
SELECT
  customer.id,
  customer.descriptive_name,
  customer.manager
FROM customer
LIMIT 1
`.trim();
    const raw = await this.searchStream({
      customerId,
      query,
      loginCustomerId,
      maxRows: 1
    });
    if (!raw.rows[0]) {
      throw new Error(`Could not resolve customer profile for ${customerId}`);
    }
    const customer = raw.rows[0].customer || {};
    return {
      id: String(customer.id || ""),
      descriptive_name: String(customer.descriptiveName || ""),
      manager: Boolean(customer.manager)
    };
  }

  async resolveReportingCustomer(customerId, loginCustomerId) {
    const profile = await this.getCustomerProfile(customerId, loginCustomerId);
    if (!profile.manager) {
      return {
        effectiveCustomerId: profile.id,
        resolution: null
      };
    }

    const query = `
SELECT
  customer_client.id,
  customer_client.descriptive_name,
  customer_client.status,
  customer_client.manager,
  customer_client.level
FROM customer_client
WHERE customer_client.level = 1
  AND customer_client.manager = FALSE
  AND customer_client.status = ENABLED
ORDER BY customer_client.id
LIMIT 1
`.trim();

    const raw = await this.searchStream({
      customerId,
      query,
      loginCustomerId: customerId,
      maxRows: 1
    });
    if (!raw.rows[0]) {
      throw new Error("The provided customer is a manager account and has no enabled direct client accounts");
    }

    const child = raw.rows[0].customerClient || {};
    return {
      effectiveCustomerId: String(child.id || ""),
      resolution: {
        mode: "auto_resolve_manager_to_child",
        input_customer_id: profile.id,
        input_customer_name: profile.descriptive_name,
        resolved_customer_id: String(child.id || ""),
        resolved_customer_name: String(child.descriptiveName || "")
      }
    };
  }

  async reportingContext(input = {}) {
    const requestedCustomerId = cleanCustomerId(input.customer_id || input.customerId || this.defaultCustomerId);
    if (!requestedCustomerId) throw new Error("customer_id is required");
    const loginCustomerId = cleanCustomerId(input.login_customer_id || input.loginCustomerId) || this.defaultLoginCustomerId;
    const resolved =
      input.auto_resolve_manager === false
        ? { effectiveCustomerId: requestedCustomerId, resolution: null }
        : await this.resolveReportingCustomer(requestedCustomerId, loginCustomerId);
    return { requestedCustomerId, loginCustomerId, ...resolved };
  }

  withContext(result, context) {
    return {
      ...result,
      requested_customer_id: context.requestedCustomerId,
      effective_customer_id: context.effectiveCustomerId,
      ...(context.resolution ? { resolution: context.resolution } : {})
    };
  }

  async listConnectedAccounts(input = {}) {
    const managerCustomerId = cleanCustomerId(input.manager_customer_id || input.customer_id || this.defaultLoginCustomerId);
    if (!managerCustomerId) throw new Error("manager_customer_id is required");
    const loginCustomerId = cleanCustomerId(input.login_customer_id) || managerCustomerId;
    const limit = clampLimit(input.limit, 100, 1000);
    const whereParts = [];
    if (input.status_filter) whereParts.push(`customer_client.status = ${validateEnumLiteral(input.status_filter, "status_filter")}`);
    if (input.level_max !== undefined && input.level_max !== null) {
      const levelMax = Math.max(0, Math.min(10, Number(input.level_max)));
      whereParts.push(`customer_client.level <= ${levelMax}`);
    }
    if (input.manager_only) whereParts.push("customer_client.manager = TRUE");
    if (input.include_root === false) whereParts.push(`customer_client.id != ${managerCustomerId}`);

    const query = `
SELECT
  customer_client.client_customer,
  customer_client.id,
  customer_client.descriptive_name,
  customer_client.currency_code,
  customer_client.time_zone,
  customer_client.status,
  customer_client.manager,
  customer_client.level
FROM customer_client
${whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : ""}
ORDER BY customer_client.level ASC, customer_client.id ASC
LIMIT ${limit}
`.trim();

    return this.searchStream({
      customerId: managerCustomerId,
      query,
      loginCustomerId,
      maxRows: limit
    });
  }

  async listAccessibleAccountProfiles(input = {}) {
    const accessible = await this.listAccessibleCustomers();
    const limit = clampLimit(input.limit, 100, 1000);
    const ids = accessible.customer_ids.slice(0, limit);
    const profiles = [];
    const errors = [];

    for (const customerId of ids) {
      try {
        const profile = await this.getCustomerProfile(customerId, customerId);
        profiles.push({
          customer_id: profile.id,
          descriptive_name: profile.descriptive_name,
          manager: profile.manager,
          resource_name: `customers/${profile.id}`
        });
      } catch (error) {
        errors.push({
          customer_id: customerId,
          message: error instanceof Error ? error.message : "Unknown error"
        });
      }
    }

    return {
      accessible_count: accessible.count,
      profile_count: profiles.length,
      profiles,
      errors
    };
  }

  async discoverManagerAccounts(input = {}) {
    const profiles = await this.listAccessibleAccountProfiles({ limit: input.accessible_limit || 1000 });
    const managerProfiles = profiles.profiles.filter((profile) => profile.manager);
    const includeChildren = Boolean(input.include_children);
    const childLimit = clampLimit(input.child_limit, 100, 1000);
    const managers = [];
    const errors = [...profiles.errors];

    for (const profile of managerProfiles) {
      const manager = {
        customer_id: profile.customer_id,
        descriptive_name: profile.descriptive_name,
        manager: true,
        accessible_root: true
      };

      if (includeChildren) {
        try {
          const children = await this.listConnectedAccounts({
            manager_customer_id: profile.customer_id,
            login_customer_id: profile.customer_id,
            include_root: true,
            limit: childLimit,
            status_filter: input.status_filter,
            level_max: input.level_max,
            manager_only: Boolean(input.children_manager_only)
          });
          manager.connected_account_count = children.row_count;
          manager.connected_accounts = (children.rows || []).map((row) => {
            const account = row.customerClient || {};
            return {
              customer_id: String(account.id || ""),
              descriptive_name: String(account.descriptiveName || ""),
              manager: Boolean(account.manager),
              level: Number(account.level || 0),
              status: String(account.status || ""),
              currency_code: String(account.currencyCode || ""),
              time_zone: String(account.timeZone || "")
            };
          });
        } catch (error) {
          errors.push({
            customer_id: profile.customer_id,
            message: error instanceof Error ? error.message : "Unknown error"
          });
        }
      }

      managers.push(manager);
    }

    return {
      accessible_count: profiles.accessible_count,
      manager_count: managers.length,
      managers,
      errors
    };
  }

  async searchAccounts(input = {}) {
    const queryText = String(input.query || input.name || input.customer_id || "").trim();
    if (!queryText) throw new Error("query, name, or customer_id is required");
    const normalizedQuery = normalizeSearchText(queryText);
    const queryCustomerId = cleanCustomerId(queryText);
    const includeChildren = input.include_children !== false;
    const managerOnly = Boolean(input.manager_only);
    const statusFilter = input.status_filter ? validateEnumLiteral(input.status_filter, "status_filter") : null;
    const accessibleProfiles = await this.listAccessibleAccountProfiles({ limit: input.accessible_limit || 1000 });
    const matchesById = new Map();
    const errors = [...accessibleProfiles.errors];

    const addMatch = (account, sourceManagerId, sourceManagerName, accessibleRoot = false) => {
      const customerId = String(account.customer_id || account.id || "");
      if (!customerId) return;
      if (managerOnly && !account.manager) return;
      if (statusFilter && account.status && String(account.status).toUpperCase() !== statusFilter) return;

      const descriptiveName = String(account.descriptive_name || account.descriptiveName || "");
      const normalizedName = normalizeSearchText(descriptiveName);
      const idMatch = queryCustomerId && cleanCustomerId(customerId) === queryCustomerId;
      const nameMatch = normalizedName.includes(normalizedQuery);
      if (!idMatch && !nameMatch) return;

      const nextMatch = {
        customer_id: customerId,
        descriptive_name: descriptiveName,
        manager: Boolean(account.manager),
        status: account.status || null,
        level: account.level ?? null,
        currency_code: account.currency_code || account.currencyCode || null,
        time_zone: account.time_zone || account.timeZone || null,
        accessible_root: accessibleRoot,
        found_under_manager_id: sourceManagerId || null,
        found_under_manager_name: sourceManagerName || null
      };
      const existing = matchesById.get(customerId);
      if (!existing || (!existing.status && nextMatch.status) || (!existing.found_under_manager_id && nextMatch.found_under_manager_id)) {
        matchesById.set(customerId, nextMatch);
      }
    };

    for (const profile of accessibleProfiles.profiles) {
      addMatch(profile, null, null, true);
    }

    if (includeChildren) {
      const managerProfiles = accessibleProfiles.profiles.filter((profile) => profile.manager);
      for (const profile of managerProfiles) {
        try {
          const connected = await this.listConnectedAccounts({
            manager_customer_id: profile.customer_id,
            login_customer_id: profile.customer_id,
            include_root: true,
            limit: clampLimit(input.child_limit, 1000, 1000),
            status_filter: input.status_filter,
            level_max: input.level_max,
            manager_only: false
          });
          for (const row of connected.rows || []) {
            const account = row.customerClient || {};
            addMatch(
              {
                customer_id: String(account.id || ""),
                descriptive_name: String(account.descriptiveName || ""),
                manager: Boolean(account.manager),
                status: String(account.status || ""),
                level: Number(account.level || 0),
                currency_code: String(account.currencyCode || ""),
                time_zone: String(account.timeZone || "")
              },
              profile.customer_id,
              profile.descriptive_name,
              cleanCustomerId(account.id) === cleanCustomerId(profile.customer_id)
            );
          }
        } catch (error) {
          errors.push({
            customer_id: profile.customer_id,
            message: error instanceof Error ? error.message : "Unknown error"
          });
        }
      }
    }

    const matches = Array.from(matchesById.values()).sort((a, b) => {
      const managerDiff = Number(b.manager) - Number(a.manager);
      if (managerDiff) return managerDiff;
      return String(a.descriptive_name).localeCompare(String(b.descriptive_name));
    });

    return {
      query: queryText,
      match_count: matches.length,
      matches: matches.slice(0, clampLimit(input.limit, 100, 500)),
      searched_accessible_roots: accessibleProfiles.profile_count,
      searched_children: includeChildren,
      errors
    };
  }

  async findCustomer(input = {}) {
    const query = input.query || input.name || input.customer_name || input.customer_id;
    return this.searchAccounts({
      ...input,
      query,
      include_children: input.include_children !== false,
      limit: input.limit || 25
    });
  }

  async runGaqlQuery(input = {}) {
    const customerId = cleanCustomerId(input.customer_id);
    if (!customerId) throw new Error("customer_id is required");
    const query = String(input.query || "").trim();
    if (!query) throw new Error("query is required");
    if (!/^select\s/i.test(query)) throw new Error("Only read-only SELECT GAQL queries are allowed");
    return this.searchStream({
      customerId,
      query,
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      maxRows: clampLimit(input.max_rows, 10000, 10000)
    });
  }

  async getAccountOverview(input = {}) {
    const context = await this.reportingContext(input);

    const query = `
SELECT
  customer.id,
  customer.descriptive_name,
  customer.currency_code,
  customer.time_zone,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM customer
WHERE ${this.dateClause(input.date_range, input.start_date, input.end_date)}
LIMIT 1
`.trim();

    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: 1
    });

    return this.withContext(result, context);
  }

  async listCampaigns(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 20, 200);

    const whereParts = [this.dateClause(input.date_range, input.start_date, input.end_date)];
    if (input.campaign_status) {
      whereParts.push(`campaign.status = ${validateEnumLiteral(input.campaign_status, "campaign_status")}`);
    }

    const query = `
SELECT
  campaign.resource_name,
  campaign.id,
  campaign.name,
  campaign.status,
  campaign.advertising_channel_type,
  campaign.advertising_channel_sub_type,
  campaign.campaign_budget,
  campaign.start_date,
  campaign.end_date,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM campaign
WHERE ${whereParts.join(" AND ")}
ORDER BY metrics.impressions DESC
LIMIT ${limit}
`.trim();

    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });

    return this.withContext(result, context);
  }

  async listAdGroups(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 50, 200);
    const whereParts = [this.dateClause(input.date_range, input.start_date, input.end_date)];
    if (input.campaign_id) whereParts.push(`campaign.id = ${cleanCustomerId(input.campaign_id)}`);
    if (input.status) whereParts.push(`ad_group.status = ${validateEnumLiteral(input.status, "status")}`);

    const query = `
SELECT
  campaign.id,
  campaign.name,
  ad_group.resource_name,
  ad_group.id,
  ad_group.name,
  ad_group.status,
  ad_group.type,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM ad_group
WHERE ${whereParts.join(" AND ")}
ORDER BY metrics.impressions DESC
LIMIT ${limit}
`.trim();

    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async listKeywords(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 100, 500);
    const whereParts = [
      this.dateClause(input.date_range, input.start_date, input.end_date),
      "ad_group_criterion.type = KEYWORD"
    ];
    if (input.campaign_id) whereParts.push(`campaign.id = ${cleanCustomerId(input.campaign_id)}`);
    if (input.ad_group_id) whereParts.push(`ad_group.id = ${cleanCustomerId(input.ad_group_id)}`);
    if (input.status) whereParts.push(`ad_group_criterion.status = ${validateEnumLiteral(input.status, "status")}`);

    const query = `
SELECT
  campaign.id,
  campaign.name,
  ad_group.id,
  ad_group.name,
  ad_group_criterion.resource_name,
  ad_group_criterion.criterion_id,
  ad_group_criterion.status,
  ad_group_criterion.keyword.text,
  ad_group_criterion.keyword.match_type,
  ad_group_criterion.quality_info.quality_score,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM keyword_view
WHERE ${whereParts.join(" AND ")}
ORDER BY metrics.impressions DESC
LIMIT ${limit}
`.trim();

    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async searchTermsReport(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 100, 500);
    const whereParts = [this.dateClause(input.date_range, input.start_date, input.end_date)];
    if (input.campaign_id) whereParts.push(`campaign.id = ${cleanCustomerId(input.campaign_id)}`);
    if (input.ad_group_id) whereParts.push(`ad_group.id = ${cleanCustomerId(input.ad_group_id)}`);

    const query = `
SELECT
  campaign.id,
  campaign.name,
  ad_group.id,
  ad_group.name,
  search_term_view.search_term,
  search_term_view.status,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM search_term_view
WHERE ${whereParts.join(" AND ")}
ORDER BY metrics.impressions DESC
LIMIT ${limit}
`.trim();

    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async listAdsAndCreatives(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 50, 200);
    const whereParts = [this.dateClause(input.date_range, input.start_date, input.end_date)];
    if (input.campaign_id) whereParts.push(`campaign.id = ${cleanCustomerId(input.campaign_id)}`);
    if (input.ad_group_id) whereParts.push(`ad_group.id = ${cleanCustomerId(input.ad_group_id)}`);
    if (input.status) whereParts.push(`ad_group_ad.status = ${validateEnumLiteral(input.status, "status")}`);

    const query = `
SELECT
  campaign.id,
  campaign.name,
  ad_group.id,
  ad_group.name,
  ad_group_ad.resource_name,
  ad_group_ad.status,
  ad_group_ad.ad.id,
  ad_group_ad.ad.name,
  ad_group_ad.ad.type,
  ad_group_ad.ad.final_urls,
  ad_group_ad.ad.responsive_search_ad.headlines,
  ad_group_ad.ad.responsive_search_ad.descriptions,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM ad_group_ad
WHERE ${whereParts.join(" AND ")}
ORDER BY metrics.impressions DESC
LIMIT ${limit}
`.trim();

    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async generateKeywordIdeas(input = {}) {
    const customerId = cleanCustomerId(input.customer_id || this.defaultCustomerId);
    if (!customerId) throw new Error("customer_id is required");
    const keywords = arrayOfStrings(input.keywords, "keywords", { max: 20 });
    const pageUrl = String(input.page_url || "").trim();
    if (!keywords.length && !pageUrl) throw new Error("Provide keywords and/or page_url");
    const network = input.keyword_plan_network
      ? validateAllowedEnum(input.keyword_plan_network, "keyword_plan_network", ALLOWED_KEYWORD_PLAN_NETWORKS)
      : "GOOGLE_SEARCH_AND_PARTNERS";
    const geoInput = input.geo_target_constants || input.location_ids || ["2356"];
    const payload = {
      language: optionalResourceName(input.language_constant || input.language_id || "1000", "languageConstants"),
      geoTargetConstants: arrayOfStrings(geoInput, "geo_target_constants", { max: 20 }).map((value) =>
        optionalResourceName(value, "geoTargetConstants")
      ),
      keywordPlanNetwork: network,
      includeAdultKeywords: Boolean(input.include_adult_keywords),
      pageSize: clampLimit(input.limit, 50, 10000)
    };
    if (keywords.length && pageUrl) payload.keywordAndUrlSeed = { keywords, url: pageUrl };
    else if (keywords.length) payload.keywordSeed = { keywords };
    else payload.urlSeed = { url: pageUrl };

    const result = await this.request("POST", `${this.baseUrl}/customers/${customerId}:generateKeywordIdeas`, {
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      payload
    });
    const ideas = Array.isArray(result.results) ? result.results.slice(0, clampLimit(input.limit, 50, 200)) : [];
    return { customer_id: customerId, count: ideas.length, results: ideas };
  }

  async suggestGeoTargets(input = {}) {
    const namesInput = input.location_names || (input.query ? [input.query] : []);
    const locationNames = arrayOfStrings(namesInput, "location_names", { required: true, max: 25 });
    const payload = {
      locale: String(input.locale || "en").trim(),
      countryCode: String(input.country_code || "IN").trim().toUpperCase(),
      locationNames: { names: locationNames }
    };
    return this.request("POST", `${this.baseUrl}/geoTargetConstants:suggest`, {
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      payload
    });
  }

  async listLanguageConstants(input = {}) {
    const customerId = cleanCustomerId(input.customer_id || this.defaultCustomerId);
    if (!customerId) throw new Error("customer_id is required");
    const limit = clampLimit(input.limit, 100, 10000);
    const where = input.name_contains
      ? `WHERE language_constant.name LIKE '%${escapeGaqlLike(input.name_contains)}%'`
      : "";
    const query = `
SELECT
  language_constant.resource_name,
  language_constant.id,
  language_constant.code,
  language_constant.name
FROM language_constant
${where}
ORDER BY language_constant.name
LIMIT ${limit}
`.trim();
    return this.searchStream({
      customerId,
      query,
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      maxRows: limit
    });
  }

  async createResponsiveSearchAd(input = {}) {
    const headlines = arrayOfStrings(input.headlines, "headlines", { required: true, max: 15 });
    const descriptions = arrayOfStrings(input.descriptions, "descriptions", { required: true, max: 4 });
    const finalUrls = arrayOfStrings(input.final_urls, "final_urls", { required: true, max: 10 });
    const status = validateAllowedEnum(input.status || "PAUSED", "status", ALLOWED_ENTITY_STATUSES);
    const adGroup = cleanResourceName(input.ad_group_resource_name);
    if (!adGroup) throw new Error("ad_group_resource_name is required");
    const adPayload = {
      finalUrls,
      responsiveSearchAd: {
        headlines: headlines.map((text) => ({ text })),
        descriptions: descriptions.map((text) => ({ text }))
      }
    };
    if (input.path1) adPayload.path1 = String(input.path1).trim();
    if (input.path2) adPayload.path2 = String(input.path2).trim();
    return this.mutate({
      customerId: input.customer_id,
      service: "adGroupAds",
      operations: [
        {
          create: {
            adGroup,
            status,
            ad: adPayload
          }
        }
      ],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async listAssets(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 50, 200);
    const whereParts = [];
    if (input.asset_type) whereParts.push(`asset.type = ${validateEnumLiteral(input.asset_type, "asset_type")}`);
    const query = `
SELECT
  asset.resource_name,
  asset.id,
  asset.name,
  asset.type,
  asset.text_asset.text,
  asset.callout_asset.callout_text,
  asset.sitelink_asset.link_text,
  asset.sitelink_asset.description1,
  asset.sitelink_asset.description2,
  asset.youtube_video_asset.youtube_video_id
FROM asset
${whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : ""}
ORDER BY asset.id DESC
LIMIT ${limit}
`.trim();
    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async createTextAsset(input = {}) {
    const text = String(input.text || "").trim();
    if (!text) throw new Error("text is required");
    const create = { textAsset: { text } };
    if (input.name) create.name = String(input.name).trim();
    return this.mutate({
      customerId: input.customer_id,
      service: "assets",
      operations: [{ create }],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async createSitelinkAsset(input = {}) {
    const linkText = String(input.link_text || "").trim();
    if (!linkText) throw new Error("link_text is required");
    const finalUrls = arrayOfStrings(input.final_urls, "final_urls", { required: true, max: 10 });
    const sitelinkAsset = {
      linkText,
      finalUrls
    };
    if (input.description1) sitelinkAsset.description1 = String(input.description1).trim();
    if (input.description2) sitelinkAsset.description2 = String(input.description2).trim();
    const create = { sitelinkAsset };
    if (input.name) create.name = String(input.name).trim();
    return this.mutate({
      customerId: input.customer_id,
      service: "assets",
      operations: [{ create }],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async linkAssetToCampaign(input = {}) {
    const campaignResourceName = cleanResourceName(input.campaign_resource_name);
    const assetResourceName = cleanResourceName(input.asset_resource_name);
    if (!campaignResourceName) throw new Error("campaign_resource_name is required");
    if (!assetResourceName) throw new Error("asset_resource_name is required");
    return this.mutate({
      customerId: input.customer_id,
      service: "campaignAssets",
      operations: [
        {
          create: {
            campaign: campaignResourceName,
            asset: assetResourceName,
            fieldType: validateEnumLiteral(input.field_type, "field_type"),
            status: validateAllowedEnum(input.status || "ENABLED", "status", ALLOWED_ENTITY_STATUSES)
          }
        }
      ],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async listUserLists(input = {}) {
    const customerId = cleanCustomerId(input.customer_id || this.defaultCustomerId);
    if (!customerId) throw new Error("customer_id is required");
    const limit = clampLimit(input.limit, 200, 10000);
    const query = `
SELECT
  user_list.resource_name,
  user_list.id,
  user_list.name,
  user_list.description,
  user_list.membership_status,
  user_list.size_for_display,
  user_list.size_for_search,
  user_list.eligible_for_search,
  user_list.eligible_for_display
FROM user_list
ORDER BY user_list.id DESC
LIMIT ${limit}
`.trim();
    return this.searchStream({
      customerId,
      query,
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      maxRows: limit
    });
  }

  async listAudiences(input = {}) {
    const customerId = cleanCustomerId(input.customer_id || this.defaultCustomerId);
    if (!customerId) throw new Error("customer_id is required");
    const limit = clampLimit(input.limit, 200, 10000);
    const query = `
SELECT
  audience.resource_name,
  audience.id,
  audience.name,
  audience.description,
  audience.status,
  audience.dimensions
FROM audience
ORDER BY audience.id DESC
LIMIT ${limit}
`.trim();
    return this.searchStream({
      customerId,
      query,
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      maxRows: limit
    });
  }

  async listRecommendations(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 50, 200);
    const whereParts = [];
    if (input.recommendation_type) {
      whereParts.push(`recommendation.type = ${validateEnumLiteral(input.recommendation_type, "recommendation_type")}`);
    }
    if (!input.include_dismissed) whereParts.push("recommendation.dismissed = FALSE");
    const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
    const query = `
SELECT
  recommendation.resource_name,
  recommendation.type,
  recommendation.dismissed
FROM recommendation
${where}
LIMIT ${limit}
`.trim();
    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async applyRecommendations(input = {}) {
    const names = arrayOfStrings(input.recommendation_resource_names, "recommendation_resource_names", {
      required: true,
      max: 100
    });
    const validateOnly = input.validate_only !== false;
    this.assertWriteAllowed(validateOnly);
    const customerId = cleanCustomerId(input.customer_id);
    if (!customerId) throw new Error("customer_id is required");
    return this.request("POST", `${this.baseUrl}/customers/${customerId}:applyRecommendation`, {
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      payload: {
        operations: names.map((resourceNameValue) => ({ resourceName: resourceNameValue })),
        partialFailure: Boolean(input.partial_failure),
        validateOnly
      }
    });
  }

  async listSharedNegativeKeywordLists(input = {}) {
    const customerId = cleanCustomerId(input.customer_id || this.defaultCustomerId);
    if (!customerId) throw new Error("customer_id is required");
    const limit = clampLimit(input.limit, 200, 10000);
    const query = `
SELECT
  shared_set.resource_name,
  shared_set.id,
  shared_set.name,
  shared_set.type,
  shared_set.status,
  shared_set.member_count
FROM shared_set
WHERE shared_set.type = NEGATIVE_KEYWORDS
ORDER BY shared_set.id DESC
LIMIT ${limit}
`.trim();
    return this.searchStream({
      customerId,
      query,
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      maxRows: limit
    });
  }

  async addSharedNegativeKeywords(input = {}) {
    const sharedSet = cleanResourceName(input.shared_set_resource_name);
    if (!sharedSet) throw new Error("shared_set_resource_name is required");
    const keywords = arrayOfStrings(input.keywords, "keywords", { required: true, max: 500 });
    const matchType = validateAllowedEnum(input.match_type || "BROAD", "match_type", ALLOWED_MATCH_TYPES);
    return this.mutate({
      customerId: input.customer_id,
      service: "sharedCriteria",
      operations: keywords.map((text) => ({
        create: {
          sharedSet,
          keyword: {
            text,
            matchType
          }
        }
      })),
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false,
      partialFailure: Boolean(input.partial_failure)
    });
  }

  async listPerformanceMaxAssetGroups(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 200, 10000);
    const whereParts = [
      this.dateClause(input.date_range, input.start_date, input.end_date),
      "campaign.advertising_channel_type = PERFORMANCE_MAX"
    ];
    if (input.campaign_id) whereParts.push(`campaign.id = ${cleanCustomerId(input.campaign_id)}`);
    const query = `
SELECT
  campaign.id,
  campaign.name,
  asset_group.resource_name,
  asset_group.id,
  asset_group.name,
  asset_group.status,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM asset_group
WHERE ${whereParts.join(" AND ")}
ORDER BY metrics.impressions DESC
LIMIT ${limit}
`.trim();
    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async listShoppingProductPerformance(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 300, 10000);
    const minImpressions = Math.max(0, Number(input.min_impressions || 0));
    const whereParts = [this.dateClause(input.date_range, input.start_date, input.end_date), `metrics.impressions >= ${minImpressions}`];
    if (input.campaign_id) whereParts.push(`campaign.id = ${cleanCustomerId(input.campaign_id)}`);
    const query = `
SELECT
  campaign.id,
  campaign.name,
  segments.product_item_id,
  segments.product_title,
  segments.product_brand,
  segments.product_type_l1,
  segments.product_type_l2,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM shopping_performance_view
WHERE ${whereParts.join(" AND ")}
ORDER BY metrics.impressions DESC
LIMIT ${limit}
`.trim();
    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async listConversionActions(input = {}) {
    const context = await this.reportingContext(input);
    const limit = clampLimit(input.limit, 100, 500);
    const where = input.include_removed ? "" : "WHERE conversion_action.status != REMOVED";
    const query = `
SELECT
  conversion_action.resource_name,
  conversion_action.id,
  conversion_action.name,
  conversion_action.status,
  conversion_action.type,
  conversion_action.category,
  conversion_action.origin,
  conversion_action.primary_for_goal,
  conversion_action.include_in_conversions_metric,
  conversion_action.value_settings.default_value
FROM conversion_action
${where}
ORDER BY conversion_action.id DESC
LIMIT ${limit}
`.trim();
    const result = await this.searchStream({
      customerId: context.effectiveCustomerId,
      query,
      loginCustomerId: context.loginCustomerId,
      maxRows: limit
    });
    return this.withContext(result, context);
  }

  async conversionTrackingDiagnostics(input = {}) {
    const customerId = cleanCustomerId(input.customer_id || this.defaultCustomerId);
    if (!customerId) throw new Error("customer_id is required");
    const loginCustomerId = cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId;
    const customerQuery = `
SELECT
  customer.id,
  customer.descriptive_name,
  customer.conversion_tracking_setting.conversion_tracking_id,
  customer.conversion_tracking_setting.cross_account_conversion_tracking_id,
  customer.conversion_tracking_setting.google_ads_conversion_customer
FROM customer
LIMIT 1
`.trim();
    const customerInfo = await this.searchStream({
      customerId,
      query: customerQuery,
      loginCustomerId,
      maxRows: 1
    });
    const actions = await this.listConversionActions({
      customer_id: customerId,
      include_removed: true,
      limit: 1000,
      login_customer_id: loginCustomerId,
      auto_resolve_manager: false
    });
    const statusCounts = {};
    const originCounts = {};
    const categoryCounts = {};
    for (const row of actions.rows || []) {
      const action = row.conversionAction || {};
      incrementCounter(statusCounts, action.status);
      incrementCounter(originCounts, action.origin);
      incrementCounter(categoryCounts, action.category);
    }
    return {
      customer: customerInfo.rows?.[0] || {},
      conversion_action_count: actions.row_count || 0,
      status_counts: statusCounts,
      origin_counts: originCounts,
      category_counts: categoryCounts,
      sample_actions: (actions.rows || []).slice(0, 50)
    };
  }

  async generateKeywordHistoricalMetrics(input = {}) {
    const customerId = cleanCustomerId(input.customer_id);
    if (!customerId) throw new Error("customer_id is required");
    const network = input.keyword_plan_network
      ? validateAllowedEnum(input.keyword_plan_network, "keyword_plan_network", ALLOWED_KEYWORD_PLAN_NETWORKS)
      : "GOOGLE_SEARCH_AND_PARTNERS";
    const geoInput = input.geo_target_constants || input.location_ids || ["2356"];
    const payload = {
      keywords: arrayOfStrings(input.keywords, "keywords", { required: true, max: 100 }),
      language: optionalResourceName(input.language_constant || input.language_id || "1000", "languageConstants"),
      geoTargetConstants: arrayOfStrings(geoInput, "geo_target_constants", { max: 20 }).map((value) =>
        optionalResourceName(value, "geoTargetConstants")
      ),
      keywordPlanNetwork: network,
      includeAdultKeywords: Boolean(input.include_adult_keywords)
    };
    return this.request("POST", `${this.baseUrl}/customers/${customerId}:generateKeywordHistoricalMetrics`, {
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      payload
    });
  }

  async bulkUpdateCampaignStatusAcrossAccounts(input = {}) {
    const accountIds = arrayOfStrings(input.account_ids, "account_ids", { required: true, max: 100 }).map(cleanCustomerId);
    const toStatus = validateAllowedEnum(input.to_status, "to_status", ALLOWED_ENTITY_STATUSES);
    const fromStatus = input.from_status ? validateAllowedEnum(input.from_status, "from_status", ALLOWED_ENTITY_STATUSES) : null;
    const limitPerAccount = clampLimit(input.limit_per_account, 100, 10000);
    const validateOnly = input.validate_only !== false;
    const loginCustomerId = cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId;
    const results = [];
    let totalTargetedCampaigns = 0;

    for (const accountId of accountIds) {
      if (!accountId) continue;
      const whereParts = [];
      if (input.campaign_name_contains) {
        whereParts.push(`campaign.name LIKE '%${escapeGaqlLike(input.campaign_name_contains)}%'`);
      }
      if (fromStatus) whereParts.push(`campaign.status = ${fromStatus}`);
      const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
      const query = `
SELECT
  campaign.resource_name,
  campaign.id,
  campaign.name,
  campaign.status
FROM campaign
${where}
LIMIT ${limitPerAccount}
`.trim();
      const campaigns = await this.searchStream({
        customerId: accountId,
        query,
        loginCustomerId,
        maxRows: limitPerAccount
      });
      const operations = (campaigns.rows || []).map((row) => ({
        update: {
          resourceName: row.campaign?.resourceName,
          status: toStatus
        },
        updateMask: "status"
      }));
      if (!operations.length) {
        results.push({ account_id: accountId, matched_campaigns: 0, mutate_result: null });
        continue;
      }
      totalTargetedCampaigns += operations.length;
      const mutateResult = await this.mutate({
        customerId: accountId,
        service: "campaigns",
        operations,
        loginCustomerId,
        partialFailure: true,
        validateOnly
      });
      results.push({ account_id: accountId, matched_campaigns: operations.length, mutate_result: mutateResult });
    }

    return {
      accounts_requested: accountIds.length,
      total_targeted_campaigns: totalTargetedCampaigns,
      validate_only: validateOnly,
      results
    };
  }

  async detectPerformanceAnomalies(input = {}) {
    const context = await this.reportingContext(input);
    const endRecent = addDays(new Date(), -1);
    const startRecent = addDays(endRecent, -6);
    const endPrevious = addDays(startRecent, -1);
    const startPrevious = addDays(endPrevious, -6);

    const windowMetrics = async (startDate, endDate) => {
      const query = `
SELECT
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.cost_micros,
  metrics.conversions,
  metrics.conversions_value
FROM customer
WHERE segments.date BETWEEN '${dateToYmd(startDate)}' AND '${dateToYmd(endDate)}'
LIMIT 1
`.trim();
      const raw = await this.searchStream({
        customerId: context.effectiveCustomerId,
        query,
        loginCustomerId: context.loginCustomerId,
        maxRows: 1
      });
      const metrics = raw.rows?.[0]?.metrics || {};
      return {
        impressions: Number(metrics.impressions || 0),
        clicks: Number(metrics.clicks || 0),
        ctr: Number(metrics.ctr || 0),
        cost_micros: Number(metrics.costMicros || 0),
        conversions: Number(metrics.conversions || 0),
        conversions_value: Number(metrics.conversionsValue || 0)
      };
    };

    const recent = await windowMetrics(startRecent, endRecent);
    const previous = await windowMetrics(startPrevious, endPrevious);
    const spendRatio = safeRatio(recent.cost_micros, previous.cost_micros);
    const conversionRatio = safeRatio(recent.conversions, previous.conversions);
    const ctrRatio = safeRatio(recent.ctr, previous.ctr);
    const spendSpikeRatio = Number(input.spend_spike_ratio || 1.5);
    const conversionDropRatio = Number(input.conversion_drop_ratio || 0.7);
    const ctrDropRatio = Number(input.ctr_drop_ratio || 0.8);
    const alerts = [];
    if (spendRatio !== null && spendRatio >= spendSpikeRatio) {
      alerts.push({ type: "SPEND_SPIKE", message: `Spend increased to ${spendRatio.toFixed(2)}x vs previous window.`, spend_ratio: spendRatio });
    }
    if (conversionRatio !== null && conversionRatio <= conversionDropRatio) {
      alerts.push({
        type: "CONVERSION_DROP",
        message: `Conversions dropped to ${conversionRatio.toFixed(2)}x vs previous window.`,
        conversion_ratio: conversionRatio
      });
    }
    if (ctrRatio !== null && ctrRatio <= ctrDropRatio) {
      alerts.push({ type: "CTR_DROP", message: `CTR dropped to ${ctrRatio.toFixed(2)}x vs previous window.`, ctr_ratio: ctrRatio });
    }

    return {
      requested_customer_id: context.requestedCustomerId,
      effective_customer_id: context.effectiveCustomerId,
      windows: {
        recent: { start: dateToYmd(startRecent), end: dateToYmd(endRecent) },
        previous: { start: dateToYmd(startPrevious), end: dateToYmd(endPrevious) }
      },
      recent_metrics: recent,
      previous_metrics: previous,
      ratios: {
        spend_ratio: spendRatio,
        conversion_ratio: conversionRatio,
        ctr_ratio: ctrRatio
      },
      alerts,
      ...(context.resolution ? { resolution: context.resolution } : {})
    };
  }

  async createCampaignBudget(input = {}) {
    const name = String(input.name || "").trim();
    if (!name) throw new Error("name is required");
    const amountMicros = Number(input.amount_micros || 0);
    if (amountMicros <= 0) throw new Error("amount_micros must be > 0");
    return this.mutate({
      customerId: input.customer_id,
      service: "campaignBudgets",
      operations: [
        {
          create: {
            name,
            amountMicros: String(Math.trunc(amountMicros)),
            deliveryMethod: validateEnumLiteral(input.delivery_method || "STANDARD", "delivery_method"),
            explicitlyShared: input.explicitly_shared !== false
          }
        }
      ],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async createSearchCampaign(input = {}) {
    const name = String(input.name || "").trim();
    const budget = cleanResourceName(input.campaign_budget_resource_name);
    if (!name) throw new Error("name is required");
    if (!budget) throw new Error("campaign_budget_resource_name is required");
    const create = {
      name,
      status: validateAllowedEnum(input.status || "PAUSED", "status", ALLOWED_ENTITY_STATUSES),
      advertisingChannelType: "SEARCH",
      campaignBudget: budget,
      manualCpc: {},
      networkSettings: {
        targetGoogleSearch: true,
        targetSearchNetwork: true,
        targetContentNetwork: false,
        targetPartnerSearchNetwork: false
      }
    };
    if (input.start_date) create.startDate = validateDate(input.start_date, "start_date");
    if (input.end_date) create.endDate = validateDate(input.end_date, "end_date");
    return this.mutate({
      customerId: input.customer_id,
      service: "campaigns",
      operations: [{ create }],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async createAdGroup(input = {}) {
    const campaign = cleanResourceName(input.campaign_resource_name);
    const name = String(input.name || "").trim();
    if (!campaign) throw new Error("campaign_resource_name is required");
    if (!name) throw new Error("name is required");
    const cpcBidMicros = Number(input.cpc_bid_micros || 1000000);
    return this.mutate({
      customerId: input.customer_id,
      service: "adGroups",
      operations: [
        {
          create: {
            campaign,
            name,
            status: validateAllowedEnum(input.status || "ENABLED", "status", ALLOWED_ENTITY_STATUSES),
            type: validateEnumLiteral(input.ad_group_type || "SEARCH_STANDARD", "ad_group_type"),
            cpcBidMicros: String(Math.trunc(cpcBidMicros))
          }
        }
      ],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async addKeywords(input = {}) {
    const adGroup = cleanResourceName(input.ad_group_resource_name);
    if (!adGroup) throw new Error("ad_group_resource_name is required");
    const keywords = arrayOfStrings(input.keywords, "keywords", { required: true, max: 1000 });
    const matchType = validateAllowedEnum(input.match_type || "BROAD", "match_type", ALLOWED_MATCH_TYPES);
    const status = validateAllowedEnum(input.status || "ENABLED", "status", ALLOWED_ENTITY_STATUSES);
    const negative = Boolean(input.negative);
    const operations = keywords.map((text) => {
      const create = {
        adGroup,
        status,
        negative,
        keyword: { text, matchType }
      };
      if (input.cpc_bid_micros !== undefined && input.cpc_bid_micros !== null && !negative) {
        create.cpcBidMicros = String(Math.trunc(Number(input.cpc_bid_micros)));
      }
      return { create };
    });
    return this.mutate({
      customerId: input.customer_id,
      service: "adGroupCriteria",
      operations,
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false,
      partialFailure: Boolean(input.partial_failure)
    });
  }

  async updateEntityStatus(input = {}) {
    const resourceType = String(input.resource_type || "").trim().toLowerCase();
    const serviceMap = {
      campaign: "campaigns",
      ad_group: "adGroups",
      ad_group_criterion: "adGroupCriteria",
      keyword: "adGroupCriteria",
      ad_group_ad: "adGroupAds",
      campaign_budget: "campaignBudgets"
    };
    const service = serviceMap[resourceType];
    if (!service) throw new Error(`resource_type must be one of ${Object.keys(serviceMap).sort().join(", ")}`);
    const resource = cleanResourceName(input.resource_name);
    if (!resource) throw new Error("resource_name is required");
    return this.mutate({
      customerId: input.customer_id,
      service,
      operations: [
        {
          update: {
            resourceName: resource,
            status: validateAllowedEnum(input.status, "status", ALLOWED_ENTITY_STATUSES)
          },
          updateMask: "status"
        }
      ],
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      validateOnly: input.validate_only !== false
    });
  }

  async mutateRaw(input = {}) {
    return this.mutate({
      customerId: input.customer_id,
      service: input.service,
      operations: input.operations,
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      partialFailure: Boolean(input.partial_failure),
      validateOnly: input.validate_only !== false,
      responseContentType: input.response_content_type || "MUTABLE_RESOURCE"
    });
  }

  async apiRequest(input = {}) {
    const method = String(input.method || "GET").trim().toUpperCase();
    if (!["GET", "POST"].includes(method)) {
      throw new Error("Read-only Google Ads API requests only allow GET or POST");
    }
    if (input.is_write) {
      throw new Error("google_ads_api_request is read-only in this MCP");
    }
    if (method === "POST" && !/(:searchStream|:search|:generateKeywordIdeas|:generateKeywordHistoricalMetrics|:suggest|customers:listAccessibleCustomers)$/i.test(input.path || "")) {
      throw new Error("POST is only allowed for read/reporting Google Ads endpoints");
    }
    const path = cleanPath(input.path);
    const url = `${this.baseUrl}/${path}`;
    const options = {
      loginCustomerId: cleanCustomerId(input.login_customer_id) || this.defaultLoginCustomerId,
      allowNoneLogin: true,
      params: input.params
    };
    if (input.payload) options.payload = input.payload;
    const response = await this.request(method, url, options);
    return { method, path, response };
  }
}

export const googleAdsApi = new GoogleAdsApi();
