# SyncMaster MCP

SyncMaster MCP is a deploy-ready hub of read-only and utility MCP endpoints for marketing, analytics, SEO, storage, and image workflows. It is designed to be deployed on Vercel and then connected to Claude, ChatGPT, or any MCP-capable client.

## Included MCPs

- `api/mcp` - Google Ads MCP
- `api/ga4-mcp` - Google Analytics 4 MCP
- `api/search-console-mcp` - Google Search Console MCP
- `api/keyword-volume-mcp` - Google Ads Keyword Volume MCP
- `api/awr-1st-mcp` - AWR account 1 MCP
- `api/awr-2nd-mcp` - AWR account 2 MCP
- `api/meta-ads-mcp` - Meta Ads MCP
- `api/blob-storage-mcp` - Vercel Blob MCP
- `api/gemini-image-mcp` - Gemini image MCP
- `api/openrouter-image-mcp` - OpenRouter image MCP

## Tech Stack

- Node.js
- Vercel Serverless Functions
- Google Ads API
- Google Analytics Admin/Data APIs
- Google Search Console API
- Advanced Web Ranking API
- Meta Ads API
- Vercel Blob

## Project Structure

```text
api/   MCP endpoint handlers
lib/   Provider logic and API clients
```

## Deploy

1. Clone this repo.
2. Install dependencies.

```bash
npm install
```

3. Add the required environment variables in your hosting platform.
4. Deploy to Vercel.

```bash
npx vercel
```

For production:

```bash
npx vercel --prod
```

## Required Environment Variables

### Google MCPs

These power Google Ads, GA4, Search Console, and Keyword Volume.

```text
GOOGLE_OAUTH_CLIENT_ID
GOOGLE_OAUTH_CLIENT_SECRET
GOOGLE_OAUTH_REFRESH_TOKEN
GOOGLE_ADS_DEVELOPER_TOKEN
GOOGLE_ADS_LOGIN_CUSTOMER_ID
GOOGLE_ADS_DEFAULT_CUSTOMER_ID
```

### AWR MCPs

```text
AWR_1ST_API_TOKEN
AWR_API_TOKEN
```

### Meta MCP

```text
META_ACCESS_TOKEN
META_GRAPH_API_VERSION
META_ADS_WRITE_ENABLED
```

### Image MCPs

```text
GEMINI_API_KEY
OPENROUTER_API_KEY
```

### Blob MCP

```text
BLOB_READ_WRITE_TOKEN
```

## Google OAuth Setup

The Google-based MCPs require a valid refresh token.

1. Create a Google Cloud OAuth client.
2. Enable the Google Ads, Analytics, Search Console, and any other required Google APIs.
3. Complete a Google OAuth login flow using your own helper app or OAuth flow.
4. Save the resulting refresh token as `GOOGLE_OAUTH_REFRESH_TOKEN`.

Recommended scopes:

```text
https://www.googleapis.com/auth/adwords
https://www.googleapis.com/auth/analytics.readonly
https://www.googleapis.com/auth/webmasters.readonly
```

## Local Testing

Each endpoint supports:

- `GET` for a simple status response
- `POST` for MCP JSON-RPC requests

Example:

```bash
curl -X POST https://your-deployment.vercel.app/api/keyword-volume-mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "keyword_volume_lookup",
      "arguments": {
        "keywords": ["seo agency"]
      }
    }
  }'
```

## Notes

- Do not commit local `.env` files, refresh tokens, or `.vercel` project links.
- Google refresh tokens can expire or be revoked; if that happens, generate a new one and update the deployment env.
- This repo is intended to be portable, so provider credentials should always be injected through environment variables.
