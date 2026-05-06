import { blobStorageApi } from "./blob-storage.js";

export const BLOB_STORAGE_TOOL_DEFS = [
  {
    name: "blob_storage_get_server_policy",
    description: "Describe the Blob storage MCP configuration, token requirements, and supported operations.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "blob_storage_list",
    description: "List files or folders in the Vercel Blob store. Use mode 'folded' to return folder prefixes.",
    inputSchema: {
      type: "object",
      properties: {
        prefix: { type: "string" },
        cursor: { type: "string" },
        limit: { type: "number" },
        mode: { type: "string", enum: ["expanded", "folded"] }
      }
    }
  },
  {
    name: "blob_storage_head",
    description: "Get metadata for a blob by url or pathname.",
    inputSchema: {
      type: "object",
      properties: { url_or_pathname: { type: "string" } },
      required: ["url_or_pathname"]
    }
  },
  {
    name: "blob_storage_read_text",
    description: "Read a text or JSON blob and return its content.",
    inputSchema: {
      type: "object",
      properties: { url_or_pathname: { type: "string" } },
      required: ["url_or_pathname"]
    }
  },
  {
    name: "blob_storage_read_base64",
    description: "Read any blob and return its bytes as base64 plus metadata.",
    inputSchema: {
      type: "object",
      properties: { url_or_pathname: { type: "string" } },
      required: ["url_or_pathname"]
    }
  },
  {
    name: "blob_storage_write_text",
    description: "Create or overwrite a text blob at a pathname.",
    inputSchema: {
      type: "object",
      properties: {
        pathname: { type: "string" },
        text: { type: "string" },
        content_type: { type: "string" },
        allow_overwrite: { type: "boolean" },
        add_random_suffix: { type: "boolean" },
        cache_control_max_age: { type: "number" }
      },
      required: ["pathname", "text"]
    }
  },
  {
    name: "blob_storage_write_json",
    description: "Create or overwrite a JSON blob at a pathname.",
    inputSchema: {
      type: "object",
      properties: {
        pathname: { type: "string" },
        data: {},
        pretty: { type: "boolean" },
        allow_overwrite: { type: "boolean" },
        add_random_suffix: { type: "boolean" },
        cache_control_max_age: { type: "number" }
      },
      required: ["pathname", "data"]
    }
  },
  {
    name: "blob_storage_write_base64",
    description: "Create or overwrite a binary blob from base64-encoded data.",
    inputSchema: {
      type: "object",
      properties: {
        pathname: { type: "string" },
        data_base64: { type: "string" },
        content_type: { type: "string" },
        allow_overwrite: { type: "boolean" },
        add_random_suffix: { type: "boolean" },
        cache_control_max_age: { type: "number" }
      },
      required: ["pathname", "data_base64", "content_type"]
    }
  },
  {
    name: "blob_storage_copy",
    description: "Copy a blob to a new pathname in the same store.",
    inputSchema: {
      type: "object",
      properties: {
        from_url_or_pathname: { type: "string" },
        to_pathname: { type: "string" },
        content_type: { type: "string" },
        add_random_suffix: { type: "boolean" },
        allow_overwrite: { type: "boolean" }
      },
      required: ["from_url_or_pathname", "to_pathname"]
    }
  },
  {
    name: "blob_storage_rename",
    description: "Rename a blob by copying it to a new pathname and deleting the original.",
    inputSchema: {
      type: "object",
      properties: {
        from_url_or_pathname: { type: "string" },
        to_pathname: { type: "string" },
        allow_overwrite: { type: "boolean" }
      },
      required: ["from_url_or_pathname", "to_pathname"]
    }
  },
  {
    name: "blob_storage_delete",
    description: "Delete a blob by url or pathname.",
    inputSchema: {
      type: "object",
      properties: { url_or_pathname: { type: "string" } },
      required: ["url_or_pathname"]
    }
  }
];

export const BLOB_STORAGE_TOOL_HANDLERS = {
  blob_storage_get_server_policy: (args) => blobStorageApi.getServerPolicy(args),
  blob_storage_list: (args) => blobStorageApi.list(args),
  blob_storage_head: (args) => blobStorageApi.head(args),
  blob_storage_read_text: (args) => blobStorageApi.readText(args),
  blob_storage_read_base64: (args) => blobStorageApi.readBase64(args),
  blob_storage_write_text: (args) => blobStorageApi.writeText(args),
  blob_storage_write_json: (args) => blobStorageApi.writeJson(args),
  blob_storage_write_base64: (args) => blobStorageApi.writeBase64(args),
  blob_storage_copy: (args) => blobStorageApi.copy(args),
  blob_storage_rename: (args) => blobStorageApi.rename(args),
  blob_storage_delete: (args) => blobStorageApi.delete(args)
};
