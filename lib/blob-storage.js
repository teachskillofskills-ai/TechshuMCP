import { copy, del, head, list, put } from "@vercel/blob";
import { getBlobUrl, readBlobBase64 } from "./image-storage.js";

function requireBlobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("Missing required environment variable: BLOB_READ_WRITE_TOKEN");
  return token;
}

function cleanPathname(value) {
  const pathname = String(value || "").trim().replace(/^\/+/, "");
  if (!pathname) throw new Error("pathname is required");
  if (/^https?:\/\//i.test(pathname)) throw new Error("pathname must be a Blob pathname, not a URL");
  if (pathname.includes("..")) throw new Error("pathname must not contain '..'");
  return pathname;
}

function cleanUrlOrPathname(value) {
  const cleaned = String(value || "").trim();
  if (!cleaned) throw new Error("url_or_pathname is required");
  if (!/^https?:\/\//i.test(cleaned) && cleaned.includes("..")) {
    throw new Error("pathname must not contain '..'");
  }
  return cleaned.replace(/^\/+/, "");
}

function putOptions(input = {}) {
  return {
    access: "public",
    allowOverwrite: Boolean(input.allow_overwrite),
    addRandomSuffix: input.add_random_suffix !== undefined ? Boolean(input.add_random_suffix) : false,
    contentType: input.content_type || undefined,
    cacheControlMaxAge:
      input.cache_control_max_age === undefined ? undefined : Math.max(0, Number(input.cache_control_max_age)),
    token: requireBlobToken()
  };
}

export const blobStorageApi = {
  getServerPolicy() {
    return {
      store: "Vercel Blob",
      token_configured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      public_access: true,
      default_prefix: "monarch-images/"
    };
  },

  async list(input = {}) {
    const response = await list({
      prefix: input.prefix || undefined,
      cursor: input.cursor || undefined,
      limit: Math.max(1, Math.min(Number(input.limit || 100), 1000)),
      mode: input.mode || "expanded",
      token: requireBlobToken()
    });

    return {
      blobs: (response.blobs || []).map((blob) => ({
        pathname: blob.pathname,
        url: blob.url,
        download_url: blob.downloadUrl || blob.url,
        content_type: blob.contentType,
        size: blob.size,
        uploaded_at: blob.uploadedAt
      })),
      folders: response.folders || [],
      cursor: response.cursor || null,
      has_more: Boolean(response.hasMore)
    };
  },

  async head(input = {}) {
    const metadata = await head(cleanUrlOrPathname(input.url_or_pathname), { token: requireBlobToken() });
    return {
      pathname: metadata.pathname,
      url: metadata.url,
      download_url: metadata.downloadUrl || metadata.url,
      content_type: metadata.contentType,
      size: metadata.size,
      uploaded_at: metadata.uploadedAt
    };
  },

  async readText(input = {}) {
    const url = await getBlobUrl(cleanUrlOrPathname(input.url_or_pathname));
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Blob fetch failed (${response.status}): ${await response.text()}`);
    return {
      url,
      content_type: response.headers.get("content-type") || "text/plain",
      text: await response.text()
    };
  },

  async readBase64(input = {}) {
    return readBlobBase64(cleanUrlOrPathname(input.url_or_pathname));
  },

  async writeText(input = {}) {
    const pathname = cleanPathname(input.pathname);
    const blob = await put(pathname, String(input.text ?? ""), putOptions({ content_type: "text/plain", ...input }));
    return { pathname: blob.pathname, url: blob.url, download_url: blob.downloadUrl || blob.url };
  },

  async writeJson(input = {}) {
    const pathname = cleanPathname(input.pathname);
    const text = JSON.stringify(input.data ?? null, null, input.pretty === false ? 0 : 2);
    const blob = await put(pathname, text, putOptions({ content_type: "application/json", ...input }));
    return { pathname: blob.pathname, url: blob.url, download_url: blob.downloadUrl || blob.url };
  },

  async writeBase64(input = {}) {
    const pathname = cleanPathname(input.pathname);
    if (!input.data_base64) throw new Error("data_base64 is required");
    const body = Buffer.from(String(input.data_base64).replace(/^data:[^;]+;base64,/, ""), "base64");
    const blob = await put(pathname, body, putOptions(input));
    return {
      pathname: blob.pathname,
      url: blob.url,
      download_url: blob.downloadUrl || blob.url,
      content_type: input.content_type,
      size: body.length
    };
  },

  async copy(input = {}) {
    const from = cleanUrlOrPathname(input.from_url_or_pathname);
    const to = cleanPathname(input.to_pathname);
    const blob = await copy(from, to, {
      access: "public",
      allowOverwrite: Boolean(input.allow_overwrite),
      addRandomSuffix: Boolean(input.add_random_suffix),
      contentType: input.content_type || undefined,
      token: requireBlobToken()
    });
    return { pathname: blob.pathname, url: blob.url, download_url: blob.downloadUrl || blob.url };
  },

  async rename(input = {}) {
    const copied = await this.copy({
      from_url_or_pathname: input.from_url_or_pathname,
      to_pathname: input.to_pathname,
      allow_overwrite: input.allow_overwrite
    });
    await del(cleanUrlOrPathname(input.from_url_or_pathname), { token: requireBlobToken() });
    return copied;
  },

  async delete(input = {}) {
    const target = cleanUrlOrPathname(input.url_or_pathname);
    await del(target, { token: requireBlobToken() });
    return { ok: true, deleted: target };
  }
};
