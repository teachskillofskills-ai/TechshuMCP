import { storeVideoFromUrl } from "./video-storage.js";

const WAVESPEED_BASE_URL = "https://api.wavespeed.ai/api/v3";
const DEFAULT_MODEL = "alibaba/happyhorse-1.0/text-to-video";

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return String(value).trim();
}

function requireWaveSpeedApiKey() {
  return requireEnv("WAVESPEED_API_KEY");
}

function makeHeaders() {
  return {
    Authorization: `Bearer ${requireWaveSpeedApiKey()}`,
    "Content-Type": "application/json"
  };
}

function normalizeStatus(status) {
  return String(status || "").trim().toLowerCase() || "unknown";
}

export const FAL_VIDEO_TOOL_DEFS = [
  {
    name: "fal_video_generate",
    description: "Submit a video generation request to WaveSpeedAI. Returns a request ID.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "The video description." },
        model: { type: "string", description: "Optional model. Defaults to alibaba/happyhorse-1.0/text-to-video." },
        aspect_ratio: { type: "string", description: "Optional aspect ratio (e.g. 16:9, 9:16). Converted to the model's size field." },
        duration: { type: "string", description: "Optional duration hint if supported by the selected model." }
      },
      required: ["prompt"]
    }
  },
  {
    name: "fal_video_status",
    description: "Check the status of a WaveSpeedAI video generation job. If completed, stores in Vercel Blob.",
    inputSchema: {
      type: "object",
      properties: {
        request_id: { type: "string", description: "The ID of the WaveSpeedAI generation request." },
        prompt: { type: "string", description: "The original prompt." },
        model: { type: "string", description: "The model used." }
      },
      required: ["request_id"]
    }
  }
];

export const falVideoApi = {
  async generate(input = {}) {
    const prompt = String(input.prompt || "").trim();
    if (!prompt) throw new Error("prompt is required");
    const model = String(input.model || DEFAULT_MODEL).trim();
    const aspectRatio = String(input.aspect_ratio || "16:9").trim();
    const size = aspectRatio === "9:16" ? "720*1280" : "1280*720";

    const requestBody = {
      prompt,
      size
    };

    if (input.duration) requestBody.duration = input.duration;

    const response = await fetch(`${WAVESPEED_BASE_URL}/${model}`, {
      method: "POST",
      headers: makeHeaders(),
      body: JSON.stringify(requestBody)
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(`WaveSpeedAI generation failed (${response.status}): ${JSON.stringify(payload)}`);
    }

    return {
      request_id: payload?.data?.id,
      status: normalizeStatus(payload?.data?.status || "processing"),
      model,
      prompt,
      raw: payload
    };
  },

  async getStatus(input = {}) {
    const requestId = String(input.request_id || "").trim();
    if (!requestId) throw new Error("request_id is required");
    const model = String(input.model || DEFAULT_MODEL).trim();

    const response = await fetch(`${WAVESPEED_BASE_URL}/predictions/${requestId}`, {
      headers: {
        Authorization: `Bearer ${requireWaveSpeedApiKey()}`
      }
    });

    const status = await response.json();
    if (!response.ok) {
      throw new Error(`WaveSpeedAI status check failed (${response.status}): ${JSON.stringify(status)}`);
    }

    const task = status?.data || {};
    const normalizedStatus = normalizeStatus(task.status);

    if (normalizedStatus === "completed") {
      const videoUrl = Array.isArray(task.outputs) ? task.outputs[0] : undefined;

      if (videoUrl) {
        const stored = await storeVideoFromUrl({
          url: videoUrl,
          prompt: input.prompt || "wavespeed-generated-video"
        });

        return {
          request_id: requestId,
          status: "completed",
          model,
          video_url: videoUrl,
          stored_video: stored,
          stored: true,
          timings: task.timings || {},
          raw: status
        };
      }
    }

    return {
      request_id: requestId,
      status: normalizedStatus,
      model,
      outputs: task.outputs || [],
      timings: task.timings || {},
      raw: status
    };
  }
};

export const FAL_VIDEO_TOOL_HANDLERS = {
  fal_video_generate: (args) => falVideoApi.generate(args),
  fal_video_status: (args) => falVideoApi.getStatus(args)
};
