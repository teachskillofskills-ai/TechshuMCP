import { listImages } from "../lib/image-storage.js";

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderHtml(items) {
  const cards = items
    .map(
      (item) => `
        <a class="card" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">
          <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.pathname)}" loading="lazy" />
          <strong>${escapeHtml(item.pathname.split("/").pop())}</strong>
          <span>${escapeHtml(item.uploaded_at || "")}</span>
        </a>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Monarch Image Library</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 32px;
        color: #1e1919;
        background: #f7f5f2;
        font-family: Inter, Arial, system-ui, sans-serif;
      }
      header {
        display: flex;
        justify-content: space-between;
        gap: 24px;
        align-items: center;
        margin-bottom: 32px;
      }
      h1 {
        margin: 0;
        font-size: clamp(34px, 7vw, 76px);
        line-height: 0.95;
        letter-spacing: 0;
      }
      a { color: inherit; }
      .button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 44px;
        padding: 0 18px;
        background: #0061ff;
        color: #fff;
        text-decoration: none;
        font-weight: 700;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
        gap: 16px;
      }
      .card {
        display: block;
        background: #fff;
        border: 1px solid #d8d3ce;
        text-decoration: none;
      }
      img {
        width: 100%;
        aspect-ratio: 1;
        object-fit: cover;
        border-bottom: 1px solid #d8d3ce;
      }
      strong, span {
        display: block;
        padding: 12px 14px 0;
        overflow-wrap: anywhere;
      }
      span {
        padding-bottom: 14px;
        color: #6a625c;
        font-size: 13px;
      }
      @media (max-width: 640px) {
        body { padding: 20px; }
        header { align-items: flex-start; flex-direction: column; }
        .button { width: 100%; }
      }
    </style>
  </head>
  <body>
    <header>
      <h1>Monarch Image Library</h1>
      <a class="button" href="/api/image-library">JSON</a>
    </header>
    <main class="grid">${cards || "<p>No images found.</p>"}</main>
  </body>
</html>`;
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const result = await listImages({
      prefix: req.query?.prefix || "monarch-images/",
      cursor: req.query?.cursor,
      limit: req.query?.limit || 100
    });

    const wantsHtml =
      req.query?.view === "html" ||
      req.query?.format === "html" ||
      String(req.headers.accept || "").includes("text/html");

    if (wantsHtml) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.status(200).send(renderHtml(result.items));
      return;
    }

    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Image library failed" });
  }
}
