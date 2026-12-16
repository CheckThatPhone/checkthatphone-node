# checkthatphone

[![npm version](https://img.shields.io/npm/v/checkthatphone)](https://www.npmjs.com/package/checkthatphone) [![CI](https://github.com/CheckThatPhone/checkthatphone-node/actions/workflows/ci.yml/badge.svg)](https://github.com/CheckThatPhone/checkthatphone-node/actions/workflows/ci.yml) [![node >= 18](https://img.shields.io/node/v/checkthatphone)](https://www.npmjs.com/package/checkthatphone)

Official Node.js client for the [CheckThatPhone](https://checkthatphone.com) phone validation API. Look up a US or Canadian phone number and learn whether it is valid, what kind of line it is, which carrier serves it, whether it was ported, whether the line can take a text, and where the number was issued. Optional checks cover TCPA litigators, text-enabled landlines, state do-not-call lists and a complainer list.

Zero dependencies. Node 18+. TypeScript types included. ESM and CommonJS.

Version 1.0 uses API v2. Coming from 0.x? See [Upgrading from 0.x](#upgrading-from-0x).

## Install

```bash
npm install checkthatphone
```

## Quick start

```js
import CheckThatPhone from 'checkthatphone';

const client = new CheckThatPhone(process.env.CHECKTHATPHONE_API_KEY);

const result = await client.lookup('2125550100');

result.number.valid;         // true
result.number.line_type;     // "mobile"
result.carrier?.name;        // "Test Wireless"
result.sms.line_can_receive; // true
result.meta.credits.total;   // 0: this is a test number. A real lookup costs 1 credit.
```

Get an API key at [checkthatphone.com](https://checkthatphone.com). The Free plan includes 500 credits a month.

Write the number any way you like: `2125550100`, `(212) 555-0100` and `+1 212-555-0100` are the same number.

`lookup(phone, options)` takes two options:

| Option | Type | What it does |
| --- | --- | --- |
| `ip` | string | The IP address (IPv4 or IPv6) of the person who gave you the number, for example from your signup or lead form. Adds `ip_location` to the result. It costs no extra credits. |
| `checks` | array of strings | The optional checks to run. See below. |

## Checks and what they cost

A lookup costs 1 credit. A check runs only when you name it in `checks`.

| Check | What it does | Credits |
| --- | --- | --- |
| `litigator` | Checks the number against our TCPA litigator database. | 1 credit, charged whenever it is requested |
| `landline_sms` | For a landline, checks whether the line is text-enabled. | 1 credit, charged only when the check ran (it does not run on mobile lines) |
| `dnc_state` | Checks the number against the state do-not-call lists we hold: 38 states plus DC. It does not look at the federal Do Not Call registry. | free |
| `dnc_complainer` | Checks the number against our list of people who have lodged complaints against telemarketers. | free |

```js
const result = await client.lookup('2125550104', {
  checks: ['litigator', 'dnc_state', 'dnc_complainer'],
});

const { litigator, dnc_state, dnc_complainer } = result.compliance;

if (litigator.status === 'checked' && litigator.match) {
  litigator.type; // "litigator", "plaintiff" or "agitator"
  litigator.name; // the name on record, when there is one
}
if (dnc_state.status === 'checked' && dnc_state.listed) {
  // the number is on a state do-not-call list we hold
}
if (dnc_complainer.status === 'checked' && dnc_complainer.listed) {
  // the number is on our complainer list
}
```

The API refuses a check name it does not know with the error code `unknown_check`. Nothing is looked up, so a typo can never skip a check silently.

`result.meta.credits` says what the lookup cost: the `total`, and how much of it went to the `lookup`, the `litigator` check and the `landline_sms` check.

## Reading the result

The result has seven parts:

| Part | What it holds |
| --- | --- |
| `number` | The number itself: how to write it (`e164`, `national`, `international`, `rfc3966`), `valid`, `invalid_reason`, `line_type`, `ported`, `deactivation_date`, `original_carrier`, `test_number`. |
| `carrier` | The carrier that serves the number now: `name`, `brand`, `voip_provider`, `voip_wholesale`, `ocn`, `lrn`, `category`. Null for a number that is not assigned. |
| `sms` | Whether the line can take a text: `line_can_receive`, `reasons`, and the landline SMS check in `landline`. |
| `compliance` | The checks you asked for: `litigator`, `dnc_state`, `dnc_complainer`. |
| `location` | Where the number was issued: `country`, `region`, `regions`, `city`, `rate_center`, `time_zones`. |
| `ip_location` | Where the IP address you sent is. Null when you send no `ip`. |
| `meta` | About the lookup: `checked_at`, `credits`, `request_id`. |

A key never disappears from a result. `null` means "not known". Values are real booleans, numbers and strings. The one exception is the result of an optional check (`match`, `listed`, `enabled`, ...), which is present only when the check's `status` is `checked`.

<details>
<summary>A full result: a litigator match on a mobile line</summary>

```json
{
  "number": {
    "e164": "+12125550104",
    "national": "(212) 555-0104",
    "international": "+1 212-555-0104",
    "rfc3966": "tel:+1-212-555-0104",
    "valid": true,
    "invalid_reason": null,
    "line_type": "mobile",
    "ported": false,
    "deactivation_date": null,
    "original_carrier": null,
    "test_number": true
  },
  "carrier": {
    "name": "Test Wireless",
    "brand": "Test Wireless",
    "voip_provider": false,
    "voip_wholesale": false,
    "ocn": "TEST",
    "lrn": "2125550104",
    "category": "WIRELESS"
  },
  "sms": {
    "line_can_receive": true,
    "reasons": [],
    "landline": { "status": "not_requested" }
  },
  "compliance": {
    "litigator": { "status": "checked", "match": true, "type": "litigator", "name": "Test Litigator" },
    "dnc_state": { "status": "checked", "listed": false },
    "dnc_complainer": { "status": "checked", "listed": false }
  },
  "location": {
    "country": "US",
    "region": "NY",
    "regions": ["NY"],
    "city": null,
    "rate_center": null,
    "time_zones": [{ "name": "America/New_York", "utc_offset": "-05:00" }]
  },
  "ip_location": null,
  "meta": {
    "checked_at": "2026-11-23T15:04:05Z",
    "credits": { "total": 0, "lookup": 0, "litigator": 0, "landline_sms": 0 },
    "request_id": "req_3f9c2a71b04e4d5a9c1e"
  }
}
```

</details>

### `sms.line_can_receive`

`sms.line_can_receive` is a fact about the line. It is true when the number is valid, on a line that takes texts (a mobile line, or a landline the landline SMS check found to be text-enabled) and has not been deactivated recently.

It is not advice to send. Litigator and do-not-call results never change it: the example above is a litigator match with `line_can_receive` true. Check the compliance results and your own consent records before you message anyone.

When it is false, `sms.reasons` says why. More than one reason can apply.

| Reason | Meaning |
| --- | --- |
| `invalid_number` | The number is not assigned to anyone, or cannot exist. See `number.invalid_reason`. |
| `not_sms_capable` | The line is a landline, and the landline SMS check has not shown it to be text-enabled. |
| `recently_deactivated` | The carrier deactivated the number recently. See `number.deactivation_date`. |
| `unspecified` | The lookup found the line cannot receive texts and gave no cause we can name. |

To learn whether a landline takes texts, ask for the `landline_sms` check:

```js
const result = await client.lookup('2125550102', { checks: ['landline_sms'] });

result.number.line_type;      // "landline"
result.sms.landline.status;   // "checked"
result.sms.landline.enabled;  // true
result.sms.landline.provider; // "Test Messaging"
result.sms.line_can_receive;  // true
```

### Check statuses

Each optional check (`sms.landline`, `compliance.litigator`, `compliance.dnc_state` and `compliance.dnc_complainer`) is an object with a `status`. Read the status first.

| Status | Meaning |
| --- | --- |
| `checked` | The check ran. Its result fields are present. |
| `not_requested` | The request did not ask for this check. Nothing is known either way. |
| `not_applicable` | The check cannot apply to this number, for example the landline SMS check on a mobile line. |
| `not_covered` | We have no data for this number's state or country, so a "clear" result would mean nothing. |
| `skipped` | The check was requested and applies, but did not run for this lookup. Nothing is known either way. |
| `error` | The check ran and failed. Treat the result as unavailable, never as clear. |

Only `checked` carries a result (`match`, `listed`, `enabled`). With any other status the result fields are absent. That means "not known". It never means "clear".

```js
const { dnc_state } = result.compliance;

switch (dnc_state.status) {
  case 'checked':
    if (dnc_state.listed) suppress(result.number.e164);
    break;
  case 'not_requested':
    break;
  default:
    // not_covered, skipped, error, or a status this code does not know:
    // the answer is not known. Do not treat it as clear.
    break;
}
```

`dnc_state` reports `not_covered` for a number from one of the 12 states whose list we do not hold (Colorado, Florida, Indiana, Louisiana, Massachusetts, Mississippi, Missouri, Oklahoma, Pennsylvania, Tennessee, Texas, Wyoming) and for numbers outside the US.

### Values your code does not know

These lists of values can grow: line types, invalid reasons, SMS reasons, check statuses and error codes. The API can add a value, so give your code a default branch. The TypeScript types list the known values and accept any other string.

### `location` and `ip_location`

`location` is where the number was issued: the country, state or province of its area code, and the city and rate centre of its exchange. It is not where the person is now. People keep their numbers when they move, so someone with a California number may live anywhere.

`ip_location` is where the IP address you sent is. It describes that address, which can be a home connection, a mobile network, an office or a VPN. It is kept apart from the number's `location`.

```js
const result = await client.lookup('2125550100', { ip: '203.0.113.7' });

result.location.region;              // "NY": the number's area code
result.location.time_zones;          // [{ name: "America/New_York", utc_offset: "-05:00" }]
result.ip_location?.located;         // true when the IP address could be placed
result.ip_location?.region;          // the IP address's state or province
result.ip_location?.in_number_region; // true, false, or null when either is not known
```

For a test number no IP lookup is made, so `ip_location.located` is false.

### `carrier` and `original_carrier`

`carrier` is the carrier that serves the number now. `carrier.name` is the company that holds the number, so one network appears under several names (`AT&T Illinois`, `AT&T Mobility`). `carrier.brand` is one name for the carrier and its variants (`AT&T`).

`carrier.voip_provider` is VoIP detection, by carrier: it is true when the carrier is an internet-phone (VoIP) provider, such as Bandwidth, Twilio or a cable phone service. There is no VoIP line type: these numbers usually come back as `landline`. It describes the carrier, not the person: many real customers use these numbers. `carrier.voip_wholesale` is the narrower fact: true for the wholesale providers behind calling and texting apps.

`number.original_carrier` is the company the number was first assigned to, not who serves it today. Its `name` and `brand` are written the same way as the carrier's, so the two can be compared. To learn whether a number was ported, read `number.ported`.

### A number that is not valid

A number that cannot exist is not an error. You get a record with `number.valid` false and the rule the number breaks in `number.invalid_reason`. The lookup costs 0 credits.

```js
const result = await client.lookup('212-055-1234');

result.number.valid;          // false
result.number.invalid_reason; // "exchange_starts_0_or_1"
result.sms.reasons;           // ["invalid_number"]
result.meta.credits.total;    // 0
```

| `invalid_reason` | Meaning |
| --- | --- |
| `not_assigned` | The carrier lookup did not find the number. |
| `wrong_length` | Not 10 digits, or 11 digits that do not start with 1. |
| `area_code_starts_0_or_1` | Area codes start with 2 to 9. |
| `area_code_is_service_code` | 211, 311 and the like are service codes, never area codes. |
| `exchange_starts_0_or_1` | The three digits after the area code start with 2 to 9. |

`number.valid` is null when the carrier lookup gave no answer.

## Test numbers

The numbers 555-0100 to 555-0199, in any area code, are test numbers. Looking one up costs 0 credits and returns a fixed record with `number.test_number` true. The last two digits pick the answer.

| Last two digits | Answer |
| --- | --- |
| `00` | A mobile line that can take texts. |
| `01` | A landline. |
| `02` | A text-enabled landline. Shown when `landline_sms` is requested; without it the record is a plain landline. |
| `03` | A mobile number the carrier deactivated 14 days ago. |
| `04` | A litigator match. Shown when `litigator` is requested. |
| `05` | Listed on a state do-not-call list and on the complainer list. Shown when those checks are requested. |
| `06` | A number that is not assigned. |
| `07` to `99` | The same as `00`. |

Location, time zones and state do-not-call coverage follow the area code you use. `6155550103` is a Tennessee number, so its `dnc_state` check reports `not_covered`.

## Number info

`numberInfo(phone)` returns what the number alone tells you: whether it can exist, how to write it, and its area code's country, region, kind and time zones. It has no carrier data. It costs 0 credits.

```js
const info = await client.numberInfo('4165550100');

info.number.possible;   // true
info.number.e164;       // "+14165550100"
info.area_code?.kind;   // "geographic"
info.area_code?.country; // "CA"
info.area_code?.region; // "ON"
info.time_zones;        // [{ name: "America/Toronto", utc_offset: "-05:00" }]
```

`number.possible` means the number passes the fixed rules of the North American Numbering Plan. It does not say the number is assigned to anyone: use `lookup` for that. `area_code` is null when the number is not possible. `area_code.known` is false for an area code our copy of the numbering plan does not have; it may be new.

Any active API key works, including a key on the Free plan. A wrong key gets a 401 `unauthorized`.

## Errors

A response that is not 2xx throws `CheckThatPhoneError`. A request that ends in an error costs 0 credits.

| Property | What it is |
| --- | --- |
| `status` | The HTTP status. |
| `code` | The stable code of the error. Branch on this and on `status`. |
| `title` | A short summary for people. |
| `detail` | An explanation for people, when there is one. |
| `requestId` | The request's id, from the `X-Request-Id` header. Quote it when you contact support. |
| `retryAfter` | Seconds to wait before a retry, from the `Retry-After` header, when the API sent it. |
| `retryable` | True for a 429 or a 5xx, except `quota_exceeded`. |

`title` and `detail` are written for people and may be reworded. Do not branch on them.

| Status | `code` | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | The body is not JSON, or `phone`, `ip` or `checks` is missing or malformed. |
| 400 | `unknown_check` | `checks` names a check that does not exist. Nothing was looked up. |
| 401 | `unauthorized` | The API key is missing, malformed, invalid or revoked. |
| 402 | `payment_required` | The latest invoice is unpaid, so requests are paused until it is paid. |
| 402 | `safety_limit_reached` | The account reached its safety limit for this billing period. Contact support to have it raised. |
| 405 | `method_not_allowed` | The endpoint does not take this HTTP method. |
| 429 | `rate_limited` | Too many requests in a minute. Wait for the time in `retryAfter`. |
| 429 | `quota_exceeded` | The plan's credits for this billing period are used up, on a plan that stops at its allowance. |
| 502 | `upstream_error` | The lookup failed on our side. No credits were charged. Retry. |
| 502 | `lookup_timeout` | The lookup took too long. No credits were charged. Retry. |
| 503 | `service_busy` | The service is briefly at capacity. No credits were charged. Retry after the time in `retryAfter`. |

```js
import CheckThatPhone, { CheckThatPhoneError } from 'checkthatphone';

try {
  await client.lookup(phone, { checks: ['litigator'] });
} catch (err) {
  if (!(err instanceof CheckThatPhoneError)) throw err; // a timeout or a network failure

  switch (err.code) {
    case 'rate_limited':
    case 'service_busy':
      retryIn(err.retryAfter); // seconds, when the API sent them
      break;
    case 'quota_exceeded':
    case 'payment_required':
    case 'safety_limit_reached':
      pauseLookups(err.detail);
      break;
    default:
      if (err.retryable) retryIn(err.retryAfter);
      else console.error(err.code, err.requestId, err.detail);
  }
}
```

The client does not retry on its own. It gives up on a request after `timeoutMs`. A timeout or a network failure rejects with the error `fetch` throws (a `TimeoutError` or a `TypeError`), not with `CheckThatPhoneError`.

One code comes from this client and not from the API: `invalid_response`, when a 2xx answer is not a JSON object.

## Client options

```js
const client = new CheckThatPhone(apiKey, {
  timeoutMs: 15000, // per request; this is the default
  baseUrl: 'https://api.checkthatphone.com', // the default; you almost never need to change it
});
```

Keep the API key on your server. Do not call the API from browser code.

## Upgrading from 0.x

In 1.0, `client.lookup()` calls API v2 and returns a new record. The 0.x lookup is not in 1.0.

**To stay on API v1:** API v1 keeps working, and the 0.2.x releases call it. Stay on 0.2.x:

```bash
npm install checkthatphone@0.2
```

This installs the newest 0.2.x release, and `npm update` stays on 0.2.x.

**To move to v2:** follow the field-by-field [migration guide](https://checkthatphone.com/docs/migrate-to-v2). The v1 fields are in the [v1 reference](https://checkthatphone.com/docs/v1). Both pages open after you sign in to your CheckThatPhone account.

What is different in v2:

- **Checks are named in one list.** `checks: ['litigator', 'dnc_state']` takes the place of the 0.x options. `lookup()` takes `ip` and `checks`. Given any other option it throws a `TypeError` before any request, so a check is never skipped silently.
- **Real values.** v2 has booleans, numbers and nulls. In v1 most values were strings, true and false included.
- **No envelope.** `lookup()` returns the record itself.
- **Keys do not come and go.** A value that is not known is `null`, not a missing key. Only the result fields of a check depend on its `status`.
- **A check that did not run says so.** In v1 a missing field meant "not checked". In v2 read the check's `status`.
- **A number that cannot exist is a result, not a 400.** Read `number.valid` and `number.invalid_reason`. It costs 0 credits.
- **v2 recommends nothing.** `sms.line_can_receive` is a fact about the line, and litigator and do-not-call results no longer change it. Read the `compliance` results and decide yourself.
- **The number and the IP address are kept apart.** `location` describes the number and `ip_location` the IP address you sent. In v1 the location fields described the IP address when you sent one.
- **Error codes.** `err.code` is a stable code such as `rate_limited`. In 0.x it was the API's error text. `err.status`, `err.detail` and `err.retryable` are still there; `title`, `requestId` and `retryAfter` are new.

## License

MIT
