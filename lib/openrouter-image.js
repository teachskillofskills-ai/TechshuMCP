import { storeImageFromBase64 } from "./image-storage.js";

const DEFAULT_MODEL = "google/gemini-2.5-flash-image";

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return String(value).trim();
}

function firstTextFromMessage(message) {
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part?.type === "text") return part.text || "";
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function collectDataUrls(value, output = []) {
  if (!value) return output;
  if (typeof value === "string") {
    if (value.startsWith("data:image/")) output.push(value);
    return output;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectDataUrls(item, output);
    return output;
  }
  if (typeof value === "object") {
    for (const item of Object.values(value)) collectDataUrls(item, output);
  }
  return output;
}

function parseDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(String(dataUrl || ""));
  if (!match) throw new Error("Image response was not a base64 data URL");
  return { mimeType: match[1], dataBase64: match[2] };
}

function promptWithOptions(input) {
  const prompt = String(input.prompt || "").trim();
  if (!prompt) throw new Error("prompt is required");
  const extras = [];
  if (input.aspect_ratio) extras.push(`Aspect ratio: ${input.aspect_ratio}`);
  if (input.image_size) extras.push(`Image size: ${input.image_size}`);
  return extras.length ? `${prompt}\n\n${extras.join("\n")}` : prompt;
}

export const OPENROUTER_IMAGE_TOOL_DEFS = [
  {
    name: "openrouter_image_get_server_policy",
    description: "Get current OpenRouter image MCP configuration and auth requirements.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "openrouter_image_generate",
    description:
      "Generate an image from a prompt using OpenRouter and the google/gemini-2.5-flash-image model, store it in Vercel Blob, and return the image URL.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "The image prompt to send to OpenRouter." },
        model: {
          type: "string",
          description: "Optional OpenRouter image model. Defaults to google/gemini-2.5-flash-image."
        },
        aspect_ratio: { type: "string", description: "Optional aspect ratio like 1:1, 16:9, 9:16, 4:5." },
        image_size: { type: "string", description: "Optional image size like 1K, 2K, or 4K if supported." },
        store: { type: "boolean", description: "Store the generated image in Vercel Blob. Defaults to true." },
        pathname: { type: "string", description: "Optional Blob pathname. A timestamped monarch-images path is used by default." }
      },
      required: ["prompt"]
    }
  }
];

export const openrouterImageApi = {
  getServerPolicy() {
    return {
      provider: "OpenRouter",
      default_model: DEFAULT_MODEL,
      openrouter_key_configured: Boolean(process.env.OPENROUTER_API_KEY),
      gemini_key_configured: Boolean(process.env.GEMINI_API_KEY),
      blob_token_configured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      default_storage_prefix: "monarch-images/"
    };
  },

  async generate(input = {}) {
    const prompt = String(input.prompt || "").trim();
    if (!prompt) throw new Error("prompt is required");
    const model = String(input.model || DEFAULT_MODEL).trim();

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${requireEnv("OPENROUTER_API_KEY")}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.OPENROUTER_SITE_URL || "https://project-bipgv.vercel.app",
        "X-Title": process.env.OPENROUTER_APP_NAME || "Project Monarch Image MCP"
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: promptWithOptions(input) }]
      })
    });

    const payloadText = await response.text();
    let payload;
    try {
      payload = JSON.parse(payloadText);
    } catch {
      payload = { raw: payloadText };
    }

    if (!response.ok) {
      throw new Error(`OpenRouter image generation failed (${response.status}): ${payloadText}`);
    }

    const choice = payload?.choices?.[0] || {};
    const message = choice.message || {};
    const dataUrl = collectDataUrls(message)[0] || collectDataUrls(payload)[0];
    if (!dataUrl) {
      return {
        model,
        prompt,
        stored: false,
        text: firstTextFromMessage(message),
        warning: "OpenRouter response did not include an inline base64 image.",
        response: payload
      };
    }

    const image = parseDataUrl(dataUrl);
    const stored = input.store === false
      ? null
      : await storeImageFromBase64({
          dataBase64: image.dataBase64,
          mimeType: image.mimeType,
          prompt,
          pathname: input.pathname
        });

    return {
      model,
      prompt,
      stored: Boolean(stored),
      image: {
        mime_type: image.mimeType,
        data_base64: image.dataBase64
      },
      stored_image: stored,
      text: firstTextFromMessage(message)
    };
  }
};

export const OPENROUTER_IMAGE_TOOL_HANDLERS = {
  openrouter_image_get_server_policy: (args) => openrouterImageApi.getServerPolicy(args),
  openrouter_image_generate: (args) => openrouterImageApi.generate(args)
};
