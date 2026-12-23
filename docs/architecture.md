# Architecture

## Request flow

The Worker handles requests before static assets (`assets.runWorkerFirst: true`). It serves the Vue application at `/admin`, handles entry operations under `/api/entries`, and resolves single-segment short names from KV. Link entries return a temporary redirect. Text entries return a plain-text response.

The shared entry module defines the input shape and limits used by the UI and Worker. The Worker repeats validation before writing to KV.

Input normalization lives in `src/lib/entries.ts`. Link detection uses the standard `URL` API (`http:`/`https:` protocol check, no regex); any other value is plain text. Short names are optional: when omitted the Worker generates an 8-character lowercase alphanumeric slug (rejection-sampled Web Crypto randomness) and retries up to five times if KV already contains that key.

Entries may carry an optional `expiresAt` ISO timestamp. `isExpired()` is checked when listing, editing and resolving a short link; expired entries return 404 and are deleted from KV lazily on access. Validation rejects invalid or past expiration times.

While developing, Vite module URLs (`/src/*`, `/@*`, `/node_modules/*`) are forwarded to the assets binding, because the Worker runs first for every request; these paths do not exist in production and return 404 there.

## Storage

KV stores one JSON record per short name with creation and update timestamps. Listing is paginated. KV's eventual consistency means a recent write can take time to appear elsewhere. Concurrent edits use last-write-wins behavior. Name checks and writes are separate operations.

## Authentication status

No authentication is implemented. The admin page, API and short links are public. Add authentication before exposing the Worker publicly if entries are sensitive.

## Configuration and deployment

`cloudflare.config.ts` declares the KV and assets bindings. `cf` is the project CLI; there is no Wrangler configuration. Run `npm run check` before deploying with `cf deploy`.
