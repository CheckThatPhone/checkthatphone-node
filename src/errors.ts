import type { Open } from './types';

/**
 * The stable `code` of an API v2 error. Branch on it and on the HTTP status,
 * never on `title` or `detail`: those are written for people.
 *
 * - `invalid_request` (400): the body is not JSON, or `phone`, `ip` or
 *   `checks` is missing or malformed.
 * - `unknown_check` (400): `checks` names a check that does not exist.
 *   Nothing was looked up.
 * - `unauthorized` (401): the API key is missing, malformed, invalid or revoked.
 * - `payment_required` (402): the latest invoice is unpaid, so requests are
 *   paused until it is paid.
 * - `safety_limit_reached` (402): the account reached its safety limit for
 *   this billing period. Contact support to have it raised.
 * - `method_not_allowed` (405): the endpoint does not take this HTTP method.
 * - `rate_limited` (429): too many requests in a minute. Wait for `retryAfter`.
 * - `quota_exceeded` (429): the plan's credits for this billing period are
 *   used up, on a plan that stops at its allowance.
 * - `upstream_error` (502): the lookup failed on our side. No credits were
 *   charged. Retry.
 * - `lookup_timeout` (502): the lookup took too long. No credits were
 *   charged. Retry.
 * - `service_busy` (503): the service is briefly at capacity. No credits were
 *   charged. Retry after `retryAfter`.
 *
 * One code comes from this client, not from the API:
 * - `invalid_response`: the API answered 2xx with a body that is not a JSON
 *   object.
 */
export type ErrorCode = Open<
  | 'invalid_request'
  | 'unknown_check'
  | 'unauthorized'
  | 'payment_required'
  | 'safety_limit_reached'
  | 'method_not_allowed'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'upstream_error'
  | 'lookup_timeout'
  | 'service_busy'
  | 'invalid_response'
>;

export interface ErrorExtras {
  title?: string;
  requestId?: string;
  retryAfter?: number;
}

/** Error raised for non-2xx API responses. */
export class CheckThatPhoneError extends Error {
  /** HTTP status. */
  readonly status: number;
  /** What to branch on: the stable code of the error (see `ErrorCode`). */
  readonly code: ErrorCode;
  /** Short summary for people. Set on API v2 errors. It may be reworded. */
  readonly title?: string;
  /** Explanation for people, when the API gives one. It may be reworded. */
  readonly detail?: string;
  /** The request's id (`X-Request-Id`), when the API sent one. Quote it when you contact support. */
  readonly requestId?: string;
  /** Seconds to wait before a retry (`Retry-After`), when the API sent it. */
  readonly retryAfter?: number;

  constructor(status: number, code: string, detail?: string, extras: ErrorExtras = {}) {
    super(detail ? `${code}: ${detail}` : extras.title ? `${code}: ${extras.title}` : code);
    this.name = 'CheckThatPhoneError';
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.title = extras.title;
    this.requestId = extras.requestId;
    this.retryAfter = extras.retryAfter;
  }

  /**
   * True for errors where retrying the identical request may succeed: a 429
   * or a 5xx. The exception is `quota_exceeded`: the plan's credits are used
   * up, and a retry will not change that.
   */
  get retryable(): boolean {
    if (this.code === 'quota_exceeded') return false;
    return this.status === 429 || this.status >= 500;
  }
}

/** `Retry-After` as whole seconds. It is sent as a number; an HTTP date is read too. */
export function parseRetryAfter(value: string | null): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const seconds = Number(text);
  if (Number.isFinite(seconds)) return seconds >= 0 ? Math.ceil(seconds) : undefined;
  const at = Date.parse(text);
  return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}
