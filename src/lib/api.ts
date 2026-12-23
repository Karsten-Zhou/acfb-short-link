import type { EntryField } from "./entries";

export class ApiError extends Error {
  field?: EntryField;

  constructor(message: string, field?: EntryField) {
    super(message);
    this.field = field;
  }
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string; field?: EntryField })
    | null;
  if (!response.ok || data === null) {
    throw new ApiError(data?.error || "The request could not be completed.", data?.field);
  }
  return data;
}

export function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}
