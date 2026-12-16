import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import CheckThatPhoneDefault, {
  CheckThatPhone,
  CheckThatPhoneError,
  VERSION,
  type CheckStatus,
  type LineType,
  type LookupResult,
  type NumberInfo,
} from '../src/index';
import fixtures from './fixtures/v2.json';
import pkg from '../package.json';

/** The example answers in fixtures/v2.json were produced by the API's own code. */
const example = (id: string) => {
  const found = fixtures.lookup_examples.find((e) => e.id === id);
  if (!found) throw new Error(`no fixture ${id}`);
  return found;
};

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const fn = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers })
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

const sentBody = (fn: ReturnType<typeof mockFetch>) => JSON.parse(String(fn.mock.calls[0]![1]!.body));
const sentHeaders = (fn: ReturnType<typeof mockFetch>) => fn.mock.calls[0]![1]!.headers as Record<string, string>;

afterEach(() => vi.unstubAllGlobals());

describe('client', () => {
  it('requires an api key', () => {
    expect(() => new CheckThatPhone('')).toThrow(/apiKey/);
  });

  it('has the version of package.json, and the default export is the class', () => {
    expect(VERSION).toBe(pkg.version);
    expect(CheckThatPhoneDefault).toBe(CheckThatPhone);
  });
});

describe('lookup (API v2)', () => {
  it('posts the phone to /v2/lookup and returns the record as the API sent it', async () => {
    const { response } = example('mobile');
    const fn = mockFetch(200, response);
    const result = await new CheckThatPhone('ctp_live_test').lookup('2125550100');

    expect(result).toEqual(response);
    expect(result.number.line_type).toBe('mobile');
    expect(result.sms.line_can_receive).toBe(true);
    expect(result.meta.credits.total).toBe(0);

    const [url, init] = fn.mock.calls[0]!;
    expect(url).toBe('https://api.checkthatphone.com/v2/lookup');
    expect(init!.method).toBe('POST');
    expect(sentBody(fn)).toEqual({ phone: '2125550100' });
    expect(sentHeaders(fn)).toEqual({
      authorization: 'Bearer ctp_live_test',
      'content-type': 'application/json',
      'user-agent': `checkthatphone-node/${VERSION}`,
    });
    expect(init!.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends ip and checks', async () => {
    const fn = mockFetch(200, example('litigator').response);
    await new CheckThatPhone('k').lookup('(212) 555-0104', {
      ip: '203.0.113.7',
      checks: ['litigator', 'dnc_state', 'dnc_complainer'],
    });
    expect(sentBody(fn)).toEqual({
      phone: '(212) 555-0104',
      ip: '203.0.113.7',
      checks: ['litigator', 'dnc_state', 'dnc_complainer'],
    });
  });

  it('passes a check name it does not know to the API, which is the one to refuse it', async () => {
    const fn = mockFetch(400, fixtures.problem_example);
    const err = await new CheckThatPhone('k').lookup('2125550100', { checks: ['litigater'] }).catch((e) => e);
    expect(sentBody(fn).checks).toEqual(['litigater']);
    expect(err.code).toBe('unknown_check');
  });

  it('reads a litigator match from a check that ran', async () => {
    mockFetch(200, example('litigator').response);
    const { compliance, sms } = await new CheckThatPhone('k').lookup('2125550104', { checks: ['litigator'] });
    expect(compliance.litigator.status).toBe('checked');
    expect(compliance.litigator.match).toBe(true);
    expect(compliance.litigator.type).toBe('litigator');
    expect(compliance.litigator.name).toBe('Test Litigator');
    expect(compliance.dnc_state).toEqual({ status: 'checked', listed: false });
    // A compliance result never changes the fact about the line.
    expect(sms.line_can_receive).toBe(true);
  });

  it('a check that did not run has a status and no result', async () => {
    mockFetch(200, example('deactivated').response);
    const result = await new CheckThatPhone('k').lookup('6155550103', { checks: ['dnc_state'] });
    expect(result.compliance.dnc_state.status).toBe('not_covered');
    expect(result.compliance.dnc_state.listed).toBeUndefined();
    expect(result.compliance.litigator.status).toBe('not_requested');
    expect(result.compliance.litigator.match).toBeUndefined();
    expect(result.sms.reasons).toEqual(['recently_deactivated']);
    expect(result.number.deactivation_date).toBe('2026-11-09');
  });

  it('reads a text-enabled landline', async () => {
    mockFetch(200, example('landline').response);
    const result = await new CheckThatPhone('k').lookup('2125550102', { checks: ['landline_sms'] });
    expect(result.number.line_type).toBe('landline');
    expect(result.sms.landline).toEqual({ status: 'checked', enabled: true, provider: 'Test Messaging' });
    expect(result.sms.line_can_receive).toBe(true);
  });

  it('a number that is not assigned has a null carrier', async () => {
    mockFetch(200, example('unassigned').response);
    const result = await new CheckThatPhone('k').lookup('4165550106', { checks: ['litigator'] });
    expect(result.number.valid).toBe(false);
    expect(result.number.invalid_reason).toBe('not_assigned');
    expect(result.carrier).toBeNull();
    expect(result.location.country).toBe('CA');
  });

  it('a number that cannot exist is a record, not an error', async () => {
    mockFetch(200, example('impossible').response);
    const result = await new CheckThatPhone('k').lookup('212-055-1234');
    expect(result.number.valid).toBe(false);
    expect(result.number.invalid_reason).toBe('exchange_starts_0_or_1');
    expect(result.number.e164).toBeNull();
    expect(result.sms).toMatchObject({ line_can_receive: false, reasons: ['invalid_number'] });
    expect(result.meta.credits.total).toBe(0);
  });

  it('keeps a field and a value this version does not know', async () => {
    const response = structuredClone(example('mobile').response) as Record<string, any>;
    response.number.line_type = 'satellite';
    response.number.new_field = 1;
    response.compliance.litigator = { status: 'paused' };
    mockFetch(200, response);
    const result = await new CheckThatPhone('k').lookup('2125550100');
    expect(result.number.line_type).toBe('satellite');
    expect((result.number as Record<string, unknown>).new_field).toBe(1);
    expect(result.compliance.litigator.status).toBe('paused');
  });

  it.each([
    ['a check name given as an option', { litigator: true }, 'litigator'],
    ['a misspelt option', { check: ['litigator'] }, 'check'],
    ['an option set to false', { someFlag: false }, 'someFlag'],
    ['an option it does not take, beside ones it does', { ip: '203.0.113.7', checks: ['dnc_state'], someFlag: true }, 'someFlag'],
  ])('refuses %s before any request, so no check is skipped silently', async (_case, options, name) => {
    const fn = mockFetch(200, example('mobile').response);
    const err = await new CheckThatPhone('k').lookup('2125550100', options as object).catch((e) => e);
    expect(err).toBeInstanceOf(TypeError);
    expect(err.message).toBe(
      `CheckThatPhone: "${name}" is not an option lookup() takes in 1.0. Its options are "ip" and "checks". See "Upgrading from 0.x" in the README.`
    );
    expect(fn).not.toHaveBeenCalled();
  });

  it('ignores an option that is undefined', async () => {
    const fn = mockFetch(200, example('mobile').response);
    const options = { ip: undefined, checks: undefined, someFlag: undefined } as object;
    await new CheckThatPhone('k').lookup('2125550100', options);
    expect(sentBody(fn)).toEqual({ phone: '2125550100' });
  });

  it('uses the baseUrl option, without its trailing slash', async () => {
    const fn = mockFetch(200, example('mobile').response);
    const client = new CheckThatPhone('k', { baseUrl: 'http://localhost:8787/' });
    await client.lookup('2125550100');
    await client.numberInfo('2125550100');
    expect(fn.mock.calls.map((c) => c[0])).toEqual([
      'http://localhost:8787/v2/lookup',
      'http://localhost:8787/v2/number-info/2125550100',
    ]);
  });

  it('gives up after timeoutMs with the error fetch throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
          })
      )
    );
    const client = new CheckThatPhone('k', { timeoutMs: 10 });
    for (const call of [client.lookup('2125550100'), client.numberInfo('2125550100')]) {
      const err = await call.catch((e) => e);
      expect(err).not.toBeInstanceOf(CheckThatPhoneError);
      expect(err.name).toBe('TimeoutError');
    }
  });
});

describe('errors (API v2 problem details)', () => {
  it('exposes status, code, title, detail and the request id', async () => {
    mockFetch(400, fixtures.problem_example, {
      'content-type': 'application/problem+json; charset=utf-8',
      'x-request-id': 'req_3f9c2a71b04e4d5a9c1e',
    });
    const err = await new CheckThatPhone('k').lookup('2125550100', { checks: ['litigater'] }).catch((e) => e);
    expect(err).toBeInstanceOf(CheckThatPhoneError);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('CheckThatPhoneError');
    expect(err.status).toBe(400);
    expect(err.code).toBe('unknown_check');
    expect(err.title).toBe('Unknown check');
    expect(err.detail).toBe(fixtures.problem_example.detail);
    expect(err.requestId).toBe('req_3f9c2a71b04e4d5a9c1e');
    expect(err.retryAfter).toBeUndefined();
    expect(err.retryable).toBe(false);
    expect(err.message).toBe(`unknown_check: ${fixtures.problem_example.detail}`);
  });

  it('a problem with no detail uses its title in the message', async () => {
    mockFetch(401, { type: 'about:blank', title: 'Unauthorized', status: 401, code: 'unauthorized' });
    const err = await new CheckThatPhone('k').numberInfo('2125550100').catch((e) => e);
    expect(err.code).toBe('unauthorized');
    expect(err.detail).toBeUndefined();
    expect(err.message).toBe('unauthorized: Unauthorized');
  });

  it.each([
    [429, 'rate_limited', '60', 60, true],
    [429, 'quota_exceeded', '3600', 3600, false],
    [503, 'service_busy', '5', 5, true],
    [502, 'upstream_error', undefined, undefined, true],
    [502, 'lookup_timeout', undefined, undefined, true],
    [402, 'payment_required', undefined, undefined, false],
    [402, 'safety_limit_reached', undefined, undefined, false],
    [401, 'unauthorized', undefined, undefined, false],
  ])('%i %s: retryAfter and retryable', async (status, code, retryAfterHeader, retryAfter, retryable) => {
    mockFetch(
      status,
      { type: 'about:blank', title: 'T', status, code },
      retryAfterHeader ? { 'retry-after': retryAfterHeader } : {}
    );
    const err = await new CheckThatPhone('k').lookup('2125550100').catch((e) => e);
    expect(err.status).toBe(status);
    expect(err.code).toBe(code);
    expect(err.retryAfter).toBe(retryAfter);
    expect(err.retryable).toBe(retryable);
  });

  it('reads a Retry-After sent as a date', async () => {
    const inThirtySeconds = new Date(Date.now() + 30_000).toUTCString();
    mockFetch(503, { title: 'Service busy', status: 503, code: 'service_busy' }, { 'retry-after': inThirtySeconds });
    const err = await new CheckThatPhone('k').lookup('2125550100').catch((e) => e);
    expect(err.retryAfter).toBeGreaterThan(27);
    expect(err.retryAfter).toBeLessThanOrEqual(30);
  });

  it('an error that is not a problem document falls back to its error text, then to the status', async () => {
    mockFetch(404, { error: 'Not Found' });
    const notFound = await new CheckThatPhone('k').lookup('2125550100').catch((e) => e);
    expect(notFound).toBeInstanceOf(CheckThatPhoneError);
    expect(notFound.status).toBe(404);
    expect(notFound.code).toBe('Not Found');
    expect(notFound.title).toBeUndefined();

    mockFetch(502, '<html>Bad gateway</html>');
    const html = await new CheckThatPhone('k').numberInfo('2125550100').catch((e) => e);
    expect(html.status).toBe(502);
    expect(html.code).toBe('HTTP 502');
    expect(html.retryable).toBe(true);
  });

  it('a 2xx answer that is not a JSON object is an error, not an empty record', async () => {
    mockFetch(200, '<html>Sign in to the network</html>');
    const err = await new CheckThatPhone('k').lookup('2125550100').catch((e) => e);
    expect(err).toBeInstanceOf(CheckThatPhoneError);
    expect(err.code).toBe('invalid_response');
    expect(err.retryable).toBe(false);
  });
});

describe('numberInfo', () => {
  it('gets /v2/number-info/{phone} with the number encoded, and returns the answer', async () => {
    const fn = mockFetch(200, fixtures.number_info_example.response);
    const info = await new CheckThatPhone('ctp_live_test').numberInfo('+1 (416) 555-0100');

    expect(info).toEqual(fixtures.number_info_example.response);
    expect(info.number.possible).toBe(true);
    expect(info.area_code?.region).toBe('ON');
    expect(info.time_zones[0]?.name).toBe('America/Toronto');

    const [url, init] = fn.mock.calls[0]!;
    expect(url).toBe('https://api.checkthatphone.com/v2/number-info/%2B1%20(416)%20555-0100');
    expect(init!.method).toBe('GET');
    expect(init!.body).toBeUndefined();
    expect(sentHeaders(fn)).toEqual({
      authorization: 'Bearer ctp_live_test',
      'user-agent': `checkthatphone-node/${VERSION}`,
    });
  });

  it('throws the API error for a key that is wrong', async () => {
    mockFetch(401, { type: 'about:blank', title: 'Unauthorized', status: 401, code: 'unauthorized', detail: 'The API key is missing, malformed, invalid or revoked.' });
    const err = await new CheckThatPhone('wrong').numberInfo('4165550100').catch((e) => e);
    expect(err).toBeInstanceOf(CheckThatPhoneError);
    expect(err.status).toBe(401);
    expect(err.code).toBe('unauthorized');
  });
});

// Checked by `npm run typecheck`; at run time these only have to not throw.
describe('types', () => {
  it('the methods return the typed records', () => {
    const client = new CheckThatPhone('k');
    expectTypeOf(client.lookup).returns.resolves.toEqualTypeOf<LookupResult>();
    expectTypeOf(client.numberInfo).returns.resolves.toEqualTypeOf<NumberInfo>();
  });

  it('vocabularies are open: known values and any other string', () => {
    const known: LineType = 'mobile';
    const unknown: LineType = 'satellite';
    const status: CheckStatus = 'paused';
    expect([known, unknown, status]).toHaveLength(3);
    expectTypeOf<LineType>().toExtend<string>();

    const client = new CheckThatPhone('k');
    // A check name this version does not list still compiles.
    expectTypeOf(client.lookup).toBeCallableWith('2125550100', { checks: ['litigator', 'some_new_check'] });
    expectTypeOf(client.lookup).toBeCallableWith('2125550100', { ip: '203.0.113.7' });
    const readonlyChecks = ['dnc_state', 'dnc_complainer'] as const;
    expectTypeOf(client.lookup).toBeCallableWith('2125550100', { checks: readonlyChecks });
  });

  it('a check result is readable without narrowing, and may be undefined', () => {
    type Litigator = LookupResult['compliance']['litigator'];
    expectTypeOf<Litigator['match']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<Litigator['name']>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<LookupResult['sms']['landline']['enabled']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<LookupResult['carrier']>().toBeNullable();
    expectTypeOf<LookupResult['ip_location']>().toBeNullable();
  });

  it('an option lookup does not take does not compile', () => {
    const client = new CheckThatPhone('k');
    mockFetch(200, {});
    // @ts-expect-error lookup takes `ip` and `checks`; a check is named in `checks`
    client.lookup('2125550100', { litigator: true }).catch(() => undefined);
  });

  it('the types name exactly the keys the API sends', () => {
    // Each literal is type-checked key by key (a key the type lacks, or one it
    // requires and the literal omits, fails `npm run typecheck`) and must
    // equal a real answer.
    const record: LookupResult = {
      number: {
        e164: '+12125550104',
        national: '(212) 555-0104',
        international: '+1 212-555-0104',
        rfc3966: 'tel:+1-212-555-0104',
        valid: true,
        invalid_reason: null,
        line_type: 'mobile',
        ported: false,
        deactivation_date: null,
        original_carrier: null,
        test_number: true,
      },
      carrier: {
        name: 'Test Wireless',
        brand: 'Test Wireless',
        voip_provider: false,
        voip_wholesale: false,
        ocn: 'TEST',
        lrn: '2125550104',
        category: 'WIRELESS',
      },
      sms: { line_can_receive: true, reasons: [], landline: { status: 'not_requested' } },
      compliance: {
        litigator: { status: 'checked', match: true, type: 'litigator', name: 'Test Litigator' },
        dnc_state: { status: 'checked', listed: false },
        dnc_complainer: { status: 'checked', listed: false },
      },
      location: {
        country: 'US',
        region: 'NY',
        regions: ['NY'],
        city: null,
        rate_center: null,
        time_zones: [{ name: 'America/New_York', utc_offset: '-05:00' }],
      },
      ip_location: null,
      meta: {
        checked_at: '2026-11-23T15:04:05Z',
        credits: { total: 0, lookup: 0, litigator: 0, landline_sms: 0 },
        request_id: 'req_3f9c2a71b04e4d5a9c1e',
      },
    };
    expect(record).toEqual(example('litigator').response);

    const landline: LookupResult['sms']['landline'] = { status: 'checked', enabled: true, provider: 'Test Messaging' };
    expect(landline).toEqual(example('landline').response.sms.landline);

    const info: NumberInfo = {
      number: {
        possible: true,
        invalid_reason: null,
        e164: '+14165550100',
        national: '(416) 555-0100',
        international: '+1 416-555-0100',
        rfc3966: 'tel:+1-416-555-0100',
        test_number: true,
      },
      area_code: {
        code: '416',
        known: true,
        in_service: true,
        in_service_from: null,
        kind: 'geographic',
        country: 'CA',
        region: 'ON',
        regions: ['ON'],
      },
      time_zones: [{ name: 'America/Toronto', utc_offset: '-05:00' }],
      meta: { checked_at: '2026-11-23T15:04:05Z', credits_used: 0, area_code_data_date: '2026-11-22' },
    };
    expect(info).toEqual(fixtures.number_info_example.response);
  });
});
