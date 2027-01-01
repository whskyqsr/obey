import { API_URL } from "../env";
import { authHeaders } from "../auth/session";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Sent as JSON, unless it's a Blob, which goes as-is with its own type. */
  body?: unknown;
  query?: Record<string, string | undefined>;
  signal?: AbortSignal;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  try {
    return await request<T>(path, opts, false);
  } catch (e) {
    // A token minted before the person clicked the verification link still says unverified for up to an hour.
    if (!isUnverified(e)) throw e;
    return request<T>(path, opts, true);
  }
}

/** The API refuses email-and-password accounts until the address is confirmed. */
export function isUnverified(e: unknown): boolean {
  return e instanceof ApiError && e.status === 403 && (e.details as { code?: string } | undefined)?.code === "email_unverified";
}

async function request<T>(path: string, opts: RequestOptions, freshToken: boolean): Promise<T> {
  const url = new URL(API_URL + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
  const headers: Record<string, string> = { Accept: "application/json", ...(await authHeaders(freshToken)) };
  const raw = opts.body instanceof Blob;
  if (opts.body !== undefined) headers["Content-Type"] = raw ? (opts.body as Blob).type : "application/json";
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : raw ? (opts.body as Blob) : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, `Can't reach the API at ${API_URL}`);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const body = data as { error?: string; details?: unknown } | string | undefined;
    const message = typeof body === "object" && body?.error ? body.error : typeof body === "string" && body ? body : res.statusText;
    throw new ApiError(res.status, message || `HTTP ${res.status}`, typeof body === "object" ? body?.details : undefined);
  }
  return data as T;
}

/** Fetches an authenticated image (img tags can't send our headers) as an object URL. */
export async function apiObjectUrl(path: string): Promise<string | null> {
  const res = await fetch(API_URL + path, { headers: await authHeaders() });
  if (!res.ok) return null;
  return URL.createObjectURL(await res.blob());
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.status ? plainError(e.message, e.status) : "Can't reach Fealty. Check your connection and try again.";
  // Our own thrown messages are already sentences; anything else (a crash, a browser error) stays out of sight.
  if (e instanceof Error && /^[A-Z].*[.!?]$/.test(e.message)) return e.message;
  return "Something went wrong. Try again.";
}

const TASK_STATE: Record<string, string> = {
  cancelled: "That task was already skipped.",
  excused: "That task was already excused.",
  completed: "That task is already done.",
  submitted: "That task is already waiting for approval.",
  missed: "That task was already missed.",
};

/**
 * The server's refusals are short lowercase phrases ("pick a time in the future"); this turns them into a sentence,
 * and swaps the few that only make sense to a developer for plain ones (Jake, Jan 1 2027). Android's userMessage
 * does the same.
 */
export function plainError(text: string, status = 400): string {
  const t = text.trim();
  if (status >= 500 || !t) return "Something went wrong on our side. Try again.";
  const state = /^(?:occurrence|task) is (\w+)$/.exec(t);
  if (state) return TASK_STATE[state[1]!] ?? "That task has already changed. Refresh and try again.";
  if (/^request is \w+$/.test(t)) return "That request was already answered.";
  if (/^(not found|.* not found|some tasks were not found)$/i.test(t)) return "That's no longer there. Refresh and try again.";
  if (/^invalid\b|^each task once$|must be unique$|^range must be/.test(t)) return "Something went wrong. Try again.";
  const words = t.replace(/\brelationship\b/g, "dynamic").replace(/\boccurrences?\b/g, (w) => (w.endsWith("s") ? "tasks" : "task"));
  const first = words.charAt(0).toUpperCase() + words.slice(1);
  return /[.!?]$/.test(first) ? first : `${first}.`;
}
