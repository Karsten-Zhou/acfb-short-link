import {
  generateSlug,
  isExpired,
  normalizeEntry,
  parseEntryInput,
  SLUG_PATTERN,
  type Entry,
} from "../src/lib/entries.ts";

interface EntryStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string; limit: number; cursor?: string }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}

interface Env {
  ENTRIES: EntryStore;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const PREFIX = "entry:";
const MAX_BODY_BYTES = 100 * 1024;
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const error = (message: string, status: number, field?: string) =>
  json({ error: message, ...(field ? { field } : {}) }, status);

async function readInput(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Empty request");
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new Error("Request is too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function findAvailableSlug(env: Env): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateSlug();
    if (!(await env.ENTRIES.get(PREFIX + candidate))) return candidate;
  }
  return null;
}

async function api(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/api/entries" && request.method === "GET") {
    const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
    const page = await env.ENTRIES.list({ prefix: PREFIX, limit: 50, cursor });
    const entries = (
      await Promise.all(
        page.keys.map(async ({ name }) => {
          const raw = await env.ENTRIES.get(name);
          if (!raw) return null;
          const entry = JSON.parse(raw) as Entry;
          if (isExpired(entry)) {
            await env.ENTRIES.delete(name);
            return null;
          }
          return entry;
        }),
      )
    ).filter((entry): entry is Entry => entry !== null);
    return json({ entries, cursor: page.list_complete ? null : page.cursor });
  }
  const match = /^\/api\/entries\/([^/]+)$/.exec(path);
  const pathSlug = match?.[1];
  const isCreate = path === "/api/entries" && request.method === "POST";
  const isUpdate = Boolean(pathSlug) && request.method === "PUT";
  if (isCreate || isUpdate) {
    let raw: unknown;
    try {
      raw = await readInput(request);
    } catch (cause) {
      return error(
        cause instanceof Error && cause.message === "Request is too large"
          ? cause.message
          : "Invalid JSON request.",
        400,
      );
    }
    const input = parseEntryInput(raw);
    if (!input) return error("Invalid entry.", 400);
    if (
      isUpdate &&
      input.slug !== undefined &&
      input.slug.trim() !== "" &&
      input.slug.trim() !== pathSlug
    ) {
      return error("Short names can’t be changed.", 400, "slug");
    }
    const normalized = normalizeEntry({
      slug: isUpdate ? pathSlug : input.slug,
      value: input.value,
      expiresAt: input.expiresAt,
    });
    if (!normalized.ok) return error(normalized.error, 400, normalized.field);
    const { kind, value, expiresAt } = normalized.entry;
    const expiry = expiresAt ? { expiresAt } : {};
    const now = new Date().toISOString();

    if (isCreate) {
      let slug = normalized.entry.slug;
      if (slug) {
        if (await env.ENTRIES.get(PREFIX + slug))
          return error("That short name is already in use.", 409, "slug");
      } else {
        const generated = await findAvailableSlug(env);
        if (!generated) return error("Could not generate a short name. Try again.", 500);
        slug = generated;
      }
      const entry: Entry = { slug, kind, value, ...expiry, createdAt: now, updatedAt: now };
      await env.ENTRIES.put(PREFIX + slug, JSON.stringify(entry));
      return json(entry, 201);
    }

    const key = PREFIX + pathSlug!;
    const existingRaw = await env.ENTRIES.get(key);
    if (!existingRaw) return error("Entry not found.", 404);
    const existing = JSON.parse(existingRaw) as Entry;
    if (isExpired(existing)) {
      await env.ENTRIES.delete(key);
      return error("Entry not found.", 404);
    }
    const entry: Entry = {
      slug: pathSlug!,
      kind,
      value,
      ...expiry,
      createdAt: existing.createdAt,
      updatedAt: now,
    };
    await env.ENTRIES.put(key, JSON.stringify(entry));
    return json(entry, 200);
  }
  if (pathSlug && SLUG_PATTERN.test(pathSlug) && request.method === "DELETE") {
    if (!(await env.ENTRIES.get(PREFIX + pathSlug))) return error("Entry not found.", 404);
    await env.ENTRIES.delete(PREFIX + pathSlug);
    return json({ ok: true });
  }
  return error("Endpoint not found.", 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith("/api/")) return api(request, env, path);
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Method not allowed", { status: 405 });
    if (path === "/") return Response.redirect(new URL("/admin", url), 302);
    if (path === "/admin" || path === "/admin/") {
      const assetUrl = new URL("/", url);
      return env.ASSETS.fetch(new Request(assetUrl, request));
    }
    // Vite's development module URLs (/src/, /@*, /node_modules/) only exist
    // while running the dev server; forward them so the Vue app can load there.
    if (
      path.startsWith("/assets/") ||
      path === "/favicon.svg" ||
      path.startsWith("/src/") ||
      path.startsWith("/@") ||
      path.startsWith("/node_modules/")
    ) {
      const assetUrl = new URL(path, url);
      assetUrl.search = url.search;
      return env.ASSETS.fetch(new Request(assetUrl, request));
    }
    const slug = path.slice(1);
    if (!SLUG_PATTERN.test(slug)) return new Response("Not found", { status: 404 });
    const raw = await env.ENTRIES.get(PREFIX + slug);
    if (!raw) return new Response("Not found", { status: 404 });
    const entry = JSON.parse(raw) as Entry;
    if (isExpired(entry)) {
      await env.ENTRIES.delete(PREFIX + slug);
      return new Response("Not found", { status: 404 });
    }
    if (entry.kind === "link") return Response.redirect(entry.value, 302);
    return new Response(request.method === "HEAD" ? null : entry.value, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  },
};
