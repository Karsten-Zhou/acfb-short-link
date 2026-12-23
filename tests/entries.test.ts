import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import {
  AUTO_SLUG_LENGTH,
  detectEntryKind,
  generateSlug,
  isExpired,
  MAX_LINK_LENGTH,
  MAX_TEXT_BYTES,
  normalizeEntry,
  SLUG_PATTERN,
  validateEntry,
} from "../src/lib/entries.ts";
import worker from "../worker/index.ts";

class MemoryStore {
  data = new Map<string, string>();
  async get(key: string) {
    return this.data.get(key) ?? null;
  }
  async put(key: string, value: string) {
    this.data.set(key, value);
  }
  async delete(key: string) {
    this.data.delete(key);
  }
  async list({ prefix, limit, cursor }: { prefix: string; limit: number; cursor?: string }) {
    const keys = [...this.data.keys()].filter((key) => key.startsWith(prefix)).sort();
    const offset = Number(cursor ?? 0);
    const page = keys.slice(offset, offset + limit);
    const next = offset + page.length;
    return {
      keys: page.map((name) => ({ name })),
      list_complete: next >= keys.length,
      cursor: String(next),
    };
  }
}

function environment() {
  return {
    ENTRIES: new MemoryStore(),
    ASSETS: {
      async fetch() {
        return new Response("admin asset");
      },
    },
  };
}

function call(env: ReturnType<typeof environment>, path: string, method = "GET", body?: unknown) {
  return worker.fetch(
    new Request("https://example.test" + path, {
      method,
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    }),
    env,
  );
}

test("detects links, validates optional names and enforces limits", () => {
  assert.equal(validateEntry({ slug: "my-link", value: "https://example.com" }), null);
  assert.equal(validateEntry({ value: "https://example.com" }), null);
  assert.equal(validateEntry({ value: "example.com" }), null);
  assert.ok(validateEntry({ slug: "api", value: "hello" }));
  assert.ok(validateEntry({ slug: "AB", value: "hello" }));
  assert.ok(validateEntry({ value: "" }));
  assert.equal(validateEntry({ value: "https://" }), null);
  assert.equal(validateEntry({ value: "ftp://example.com" }), null);
  assert.equal(validateEntry({ value: "a".repeat(MAX_TEXT_BYTES) }), null);
  assert.ok(validateEntry({ value: "é".repeat(MAX_TEXT_BYTES) }));
  assert.ok(validateEntry({ value: "https://example.com/" + "a".repeat(MAX_LINK_LENGTH) }));

  assert.equal(detectEntryKind("  https://example.com  "), "link");
  assert.equal(detectEntryKind("ftp://example.com"), "text");
  assert.equal(detectEntryKind("https://"), "text");
  assert.equal(detectEntryKind("just some text"), "text");
  const link = normalizeEntry({ value: "  https://example.com/x  " });
  assert.deepEqual(link, { ok: true, entry: { kind: "link", value: "https://example.com/x" } });
  const text = normalizeEntry({ value: "  hello\nworld  " });
  assert.deepEqual(text, { ok: true, entry: { kind: "text", value: "  hello\nworld  " } });
});

test("generates short lowercase alphanumeric names", () => {
  const slug = generateSlug();
  assert.equal(slug.length, AUTO_SLUG_LENGTH);
  assert.match(slug, SLUG_PATTERN);
  assert.notEqual(generateSlug(), generateSlug());
});

test("validates optional expiration times", () => {
  const future = new Date(Date.now() + 60 * 60 * 1000);
  assert.equal(validateEntry({ value: "hello", expiresAt: future.toISOString() }), null);
  assert.equal(validateEntry({ value: "hello", expiresAt: null }), null);
  assert.ok(validateEntry({ value: "hello", expiresAt: "not-a-date" }));
  assert.ok(
    validateEntry({ value: "hello", expiresAt: new Date(Date.now() - 1000).toISOString() }),
  );
  const normalized = normalizeEntry({ value: "hello", expiresAt: future.toISOString() });
  assert.ok(normalized.ok);
  assert.equal(normalized.entry.expiresAt, future.toISOString());
  assert.equal(isExpired({ expiresAt: new Date(Date.now() - 1000).toISOString() }), true);
  assert.equal(isExpired({ expiresAt: new Date(Date.now() + 60_000).toISOString() }), false);
  assert.equal(isExpired({}), false);
});

test("creates, lists, redirects, updates and deletes an entry", async () => {
  const env = environment();
  const input = { slug: "docs", value: "https://example.com/docs" };
  const created = await call(env, "/api/entries", "POST", input);
  assert.equal(created.status, 201);
  assert.equal(((await created.json()) as { kind: string }).kind, "link");
  assert.equal((await call(env, "/api/entries", "POST", input)).status, 409);
  const list = (await (await call(env, "/api/entries")).json()) as { entries: unknown[] };
  assert.equal(list.entries.length, 1);
  const redirect = await call(env, "/docs");
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("Location"), input.value);
  const updated = await call(env, "/api/entries/docs", "PUT", {
    slug: "docs",
    value: "Hello\nworld",
  });
  assert.equal(updated.status, 200);
  assert.equal(((await updated.json()) as { kind: string }).kind, "text");
  const plain = await call(env, "/docs");
  assert.equal(plain.headers.get("Content-Type"), "text/plain; charset=utf-8");
  assert.equal(await plain.text(), "Hello\nworld");
  assert.equal((await call(env, "/api/entries/docs", "DELETE")).status, 200);
  assert.equal((await call(env, "/docs")).status, 404);
});

test("generates a short name when none is provided", async () => {
  const env = environment();
  const linkResponse = await call(env, "/api/entries", "POST", { value: "https://example.com" });
  assert.equal(linkResponse.status, 201);
  const link = (await linkResponse.json()) as { slug: string; kind: string };
  assert.match(link.slug, SLUG_PATTERN);
  assert.equal(link.slug.length, AUTO_SLUG_LENGTH);
  assert.equal(link.kind, "link");
  const redirect = await call(env, "/" + link.slug);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("Location"), "https://example.com/");

  const textResponse = await call(env, "/api/entries", "POST", {
    slug: "   ",
    value: "some notes",
  });
  assert.equal(textResponse.status, 201);
  const text = (await textResponse.json()) as { slug: string; kind: string };
  assert.match(text.slug, SLUG_PATTERN);
  assert.notEqual(text.slug, link.slug);
  assert.equal(text.kind, "text");
  assert.equal(await (await call(env, "/" + text.slug)).text(), "some notes");
});

test("stores non-http(s) values as plain text", async () => {
  const env = environment();
  const response = await call(env, "/api/entries", "POST", { value: "ftp://example.com" });
  assert.equal(response.status, 201);
  const entry = (await response.json()) as { slug: string; kind: string; value: string };
  assert.equal(entry.kind, "text");
  assert.equal(entry.value, "ftp://example.com");
  assert.equal(await (await call(env, "/" + entry.slug)).text(), "ftp://example.com");
});

test("supports optional expiration on entries", async () => {
  const env = environment();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const created = await call(env, "/api/entries", "POST", {
    slug: "temporary",
    value: "hello",
    expiresAt,
  });
  assert.equal(created.status, 201);
  assert.equal(((await created.json()) as { expiresAt?: string }).expiresAt, expiresAt);
  assert.equal((await call(env, "/temporary")).status, 200);

  const cleared = await call(env, "/api/entries/temporary", "PUT", {
    slug: "temporary",
    value: "hello again",
    expiresAt: null,
  });
  assert.equal(cleared.status, 200);
  assert.equal(((await cleared.json()) as { expiresAt?: string }).expiresAt, undefined);

  assert.equal(
    (
      await call(env, "/api/entries", "POST", {
        value: "x",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      })
    ).status,
    400,
  );
  assert.equal(
    (await call(env, "/api/entries", "POST", { value: "x", expiresAt: "tomorrow" })).status,
    400,
  );

  const expiredAt = new Date(Date.now() - 60_000).toISOString();
  env.ENTRIES.data.set(
    "entry:stale",
    JSON.stringify({
      slug: "stale",
      kind: "text",
      value: "old",
      expiresAt: expiredAt,
      createdAt: expiredAt,
      updatedAt: expiredAt,
    }),
  );
  assert.equal((await call(env, "/stale")).status, 404);
  assert.equal(env.ENTRIES.data.has("entry:stale"), false);
  const list = (await (await call(env, "/api/entries")).json()) as { entries: { slug: string }[] };
  assert.deepEqual(
    list.entries.map((entry) => entry.slug),
    ["temporary"],
  );
});

test("rejects invalid and oversized entries without saving", async () => {
  const env = environment();
  assert.equal((await call(env, "/api/entries", "POST", {})).status, 400);
  assert.equal(
    (
      await call(env, "/api/entries", "POST", {
        value: "x".repeat(MAX_TEXT_BYTES + 1),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(env, "/api/entries", "POST", {
        value: "https://example.com/" + "a".repeat(MAX_LINK_LENGTH),
      })
    ).status,
    400,
  );
  assert.equal(
    (await call(env, "/api/entries", "POST", { slug: "api", value: "hello" })).status,
    400,
  );
  const malformed = new Request("https://example.test/api/entries", { method: "POST", body: "{" });
  assert.equal((await worker.fetch(malformed, env)).status, 400);
  assert.equal(env.ENTRIES.data.size, 0);
});

test("serves the admin asset and redirects the root to it", async () => {
  const env = environment();
  assert.equal((await call(env, "/")).headers.get("Location"), "https://example.test/admin");
  assert.equal(await (await call(env, "/admin")).text(), "admin asset");
});
