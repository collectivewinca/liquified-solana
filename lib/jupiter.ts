import type { JupiterEvent, JupiterMarket, JupiterOrderbook } from "./types";

export class JupiterNotFoundError extends Error {
  readonly code = "event_not_found";

  constructor(message = "Event not found") {
    super(message);
    this.name = "JupiterNotFoundError";
  }
}

export class JupiterApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = "JupiterApiError";
  }
}

type FetchLike = typeof fetch;

const DEFAULT_BASE_URL = "https://api.jup.ag/prediction/v1";

export class JupiterClient {
  private queue: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;
  private readonly minIntervalMs: number;
  private readonly responseCache = new Map<string, { expiresAt: number; value: unknown }>();

  constructor(
    readonly baseUrl = process.env.JUPITER_API_BASE || DEFAULT_BASE_URL,
    private readonly fetcher: FetchLike = fetch,
    minIntervalMs = 1100
  ) {
    this.minIntervalMs = minIntervalMs;
  }

  private async throttle() {
    const run = this.queue.then(async () => {
      const waitMs = Math.max(0, this.minIntervalMs - (Date.now() - this.lastRequestAt));
      if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs));
      this.lastRequestAt = Date.now();
    });
    this.queue = run.catch(() => undefined);
    await run;
  }

  private async getJson<T>(path: string): Promise<T> {
    const cached = this.responseCache.get(path);
    if (cached && cached.expiresAt > Date.now()) return cached.value as T;
    if (this.minIntervalMs > 0) await this.throttle();
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      headers: { accept: "application/json" },
      cache: "no-store"
    });
    if (response.status === 404) {
      let code: string | undefined;
      let message = "Event not found";
      try {
        const body = (await response.json()) as { code?: string; message?: string };
        code = body.code;
        message = body.message || message;
      } catch {
        // Keep default not-found message.
      }
      if (code === "event_not_found" || response.status === 404) throw new JupiterNotFoundError(message);
    }
    if (!response.ok) {
      let code: string | undefined;
      let message = `Jupiter API returned HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { code?: string; message?: string };
        code = body.code;
        message = body.message || message;
      } catch {
        // Keep HTTP message.
      }
      throw new JupiterApiError(message, response.status, code);
    }
    const value = (await response.json()) as T;
    this.responseCache.set(path, { expiresAt: Date.now() + 60_000, value });
    return value;
  }

  async listEvents(options: { start?: number; end?: number; includeMarkets?: boolean; category?: string } = {}) {
    const params = new URLSearchParams();
    params.set("start", String(options.start ?? 0));
    params.set("end", String(options.end ?? 25));
    params.set("includeMarkets", String(options.includeMarkets ?? true));
    if (options.category) params.set("category", options.category);
    return this.getJson<{ data: JupiterEvent[]; pagination?: { start: number; end: number; hasNext: boolean } }>(
      `/events?${params.toString()}`
    );
  }

  async searchEvents(query: string, limit = 10): Promise<JupiterEvent[]> {
    const params = new URLSearchParams({ query, limit: String(limit) });
    const result = await this.getJson<{ data?: JupiterEvent[] } | JupiterEvent[]>(`/events/search?${params.toString()}`);
    return Array.isArray(result) ? result : result.data ?? [];
  }

  async getEvent(eventId: string): Promise<JupiterEvent> {
    return this.getJson<JupiterEvent>(`/events/${encodeURIComponent(eventId)}`);
  }

  async getEventMarkets(eventId: string): Promise<JupiterMarket[]> {
    const result = await this.getJson<{ data?: JupiterMarket[] } | JupiterMarket[]>(
      `/events/${encodeURIComponent(eventId)}/markets`
    );
    return Array.isArray(result) ? result : result.data ?? [];
  }

  async getMarket(marketId: string): Promise<JupiterMarket> {
    return this.getJson<JupiterMarket>(`/markets/${encodeURIComponent(marketId)}`);
  }

  async getOrderbook(marketId: string): Promise<JupiterOrderbook> {
    return this.getJson<JupiterOrderbook>(`/orderbook/${encodeURIComponent(marketId)}`);
  }
}

export function isJupiterNotFound(error: unknown): error is JupiterNotFoundError {
  return error instanceof JupiterNotFoundError;
}
