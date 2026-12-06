export interface SafeFetchResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  networkUnreachable: boolean;
  error?: string;
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

async function fetchWithTimeout(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function safeFetchJson<T = Record<string, unknown>>(
  url: string,
  init?: RequestInit
): Promise<SafeFetchResult<T>> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(url, init, 10_000);
      const text = await res.text();

      let parsed: T | null = null;
      if (text.trim().length > 0) {
        try {
          parsed = JSON.parse(text) as T;
        } catch {
          parsed = null;
        }
      }

      if (parsed === null) {
        if (TRANSIENT_STATUSES.has(res.status) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return {
          ok: false,
          status: res.status,
          data: null,
          networkUnreachable: res.status === 404 || res.status >= 500,
          error: 'Service temporarily unavailable.',
        };
      }

      const errorField =
        typeof (parsed as Record<string, unknown>).error === 'string'
          ? ((parsed as Record<string, unknown>).error as string)
          : undefined;

      return {
        ok: res.ok,
        status: res.status,
        data: parsed,
        networkUnreachable: false,
        error: errorField,
      };
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
    }
  }

  return {
    ok: false,
    status: 0,
    data: null,
    networkUnreachable: true,
    error:
      lastError instanceof Error && lastError.name === 'AbortError'
        ? 'Request timed out.'
        : 'Server unreachable.',
  };
}
