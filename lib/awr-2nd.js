function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return String(value).trim();
}

function cleanString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function cleanInteger(value, fieldName) {
  const cleaned = cleanString(value);
  if (!cleaned) throw new Error(`${fieldName} is required`);
  if (!/^\d+$/.test(cleaned)) throw new Error(`${fieldName} must be a numeric ID`);
  return cleaned;
}

function clampLimit(value, fallback = 100, max = 5000) {
  return Math.max(1, Math.min(max, Number(value || fallback)));
}

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      cells.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function parseHtmlBreakCsv(rawText) {
  const normalized = String(rawText || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/\r/g, "")
    .trim();

  if (!normalized) return [];

  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) return [];

  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const row = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? "";
    });
    return row;
  });
}

class AwrSecondApi {
  constructor() {
    this.baseUrl = "https://api.awrcloud.com/v2/get.php";
  }

  get token() {
    return requireEnv("AWR_API_TOKEN");
  }

  async request(params = {}, responseType = "json") {
    const url = new URL(this.baseUrl);
    const merged = { ...params, token: this.token };

    Object.entries(merged).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`AWR API request failed (${response.status}): ${await response.text()}`);
    }

    if (responseType === "text") {
      return response.text();
    }

    return response.json();
  }

  getServerPolicy() {
    return {
      api_family: "Advanced Web Ranking API v2",
      endpoint: this.baseUrl,
      auth_env: ["AWR_API_TOKEN"],
      mode: "read-only",
      tools: [
        "awr_2nd_list_projects",
        "awr_2nd_get_project",
        "awr_2nd_get_project_dates",
        "awr_2nd_get_project_keywords"
      ]
    };
  }

  async listProjects(input = {}) {
    const payload = await this.request({ action: "projects" });
    const projects = Array.isArray(payload.projects) ? payload.projects : [];
    const limit = clampLimit(input.limit, projects.length || 100, projects.length || 5000);
    const query = cleanString(input.query).toLowerCase();

    const filtered = query
      ? projects.filter((project) => {
          const haystack = [
            project.name,
            project.id,
            project.main_website
          ]
            .map((value) => cleanString(value).toLowerCase())
            .join(" ");
          return haystack.includes(query);
        })
      : projects;

    return {
      total: filtered.length,
      projects: filtered.slice(0, limit)
    };
  }

  async getProject(input = {}) {
    const projectId = cleanInteger(input.project_id || input.projectId, "project_id");
    const payload = await this.request({ action: "projects" });
    const projects = Array.isArray(payload.projects) ? payload.projects : [];
    const project = projects.find((item) => cleanString(item.id) === projectId);

    if (!project) {
      throw new Error(`Project ${projectId} was not found in this AWR account`);
    }

    return project;
  }

  async getProjectDates(input = {}) {
    const projectId = cleanInteger(input.project_id || input.projectId, "project_id");
    const project = await this.getProject({ project_id: projectId });
    return this.request({
      action: "get_dates",
      project: cleanString(project.name)
    });
  }

  async getProjectKeywords(input = {}) {
    const projectId = cleanInteger(input.project_id || input.projectId, "project_id");
    const limit = clampLimit(input.limit, 100, 5000);
    const rows = parseHtmlBreakCsv(
      await this.request(
        {
          action: "get_keywords",
          projectId: projectId,
          mode: "plain"
        },
        "text"
      )
    );

    return {
      total: rows.length,
      keywords: rows.slice(0, limit)
    };
  }
}

export const awrSecondApi = new AwrSecondApi();
