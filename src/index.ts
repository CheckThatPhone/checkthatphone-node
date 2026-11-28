/**
 * Official Node.js client for the CheckThatPhone API.
 * https://checkthatphone.com/docs
 *
 * Zero runtime dependencies — uses the global fetch available in Node 18+.
 */

import { CheckThatPhoneError, parseRetryAfter } from './errors';
import type { LookupOptions, LookupResult, NumberInfo } from './types';

export { CheckThatPhoneError } from './errors';
export type { ErrorCode } from './errors';
export type {
  AreaCodeKind,
  Carrier,
  Check,
  CheckName,
  CheckStatus,
  InvalidReason,
  IpLocation,
  LineType,
  LitigatorType,
  LookupOptions,
  LookupResult,
  NumberInfo,
  OriginalCarrier,
  SmsReason,
  TimeZone,
} from './types';

export interface ClientOptions {
  /** Override the API base URL. You almost never need this. */
  baseUrl?: string;
  /** Request timeout in milliseconds (default 15000). */
  timeoutMs?: number;
}

export const VERSION = '1.0.0';

/** The options `lookup` takes. It refuses any other. */
const LOOKUP_OPTIONS: ReadonlySet<string> = new Set(['ip', 'checks']);

type Json = Record<string, unknown>;

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

export class CheckThatPhone {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(apiKey: string, options: ClientOptions = {}) {
    if (!apiKey || typeof apiKey !== 'string') {
      throw new Error('CheckThatPhone: apiKey is required — create one at https://checkthatphone.com/dashboard/keys');
    }
    this.apiKey = apiKey;
    this.baseUrl = (options.baseUrl ?? 'https://api.checkthatphone.com').replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 15000;
  }

  /**
   * Look up one US or Canadian phone number.
   *
   * A number that cannot exist is not an error: the record comes back with
   * `number.valid` false and the rule it breaks in `number.invalid_reason`,
   * at 0 credits.
   *
   * @param phone The number as written: "2125550100", "(212) 555-0100" and
   *              "+1 212-555-0100" are all fine.
   * @param options `ip` and the optional `checks` to run.
   */
  async lookup(phone: string, options: LookupOptions = {}): Promise<LookupResult> {
    // An option this method does not take would be left out of the request,
    // and a check it was meant to ask for would silently not run. Refuse it
    // here, before anything is sent.
    for (const [name, value] of Object.entries(options)) {
      if (value !== undefined && !LOOKUP_OPTIONS.has(name)) {
        throw new TypeError(
          `CheckThatPhone: "${name}" is not an option lookup() takes in 1.0. Its options are "ip" and "checks". See "Upgrading from 0.x" in the README.`
        );
      }
    }
    const body: Json = { phone };
    if (options.ip) body.ip = options.ip;
    if (options.checks !== undefined) body.checks = options.checks;
    return this.request<LookupResult>('POST', '/v2/lookup', body);
  }

  /**
   * What a number tells on its own: whether it can exist, how to write it,
   * and its area code's country, region, kind and time zones. No carrier
   * data. Free: it costs 0 credits.
   */
  async numberInfo(phone: string): Promise<NumberInfo> {
    return this.request<NumberInfo>('GET', `/v2/number-info/${encodeURIComponent(phone)}`);
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: Json): Promise<T> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.apiKey}`,
      'user-agent': `checkthatphone-node/${VERSION}`,
    };
    if (body !== undefined) headers['content-type'] = 'application/json';

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const parsed: unknown = await res.json().catch(() => undefined);
    const isObject = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
    const payload: Json = isObject ? (parsed as Json) : {};
    const requestId = res.headers.get('x-request-id') ?? undefined;

    if (!res.ok) {
      // A problem document carries `code`. An answer that is not one falls
      // back to its `error` text, then to the HTTP status.
      throw new CheckThatPhoneError(
        res.status,
        text(payload.code) ?? text(payload.error) ?? `HTTP ${res.status}`,
        text(payload.detail),
        { title: text(payload.title), requestId, retryAfter: parseRetryAfter(res.headers.get('retry-after')) }
      );
    }
    if (!isObject) {
      throw new CheckThatPhoneError(res.status, 'invalid_response', 'The API answered with a body that is not a JSON object.', {
        requestId,
      });
    }
    return payload as T;
  }
}

export default CheckThatPhone;
