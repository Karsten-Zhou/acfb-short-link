# Link Desk

A Vue and Cloudflare Workers short-link workspace. The admin page creates, edits, copies and deletes entries. A short URL redirects to its saved HTTP or HTTPS destination, or returns its saved text as a plain-text response.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Karsten-Zhou/acfb-short-link)

## Status

No authentication is implemented. The admin page, APIs and short links are publicly accessible to anyone who can reach the Worker. Do not deploy it publicly if the entries are sensitive.

## Local development

Use Node.js 22.19 or newer and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. The root redirects to `/admin`. The Cloudflare Vite plugin runs the Worker and emulates KV locally.

The toolchain is [Vite+](https://viteplus.dev) (`vite-plus`), which provides dev, build, tests, linting (Oxlint), formatting (Oxfmt) and TypeScript type-checking (tsrs):

```sh
npm test          # vp test (Vitest)
npm run lint      # vp lint (Oxlint, type-aware)
npm run format    # vp fmt (Oxfmt)
npm run build     # vp build
npm run check     # vp check (format + lint + type-check)
npm run deploy    # vp check && vp test && cf deploy
```

`vp check` is the single static-check command: it verifies formatting, lint and TypeScript types via `lint.options.typeAware` and `lint.options.typeCheck` in `vite.config.ts`. `vp fmt` rewrites files in place. Deploy runs the checks, tests, then `cf deploy` (which builds the Worker and assets).

## Entries

- There is a single value field; the entry type is detected automatically. A valid full `http://` or `https://` URL (checked with the standard `URL` API, trimmed, up to 2,048 characters) is saved as a link and redirects visitors. Any other non-empty value — including other URL schemes such as `ftp://` — is saved as plain text, preserved as entered, up to 16 KiB of UTF-8.
- Short names are optional. Leave the field empty and the Worker generates an 8-character lowercase alphanumeric name using Web Crypto, retrying if the name already exists in KV. Explicit names must be 3–48 lowercase letters, digits or hyphens, begin and end with a letter or digit; `admin` and `api` are reserved.
- Short names cannot be changed after creation. Editing re-detects link vs text from the value.
- Entries can optionally expire. Choose a preset (1 hour, 1 day, 3 days, 1 week or 30 days) or pick a date (expires at the end of that day) in the form, or send an ISO 8601 `expiresAt` timestamp through the API. Expiration must be in the future; an expired entry returns 404 at its short link, disappears from the list and is deleted lazily. Leave it as Never or send `expiresAt: null` for an entry that never expires.
- API: `POST /api/entries` and `PUT /api/entries/:slug` accept `{ "value": "...", "slug": "...", "expiresAt": "..." }` (slug and expiresAt optional). Stored records keep `slug`, `kind`, `value`, optional `expiresAt`, `createdAt` and `updatedAt`.
- The Worker validates entries and limits request bodies. Text responses use `text/plain; charset=utf-8`.
- Search filters the entries currently loaded. Use **Load more** to fetch subsequent pages.

## Storage and configuration

Each entry is stored under its own key in Workers KV. The local emulator persists development data under the ignored `.cloudflare/` directory. The binding omits a namespace ID so `cf deploy` can provision the namespace automatically.

KV is eventually consistent. Updates and deletes may take time to appear in other locations, and simultaneous writes can overwrite each other. The duplicate-name check is not atomic.

The Cloudflare configuration uses the `cf` CLI and the Vite plugin. Run `npm run check` before deploying with `cf deploy`; no extra configuration is required.

See [architecture notes](docs/architecture.md) for request flow and implementation details.
