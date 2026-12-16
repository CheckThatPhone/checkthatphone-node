# Changelog

## 1.1.0

### Added

- `carrier.voip_provider` in the lookup record and its type: VoIP detection, by carrier. It is true when the number's carrier is an internet-phone (VoIP) provider, such as Bandwidth, Twilio or a cable phone service. There is no VoIP line type: these numbers usually come back as `landline`. No option to pass and no extra credit.

## 1.0.0

`client.lookup()` now calls API v2 and returns a new record. The 0.x lookup is not in 1.0. API v1 keeps working: to stay on it, stay on 0.2.x. To upgrade, see "Upgrading from 0.x" in the README.

### Breaking

- `client.lookup(phone, options)` calls `POST /v2/lookup` and returns the v2 record itself: `number`, `carrier`, `sms`, `compliance`, `location`, `ip_location`, `meta`. There is no envelope around it. Values are real booleans, numbers and nulls. A key is never missing; `null` means "not known".
- The options of `lookup` are `ip` and `checks`, a list of `'litigator'`, `'landline_sms'`, `'dnc_state'` and `'dnc_complainer'`. Any other option makes `lookup` throw a `TypeError` before any request, so a check is never skipped silently.
- A number that cannot exist is a result with `number.valid` false and 0 credits. In 0.x it was a 400 error.
- `err.code` is the stable code of the error (`rate_limited`, `unknown_check`, ...). In 0.x it was the API's error text.
- `err.retryable` is false for `quota_exceeded`.
- Types: `LookupOptions` now describes the v2 options, and `lookup` returns a `LookupResult`.

### Removed

- The 0.x lookup, which calls API v1. The 0.2.x releases keep working against API v1: `npm install checkthatphone@0.2`.
- The 0.x types `LookupData` and `LookupResponse`.

### Added

- `client.numberInfo(phone)`: what the number alone tells you (formats, area code, time zones). No carrier data, 0 credits.
- `CheckThatPhoneError` has `title`, `requestId` (from `X-Request-Id`) and `retryAfter` (seconds, from `Retry-After`).
- Types for every v2 field. Fields with a fixed vocabulary (`line_type`, check `status`, reasons, error codes) list the known values and accept any other string.
- Test numbers: 555-0100 to 555-0199 in any area code return fixed answers at 0 credits.

### Unchanged

- The constructor, the `baseUrl` and `timeoutMs` options, the 15 second default timeout and the user agent. The client still makes one attempt per call and does not retry on its own.
- No runtime dependencies. Node 18+. ESM and CommonJS builds.

## 0.2.1

- README: the quick start reads the line type from the right field.

## 0.2.0

- Separate options for the state do-not-call check and the complainer check. The earlier combined option turns both on.

## 0.1.0

- First release.
