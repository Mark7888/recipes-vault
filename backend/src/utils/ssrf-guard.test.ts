import dns from 'node:dns';
import type { Agent } from 'node:http';
import type { LookupAddress } from 'node:dns';
import type { LookupFunction } from 'node:net';
import axios, { type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isBlockedAddress, safeGet, validateUrl } from './ssrf-guard.js';

/** Makes the async lookup used by validateUrl answer with `addresses`. */
function resolveTo(...addresses: string[]) {
  return vi.spyOn(dns.promises, 'lookup').mockResolvedValue(
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })) as never,
  );
}

function response(status: number, headers: Record<string, string> = {}, data = 'ok'): AxiosResponse {
  return { status, headers, data, statusText: '', config: {} } as AxiosResponse;
}

describe('isBlockedAddress', () => {
  it.each([
    // "this network", loopback, private, CGNAT, link-local (cloud metadata)
    '0.0.0.0', '0.255.255.255',
    '127.0.0.1', '127.255.255.254',
    '10.0.0.1', '10.255.255.255',
    '172.16.0.1', '172.31.255.255',
    '192.168.0.1', '192.168.255.255',
    '100.64.0.0', '100.127.255.255',
    '169.254.169.254',
    // IETF, documentation, benchmarking
    '192.0.0.8', '192.0.2.1', '198.51.100.7', '203.0.113.9', '198.18.0.1', '198.19.255.255',
    // multicast, reserved, broadcast
    '224.0.0.1', '239.255.255.255', '240.0.0.1', '255.255.255.255',
  ])('blocks the IPv4 address %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each([
    '8.8.8.8', '1.1.1.1', '93.184.216.34',
    // just outside the blocked ranges
    '9.255.255.255', '11.0.0.0',
    '172.15.255.255', '172.32.0.0',
    '100.63.255.255', '100.128.0.0',
    '169.253.255.255', '169.255.0.0',
    '192.167.255.255', '192.169.0.0',
    '198.17.255.255', '198.20.0.0',
    '223.255.255.255',
  ])('allows the public IPv4 address %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });

  it.each([
    '::', '::1', '0:0:0:0:0:0:0:1',
    'fc00::1', 'fd12:3456::1',
    'fe80::1', 'febf::1',
    // deprecated site-local, still routed internally on some networks
    'fec0::1',
    'ff02::1',
    '2001:db8::1',
  ])('blocks the IPv6 address %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each([
    // IPv4-mapped, dotted and hex, compressed and written out in full
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::FFFF:7F00:1', '0:0:0:0:0:ffff:7f00:1', '::ffff:169.254.169.254',
    // IPv4-compatible (deprecated, still parsed)
    '::127.0.0.1', '::10.0.0.1',
    // NAT64 to the metadata address and to loopback
    '64:ff9b::169.254.169.254', '64:ff9b::a9fe:a9fe', '64:ff9b::7f00:1',
  ])('blocks the IPv6 address %s that embeds a private IPv4 address', (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each(['2606:4700:4700::1111', '2a00:1450:4001:80b::200e', '::ffff:8.8.8.8', '64:ff9b::808:808'])(
    'allows the public IPv6 address %s',
    (ip) => {
      expect(isBlockedAddress(ip)).toBe(false);
    },
  );

  it.each(['', 'localhost', 'example.com', '999.1.1.1', '[::1]', 'not an ip'])(
    'blocks %j, which is not an address at all',
    (value) => {
      expect(isBlockedAddress(value)).toBe(true);
    },
  );
});

describe('validateUrl', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['file:///etc/passwd', 'ftp://example.com/', 'javascript:alert(1)', 'gopher://example.com/', 'data:text/html,hi'])(
    'rejects the non-http scheme in %s',
    async (url) => {
      await expect(validateUrl(url)).rejects.toThrow('Only http and https schemes are allowed');
    },
  );

  it.each(['', 'not a url', 'http://'])('rejects the malformed URL %j', async (url) => {
    await expect(validateUrl(url)).rejects.toThrow();
  });

  it('rejects URLs that carry credentials', async () => {
    const lookup = resolveTo('93.184.216.34');
    await expect(validateUrl('https://user:pass@example.com/')).rejects.toThrow('credentials');
    await expect(validateUrl('https://user@example.com/')).rejects.toThrow('credentials');
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each([
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5:8080/admin',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[0:0:0:0:0:ffff:7f00:1]/',
    'http://[fd00::1]/',
    // Shorthand and numeric IPv4 forms that the URL parser turns into 127.0.0.1
    'http://2130706433/',
    'http://0x7f.1/',
    'http://127.1/',
    'http://0177.0.0.1/',
  ])('rejects the private IP literal in %s without a DNS lookup', async (url) => {
    const lookup = resolveTo('93.184.216.34');
    await expect(validateUrl(url)).rejects.toThrow('private');
    expect(lookup).not.toHaveBeenCalled();
  });

  it('accepts a public IP literal', async () => {
    const url = await validateUrl('http://93.184.216.34/recipe');
    expect(url.toString()).toBe('http://93.184.216.34/recipe');
  });

  it('accepts a hostname that resolves only to public addresses', async () => {
    resolveTo('93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946');
    const url = await validateUrl('https://www.example.com/recipes/1?x=1');
    expect(url.hostname).toBe('www.example.com');
  });

  it('rejects a hostname that resolves to a private address', async () => {
    resolveTo('127.0.0.1');
    await expect(validateUrl('http://localhost/')).rejects.toThrow('private');
  });

  it('rejects a hostname when any one of its addresses is private', async () => {
    resolveTo('93.184.216.34', '10.0.0.1');
    await expect(validateUrl('https://mixed.example.com/')).rejects.toThrow('private');
  });

  it('rejects a hostname that does not resolve', async () => {
    vi.spyOn(dns.promises, 'lookup').mockRejectedValue(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }));
    await expect(validateUrl('https://nope.invalid/')).rejects.toThrow('DNS resolution failed');
  });

  it('rejects a hostname that resolves to nothing', async () => {
    resolveTo();
    await expect(validateUrl('https://empty.example.com/')).rejects.toThrow();
  });
});

describe('safeGet', () => {
  let get: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resolveTo('93.184.216.34');
    get = vi.spyOn(axios, 'get');
  });
  afterEach(() => vi.restoreAllMocks());

  it('fetches a public URL without letting axios follow redirects itself', async () => {
    get.mockResolvedValue(response(200, {}, '<html></html>'));
    const result = await safeGet<string>('https://example.com/recipe', { timeout: 1234 });

    expect(result.url).toBe('https://example.com/recipe');
    expect(result.response.data).toBe('<html></html>');
    const config = get.mock.calls[0][1];
    expect(config).toMatchObject({ maxRedirects: 0, timeout: 1234 });
    expect(config.httpAgent).toBeDefined();
    expect(config.httpsAgent).toBeDefined();
  });

  it('refuses to start when the first URL is private', async () => {
    await expect(safeGet('http://169.254.169.254/')).rejects.toThrow('private');
    expect(get).not.toHaveBeenCalled();
  });

  it('follows a redirect to another public page and reports the final URL', async () => {
    get
      .mockResolvedValueOnce(response(301, { location: 'https://cdn.example.com/final' }))
      .mockResolvedValueOnce(response(200, {}, 'final'));

    const result = await safeGet('https://example.com/start');
    expect(result.url).toBe('https://cdn.example.com/final');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('resolves a relative Location against the current URL', async () => {
    get
      .mockResolvedValueOnce(response(302, { location: '/moved?id=1' }))
      .mockResolvedValueOnce(response(200));

    const result = await safeGet('https://example.com/a/b');
    expect(get.mock.calls[1][0]).toBe('https://example.com/moved?id=1');
    expect(result.url).toBe('https://example.com/moved?id=1');
  });

  it.each([
    'http://169.254.169.254/latest/meta-data/',
    'http://127.0.0.1:3000/api/admin',
    'http://[::1]/',
    'file:///etc/passwd',
  ])('refuses a redirect to %s', async (location) => {
    get.mockResolvedValueOnce(response(302, { location }));
    await expect(safeGet('https://example.com/')).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('refuses a redirect to a hostname that resolves to a private address', async () => {
    vi.mocked(dns.promises.lookup)
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as never)
      .mockResolvedValueOnce([{ address: '10.1.2.3', family: 4 }] as never);
    get.mockResolvedValueOnce(response(302, { location: 'https://internal.example.com/' }));

    await expect(safeGet('https://example.com/')).rejects.toThrow('private');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('follows up to five redirects and gives up on the sixth', async () => {
    let n = 0;
    get.mockImplementation(async () => response(302, { location: `https://example.com/${++n}` }));
    await expect(safeGet('https://example.com/0')).rejects.toThrow('Too many redirects');
    expect(get).toHaveBeenCalledTimes(6);

    get.mockReset();
    n = 0;
    get.mockImplementation(async () =>
      n < 5 ? response(302, { location: `https://example.com/${++n}` }) : response(200),
    );
    await expect(safeGet('https://example.com/0')).resolves.toMatchObject({ url: 'https://example.com/5' });
  });

  it('treats a 3xx without a Location as the final answer', async () => {
    get.mockResolvedValue(response(304));
    const result = await safeGet('https://example.com/');
    expect(result.response.status).toBe(304);
  });
});

/**
 * The connect-time check is what actually enforces the guard: validateUrl's
 * lookup can be answered differently from the one the socket makes (DNS
 * rebinding), so the agents must refuse private answers themselves.
 */
describe('connect-time lookup', () => {
  afterEach(() => vi.restoreAllMocks());

  async function agentLookup(): Promise<LookupFunction> {
    resolveTo('93.184.216.34');
    const get = vi.spyOn(axios, 'get').mockResolvedValue(response(200));
    await safeGet('https://example.com/');
    const agent = get.mock.calls[0][1]?.httpsAgent as Agent & { options: { lookup?: LookupFunction } };
    const lookup = agent.options.lookup;
    expect(lookup).toBeTypeOf('function');
    return lookup!;
  }

  function systemLookupAnswers(...addresses: string[]) {
    vi.spyOn(dns, 'lookup').mockImplementation(((_host: string, _opts: unknown, cb: (...args: unknown[]) => void) => {
      cb(null, addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));
    }) as never);
  }

  function run(lookup: LookupFunction, all: boolean) {
    return new Promise<{ err: NodeJS.ErrnoException | null; address: string | LookupAddress[] }>((resolve) => {
      lookup('rebind.example.com', { all } as never, ((err: NodeJS.ErrnoException | null, address: string | LookupAddress[]) =>
        resolve({ err, address })) as never);
    });
  }

  it('refuses a private answer even though the earlier check saw a public one', async () => {
    const lookup = await agentLookup();
    systemLookupAnswers('127.0.0.1');
    const { err } = await run(lookup, false);
    expect(err?.code).toBe('ESSRF');
  });

  it('refuses when any answer is private', async () => {
    const lookup = await agentLookup();
    systemLookupAnswers('93.184.216.34', '::ffff:10.0.0.1');
    const { err } = await run(lookup, true);
    expect(err?.code).toBe('ESSRF');
  });

  it('passes public answers through in both lookup shapes', async () => {
    const lookup = await agentLookup();
    systemLookupAnswers('93.184.216.34', '2606:2800:220:1::1');

    const single = await run(lookup, false);
    expect(single.err).toBeNull();
    expect(single.address).toBe('93.184.216.34');

    const list = await run(lookup, true);
    expect(list.err).toBeNull();
    expect(list.address).toEqual([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1::1', family: 6 },
    ]);
  });
});
