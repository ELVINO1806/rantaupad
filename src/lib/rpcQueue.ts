// Single paced queue for every public-RPC read in RantauPad.
//
// Why: the public GIWA Sepolia RPC (https://sepolia-rpc.giwa.io) rate-limits
// bursts. v2 fired dozens of parallel eth_calls (deployment verify, launch
// scan, per-card metadata/graduation/timestamp reads) and the deployment
// panel died with HTTP 429 "over rate limit". Every public read now goes
// through this queue instead:
//
//  - at most MAX_CONCURRENT requests in flight,
//  - a new request starts at most once every MIN_START_INTERVAL_MS,
//  - HTTP 429 / "over rate limit" responses retry with backoff
//    (2s -> 5s -> 10s, max 3 retries) before giving up.
//
// The wallet path is NOT routed through here: signing and wallet reads via
// window.ethereum stay direct in lib/wallet.ts. Only the shared public
// client (lib/ammora.ts) uses this transport.

export const RPC_ENDPOINT = 'https://sepolia-rpc.giwa.io';
const MAX_CONCURRENT = 2;
const MIN_START_INTERVAL_MS = 700;
const REQUEST_TIMEOUT_MS = 60_000;
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000];

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

export function isRateLimitText(text: string): boolean {
  const t = text.toLowerCase();
  return t.includes('429') || t.includes('over rate limit') || t.includes('rate limit') || t.includes('too many requests');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ---------------- scheduler: concurrency cap + start pacing ---------------- */

interface Job<T> {
  run: () => Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
}

const pending: Job<unknown>[] = [];
let activeCount = 0;
let lastStartAt = 0;
let pumpTimer: ReturnType<typeof setTimeout> | undefined;

function pump(): void {
  if (pumpTimer !== undefined) return;
  while (activeCount < MAX_CONCURRENT && pending.length > 0) {
    const waitMs = Math.max(0, MIN_START_INTERVAL_MS - (Date.now() - lastStartAt));
    if (waitMs > 0) {
      pumpTimer = setTimeout(() => { pumpTimer = undefined; pump(); }, waitMs);
      return;
    }
    const job = pending.shift()!;
    activeCount += 1;
    lastStartAt = Date.now();
    job.run().then(job.resolve, job.reject).finally(() => {
      activeCount -= 1;
      pump();
    });
  }
}

function enqueue<T>(run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    pending.push({ run: run as () => Promise<unknown>, resolve: resolve as (v: unknown) => void, reject });
    pump();
  });
}

/* ---------------- one raw JSON-RPC call, with 429 backoff ---------------- */

let nextId = 1;

async function rawRpcRequest(method: string, params?: unknown): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1]);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(RPC_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params: params ?? [] }),
        signal: controller.signal,
      });
      if (res.status === 429) {
        lastError = new RateLimitError(`RPC rate limited (HTTP 429) on ${method}`);
        continue;
      }
      const body = (await res.json()) as { result?: unknown; error?: { code?: number; message?: string } };
      if (body.error) {
        const message = body.error.message ?? `RPC error ${body.error.code ?? ''}`.trim();
        if (isRateLimitText(message)) {
          lastError = new RateLimitError(`RPC rate limited on ${method}: ${message}`);
          continue;
        }
        throw new Error(message);
      }
      return body.result;
    } catch (e) {
      if (e instanceof RateLimitError) { lastError = e; continue; }
      // Network/abort errors are not retried here (viem-level callers see them);
      // rate limits are the only retried class, per the hotfix spec.
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new RateLimitError(`RPC rate limited on ${method}`);
}

/**
 * EIP-1193-shaped request function for viem's `custom()` transport.
 * Every call is paced through the queue above.
 */
export function queuedRpcRequest(args: { method: string; params?: unknown }): Promise<unknown> {
  return enqueue(() => rawRpcRequest(args.method, args.params));
}
