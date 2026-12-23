export const MAX_LINK_LENGTH = 2048;
export const MAX_TEXT_BYTES = 16 * 1024;
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
export const AUTO_SLUG_LENGTH = 8;

const RESERVED_SLUGS = new Set(["admin", "api"]);
const AUTO_SLUG_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export type EntryKind = "link" | "text";
export type EntryField = "value" | "slug" | "expiresAt";
export interface EntryError {
  message: string;
  field?: EntryField;
}

/** Input accepted from the UI and API. The short name and expiration are optional; kind is detected from the value. */
export interface EntryInput {
  slug?: string;
  value: string;
  expiresAt?: string | null;
}

export interface Entry {
  slug: string;
  kind: EntryKind;
  value: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NormalizedEntry {
  slug?: string;
  kind: EntryKind;
  value: string;
  expiresAt?: string;
}

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** A value is treated as a link only when the URL API parses it as HTTP or HTTPS; anything else is text. */
export function detectEntryKind(value: string): EntryKind {
  return parseHttpUrl(value.trim()) ? "link" : "text";
}

export function isExpired(entry: { expiresAt?: string }, now = Date.now()): boolean {
  if (!entry.expiresAt) return false;
  const time = Date.parse(entry.expiresAt);
  return !Number.isNaN(time) && time <= now;
}

export type NormalizeResult =
  | { ok: true; entry: NormalizedEntry }
  | { ok: false; field: EntryField; error: string };

export function normalizeEntry(input: EntryInput): NormalizeResult {
  const slug = input.slug?.trim() ?? "";
  if (slug) {
    if (!SLUG_PATTERN.test(slug)) {
      return {
        ok: false,
        field: "slug",
        error:
          "Short names must be 3–48 lowercase letters, numbers or hyphens, and start and end with a letter or number.",
      };
    }
    if (RESERVED_SLUGS.has(slug))
      return { ok: false, field: "slug", error: "That short name is reserved." };
  }

  if (!input.value.trim())
    return { ok: false, field: "value", error: "Add a link or some text to save." };
  const trimmed = input.value.trim();

  let expiresAt: string | undefined;
  if (input.expiresAt !== undefined && input.expiresAt !== null && input.expiresAt.trim() !== "") {
    const time = Date.parse(input.expiresAt);
    if (Number.isNaN(time))
      return { ok: false, field: "expiresAt", error: "Enter a valid expiration time." };
    if (time <= Date.now())
      return { ok: false, field: "expiresAt", error: "Expiration time must be in the future." };
    expiresAt = new Date(time).toISOString();
  }
  const expiry = expiresAt ? { expiresAt } : {};

  if (parseHttpUrl(trimmed)) {
    if (trimmed.length > MAX_LINK_LENGTH)
      return { ok: false, field: "value", error: "Links can be at most 2,048 characters." };
    return {
      ok: true,
      entry: { ...(slug ? { slug } : {}), ...expiry, kind: "link", value: trimmed },
    };
  }

  if (new TextEncoder().encode(input.value).byteLength > MAX_TEXT_BYTES) {
    return { ok: false, field: "value", error: "Text can be at most 16 KiB." };
  }
  return {
    ok: true,
    entry: { ...(slug ? { slug } : {}), ...expiry, kind: "text", value: input.value },
  };
}

export function validateEntry(input: EntryInput): string | null {
  const result = normalizeEntry(input);
  return result.ok ? null : result.error;
}

export function parseEntryInput(value: unknown): EntryInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (typeof input.value !== "string") return null;
  if (input.slug !== undefined && input.slug !== null && typeof input.slug !== "string")
    return null;
  if (
    input.expiresAt !== undefined &&
    input.expiresAt !== null &&
    typeof input.expiresAt !== "string"
  )
    return null;
  return {
    slug: typeof input.slug === "string" ? input.slug : undefined,
    value: input.value,
    ...(typeof input.expiresAt === "string" ? { expiresAt: input.expiresAt } : {}),
  };
}

/** Short random lowercase alphanumeric slug (8 chars by default). */
export function generateSlug(length = AUTO_SLUG_LENGTH): string {
  const bytes = new Uint8Array(length);
  const limit = 256 - (256 % AUTO_SLUG_ALPHABET.length);
  let slug = "";
  while (slug.length < length) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      slug += AUTO_SLUG_ALPHABET[byte % AUTO_SLUG_ALPHABET.length];
      if (slug.length === length) break;
    }
  }
  return slug;
}
