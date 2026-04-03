export interface RetryOptions {
  maxRetries?: number; // default 3
  baseDelayMs?: number; // default 1000
  maxDelayMs?: number; // default 30000
  retryableStatuses?: number[]; // default [429, 500, 502, 503, 504]
}

export class ConnectorFetchError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(message: string, status: number, retryable: boolean) {
    super(message);
    this.name = "ConnectorFetchError";
    this.status = status;
    this.retryable = retryable;
  }
}

const DEFAULT_RETRYABLE_STATUSES = [429, 500, 502, 503, 504];

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options?: RetryOptions,
): Promise<Response> {
  const maxRetries = options?.maxRetries ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 1000;
  const maxDelayMs = options?.maxDelayMs ?? 30000;
  const retryableStatuses =
    options?.retryableStatuses ?? DEFAULT_RETRYABLE_STATUSES;

  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, init);

      if (response.ok) {
        return response;
      }

      const retryable = retryableStatuses.includes(response.status);

      if (!retryable || attempt === maxRetries) {
        const body = await response.text().catch(() => "");
        throw new ConnectorFetchError(
          `${response.status} ${response.statusText}: ${body}`.trim(),
          response.status,
          retryable,
        );
      }

      // Check for Retry-After header (rate limiting)
      const retryAfter = response.headers.get("retry-after");
      const delay = retryAfter
        ? Math.min(
            Number.parseInt(retryAfter, 10) * 1000 || baseDelayMs,
            maxDelayMs,
          )
        : Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);

      await sleep(delay);
    } catch (error) {
      if (error instanceof ConnectorFetchError) {
        throw error;
      }

      // Network errors are retryable
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt === maxRetries) {
        throw new ConnectorFetchError(
          `Network error after ${maxRetries + 1} attempts: ${lastError.message}`,
          0,
          true,
        );
      }

      const delay = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
      await sleep(delay);
    }
  }

  throw lastError ?? new Error("Unexpected retry loop exit");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
