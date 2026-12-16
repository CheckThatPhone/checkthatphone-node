/**
 * Types for API v2: the record `client.lookup()` returns, and the answer of
 * `client.numberInfo()`.
 *
 * Two rules hold for every v2 answer:
 * - A key never disappears. `null` means "not known". The one exception is
 *   the result of an optional check, present only when its status is `checked`.
 * - Fixed vocabularies are open. The known values are listed so they
 *   autocomplete, and any other string is accepted, because the API can add
 *   a value. Give your code a default branch for a value it does not know.
 */

/** Known values autocomplete; any other string is accepted. */
export type Open<Known extends string> = Known | (string & {});

// ── Request ──────────────────────────────────────────────────────────────────

/**
 * An optional check to run with a lookup.
 * - `litigator`: checks the number against our TCPA litigator database.
 *   1 credit, charged whenever it is requested.
 * - `landline_sms`: for a landline, checks whether the line is text-enabled.
 *   1 credit, charged only when the check ran (it does not run on mobile lines).
 * - `dnc_state`: checks the number against the state do-not-call lists we
 *   hold: 38 states plus DC. Free. It does not look at the federal Do Not
 *   Call registry.
 * - `dnc_complainer`: checks the number against our list of people who have
 *   lodged complaints against telemarketers. Free.
 *
 * The API refuses a name it does not know (error code `unknown_check`) and
 * looks nothing up, so a typo can never skip a check silently.
 */
export type CheckName = Open<'litigator' | 'landline_sms' | 'dnc_state' | 'dnc_complainer'>;

export interface LookupOptions {
  /**
   * The IP address (IPv4 or IPv6) of the person who gave you the number, for
   * example from your signup or lead form. Adds `ip_location` to the result.
   * It does not change `location`, which is about the number.
   */
  ip?: string;
  /** The optional checks to run. None run unless you ask. */
  checks?: readonly CheckName[];
}

// ── Vocabularies ─────────────────────────────────────────────────────────────

/**
 * What an optional check reports in its `status`.
 * - `checked`: the check ran. Its result fields are present.
 * - `not_requested`: the request did not ask for this check. Nothing is known
 *   either way.
 * - `not_applicable`: the check cannot apply to this number, for example the
 *   landline SMS check on a mobile line.
 * - `not_covered`: we have no data for this number's state or country, so a
 *   "clear" result would mean nothing.
 * - `skipped`: the check was requested and applies, but did not run for this
 *   lookup. Nothing is known either way.
 * - `error`: the check ran and failed. Treat the result as unavailable, never
 *   as clear.
 */
export type CheckStatus = Open<
  'checked' | 'not_requested' | 'not_applicable' | 'not_covered' | 'skipped' | 'error'
>;

/**
 * One optional check. Read `status` first: only `checked` carries a result.
 * With any other status the result fields are absent (`undefined`), which
 * means "not known" and never "clear".
 */
export type Check<Result> =
  | ({ status: 'checked' } & Result)
  | ({ status: Open<'not_requested' | 'not_applicable' | 'not_covered' | 'skipped' | 'error'> } & {
      [K in keyof Result]?: undefined;
    });

/**
 * The kind of line.
 * - `mobile`: on a mobile carrier.
 * - `landline`: on a landline carrier. This includes most internet phone
 *   (VoIP) numbers; `carrier.voip_provider` says which.
 * - `toll_free`: 800, 833, 844, 855, 866, 877 or 888.
 * - `premium`: 900.
 * - `non_geographic`: a code that belongs to no place, such as 500 or 700.
 * - `unknown`: not known, for example for a number that is not assigned.
 */
export type LineType = Open<'mobile' | 'landline' | 'toll_free' | 'premium' | 'non_geographic' | 'unknown'>;

/**
 * Why a number is not valid.
 * - `not_assigned`: the carrier lookup did not find the number.
 * - `wrong_length`: not 10 digits, or 11 digits that do not start with 1.
 * - `area_code_starts_0_or_1`: area codes start with 2 to 9.
 * - `area_code_is_service_code`: 211, 311 and the like are service codes,
 *   never area codes.
 * - `exchange_starts_0_or_1`: the three digits after the area code start
 *   with 2 to 9.
 */
export type InvalidReason = Open<
  | 'not_assigned'
  | 'wrong_length'
  | 'area_code_starts_0_or_1'
  | 'area_code_is_service_code'
  | 'exchange_starts_0_or_1'
>;

/**
 * Why `sms.line_can_receive` is false.
 * - `invalid_number`: the number is not assigned to anyone, or cannot exist.
 *   See `number.invalid_reason`.
 * - `not_sms_capable`: the line is a landline, and the landline SMS check has
 *   not shown it to be text-enabled.
 * - `recently_deactivated`: the carrier deactivated the number recently. See
 *   `number.deactivation_date`.
 * - `unspecified`: the lookup found the line cannot receive texts and gave no
 *   cause we can name.
 */
export type SmsReason = Open<'invalid_number' | 'not_sms_capable' | 'recently_deactivated' | 'unspecified'>;

/** How a litigator match is classed. */
export type LitigatorType = Open<'litigator' | 'plaintiff' | 'agitator'>;

/** What an area code is for. */
export type AreaCodeKind = Open<'geographic' | 'toll_free' | 'premium' | 'non_geographic'>;

/** A time zone, with its offset from UTC at the moment of the request. */
export interface TimeZone {
  /** IANA name, such as `America/New_York`. */
  name: string;
  /** For example `-05:00`. It follows daylight saving. */
  utc_offset: string | null;
}

// ── Lookup ───────────────────────────────────────────────────────────────────

/** The company a number was first assigned to. Not who serves it today. */
export interface OriginalCarrier {
  /** Named the same way as `carrier.name`, so the two can be compared. */
  name: string;
  /** One name for that company and its variants, as in `carrier.brand`. */
  brand: string | null;
  /**
   * The same company as the public numbering records list it: for a US number
   * a legal name in capitals, for a Canadian number a name such as
   * `Rogers Communications Canada Inc. (Wireless)`.
   */
  registered_name: string;
  /** That company's Operating Company Number. */
  ocn: string | null;
}

/** The carrier that serves the number now. */
export interface Carrier {
  /**
   * Carrier name, from the live carrier lookup. It is the company that holds
   * the number, so one network appears under several names (`AT&T Illinois`,
   * `AT&T Mobility`).
   */
  name: string | null;
  /**
   * One name for the carrier and its variants: `AT&T` for `AT&T Illinois`,
   * `T-Mobile` for `MetroPCS Wireless`.
   */
  brand: string | null;
  /**
   * VoIP detection, by carrier: true when the carrier is an internet-phone
   * (VoIP) provider, such as Bandwidth, Twilio or a cable phone service. It
   * describes the carrier, not the person: many real customers use these
   * numbers. Null when the lookup names no carrier.
   */
  voip_provider: boolean | null;
  /**
   * True when the carrier is one of the wholesale providers behind calling
   * and texting apps and business phone systems (Bandwidth, Twilio, Telnyx
   * and similar). A narrower fact than `voip_provider`. Null when the lookup
   * names no carrier.
   */
  voip_wholesale: boolean | null;
  /** Operating Company Number. Four characters; it can contain a letter. */
  ocn: string | null;
  /**
   * Local Routing Number: the number calls and texts are actually routed to.
   * It differs from the number itself when the number has been ported.
   */
  lrn: string | null;
  /**
   * How the carrier registry classes the company, for example `WIRELESS`,
   * `PCS`, `CLEC`, `ILEC`, `RBOC`, `IPES`. A registry class, not a line type:
   * use `number.line_type` for that.
   */
  category: string | null;
}

/** Where the IP address you sent is. It describes that address, not the number. */
export interface IpLocation {
  /** True when the IP address could be placed. When false the other fields are null. */
  located: boolean;
  /** Two-letter country code of the IP address. */
  country: string | null;
  /** State or province of the IP address. */
  region: string | null;
  city: string | null;
  /** IANA time zone of the IP address. */
  time_zone: string | null;
  /**
   * True when the IP address is in the same state or province as the number's
   * area code. Null when either is not known.
   */
  in_number_region: boolean | null;
}

/** The record `client.lookup()` returns. */
export interface LookupResult {
  /** The number itself: how to write it, whether it exists, what kind of line it is. */
  number: {
    /** E.164 form, for example `+12125551234`. Null when the number cannot exist. */
    e164: string | null;
    /** National format: `(212) 555-1234`. */
    national: string | null;
    /** International format: `+1 212-555-1234`. */
    international: string | null;
    /** As a `tel:` link: `tel:+1-212-555-1234`. */
    rfc3966: string | null;
    /**
     * True when the live carrier lookup found the number. False when the
     * number is not assigned to anyone or cannot exist. Null when the carrier
     * lookup gave no answer.
     */
    valid: boolean | null;
    /** Why the number is not valid. Null for a valid number. */
    invalid_reason: InvalidReason | null;
    /** The kind of line, from the live carrier lookup and the area code. */
    line_type: LineType;
    /**
     * True when the number has been moved to a different carrier than the one
     * it was first assigned to.
     */
    ported: boolean | null;
    /**
     * The date a carrier deactivated the number, as `YYYY-MM-DD`. It shows for
     * up to 45 days after the deactivation, then becomes null. A new
     * deactivation can take 1 to 7 days to show up.
     */
    deactivation_date: string | null;
    /** Null when we have no record. */
    original_carrier: OriginalCarrier | null;
    /**
     * True for one of the test numbers (555-0100 to 555-0199). The record is
     * then a fixed example, not a real lookup.
     */
    test_number: boolean;
  };
  /** Null for a number that is not assigned. */
  carrier: Carrier | null;
  /**
   * Whether the line can take a text message. This is a fact about the line.
   * It is not advice to send: check the compliance results and your own
   * consent records before you message anyone.
   */
  sms: {
    /**
     * True when the number is valid, on a line that takes texts (a mobile
     * line, or a landline the landline SMS check found to be text-enabled)
     * and has not been deactivated recently. Litigator and do-not-call
     * results never change it.
     */
    line_can_receive: boolean;
    /** Why `line_can_receive` is false. Empty when it is true. More than one reason can apply. */
    reasons: SmsReason[];
    /**
     * The landline SMS check (`landline_sms`). When `checked`: `enabled` is
     * true when the landline is text-enabled, and `provider` is the messaging
     * provider that serves it, when there is one.
     */
    landline: Check<{ enabled: boolean; provider: string | null }>;
  };
  /**
   * The checks you asked for, each with its own status. A check that was not
   * requested says so, so nothing looks cleared that was never checked. None
   * of these results changes `sms.line_can_receive`.
   */
  compliance: {
    /**
     * The litigator check (`litigator`). When `checked`: `match` is true when
     * the number is in our TCPA litigator database. For a match, `type` is how
     * it is classed and `name` is the name on record, when there is one.
     * Handle the name with care and do not log it without need.
     */
    litigator: Check<{ match: boolean; type: LitigatorType | null; name: string | null }>;
    /**
     * The state do-not-call check (`dnc_state`). When `checked`: `listed` is
     * true when the number is on a state do-not-call list we hold. The status
     * is `not_covered` for a number from one of the 12 states whose list we do
     * not hold (Colorado, Florida, Indiana, Louisiana, Massachusetts,
     * Mississippi, Missouri, Oklahoma, Pennsylvania, Tennessee, Texas,
     * Wyoming) and for numbers outside the US. This check does not look at
     * the federal Do Not Call registry.
     */
    dnc_state: Check<{ listed: boolean }>;
    /**
     * The complainer check (`dnc_complainer`). When `checked`: `listed` is
     * true when the number is on our complainer list.
     */
    dnc_complainer: Check<{ listed: boolean }>;
  };
  /**
   * Where the number was issued: the country, state or province of its area
   * code, and the city and rate centre of its exchange. It is not where the
   * person is now. People keep their numbers when they move, so someone with
   * a California number may live anywhere.
   */
  location: {
    /**
     * Two-letter country code: `US`, `CA`, or another country of the North
     * American Numbering Plan. Null for toll-free and other codes that belong
     * to no country.
     */
    country: string | null;
    /**
     * State, province or territory, as a two-letter code. Null when the area
     * code spans more than one (see `regions`).
     */
    region: string | null;
    /** Every state, province or territory the area code covers. Usually one. */
    regions: string[];
    /** A city for the number, when the lookup supplied one. */
    city: string | null;
    /**
     * The number's rate centre, the local calling area it was issued in. For
     * a US number it is the numbering records' abbreviation (`JERSEYCITY`);
     * for a Canadian number it is the exchange area's name (`Toronto`). Null
     * when we have no record.
     */
    rate_center: string | null;
    /** The time zones the area code covers. An area code that spans two zones lists both. */
    time_zones: TimeZone[];
  };
  /** Null when the request sent no `ip`. */
  ip_location: IpLocation | null;
  /** About the lookup itself. */
  meta: {
    /** When the lookup ran, in UTC: `2026-11-23T00:26:43Z`. */
    checked_at: string;
    credits: {
      /** Credits this lookup cost. 0 for a test number and for a number that cannot exist. */
      total: number;
      /** Of the total: the lookup itself. */
      lookup: number | null;
      /** Of the total: the litigator check. */
      litigator: number | null;
      /** Of the total: the landline SMS check. 0 when it did not run. */
      landline_sms: number | null;
    };
    /** An id for this request. Quote it when you contact support. */
    request_id: string;
  };
}

// ── Number info ──────────────────────────────────────────────────────────────

/**
 * What `client.numberInfo()` returns: what a North American number tells on
 * its own. No carrier data. 0 credits.
 */
export interface NumberInfo {
  number: {
    /**
     * True when the number passes the fixed rules of the North American
     * Numbering Plan. It does not say the number is assigned to anyone.
     */
    possible: boolean;
    /** The rule the number breaks. Null for a possible number. */
    invalid_reason: InvalidReason | null;
    e164: string | null;
    national: string | null;
    international: string | null;
    rfc3966: string | null;
    /** True for one of the test numbers (555-0100 to 555-0199). */
    test_number: boolean;
  };
  /** Null when the number is not possible. */
  area_code: {
    code: string;
    /**
     * False when our copy of the numbering plan does not have this area code.
     * It may be new. The fields below are then null.
     */
    known: boolean;
    /** True when the area code is in service. False for a code that is assigned and not yet in use. */
    in_service: boolean | null;
    /** For a code that is not in service yet: the date it starts, when one is set. */
    in_service_from: string | null;
    kind: AreaCodeKind | null;
    /** Two-letter country code. Null for toll-free and other codes that belong to no country. */
    country: string | null;
    /** State, province or territory. Null when the code spans several (see `regions`) or has none. */
    region: string | null;
    regions: string[];
  } | null;
  /** Every time zone the area code covers. */
  time_zones: TimeZone[];
  meta: {
    /** When the answer was built, in UTC. */
    checked_at: string;
    /** Always 0. */
    credits_used: number;
    /** The date of the numbering-plan data the answer was read from. */
    area_code_data_date: string | null;
  };
}
