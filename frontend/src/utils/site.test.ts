import { describe, expect, it } from 'vitest';
import { getSiteDomain } from './site';

describe('getSiteDomain', () => {
  it('reads the host without www.', () => {
    expect(getSiteDomain('https://www.nosalty.hu/recept/x')).toBe('nosalty.hu');
    expect(getSiteDomain('http://cookpad.com/hu')).toBe('cookpad.com');
  });

  it.each([null, undefined, '', 'not a url'])('has no domain for %j', (url) => {
    expect(getSiteDomain(url)).toBeNull();
  });
});
