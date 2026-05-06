import { getBlobUrl } from "../lib/image-storage.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const body = typeof req.body === "string" && req.body ? JSON.parse(req.body) : req.body || {};
    const target = req.query?.url || req.query?.pathname || body.url || body.pathname || body.url_or_pathname;

    if (!target) {
      res.status(200).json({
        name: "project-monarch-blob-download",
        usage: "/api/blob-download?pathname=monarch-images/..."
      });
      return;
    }

    const url = await getBlobUrl(target);
    const response = await fetch(url);
    if (!response.ok) {
      res.status(response.status).send(await response.text());
      return;
    }

    const filename = String(target).split("/").pop() || "blob";
    const buffer = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", response.headers.get("content-type") || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${filename.replace(/"/g, "")}"`);
    res.status(200).send(buffer);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Blob download failed" });
  }
}
