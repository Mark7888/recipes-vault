import { describe, expect, it } from 'vitest';
import { getParser } from './registry.js';

describe('getParser', () => {
  it.each(['cookpad.com', 'mindmegette.hu', 'nosalty.hu', 'receptneked.hu', 'sobors.hu', 'streetkitchen.hu'])(
    'has a parser for %s, with or without www.',
    (domain) => {
      expect(getParser(domain)?.domain).toBe(domain);
      expect(getParser(`www.${domain}`)?.domain).toBe(domain);
    },
  );

  it('has none for other sites, lookalikes included', () => {
    expect(getParser('example.com')).toBeUndefined();
    expect(getParser('nosalty.hu.evil.example')).toBeUndefined();
    expect(getParser('notnosalty.hu')).toBeUndefined();
  });
});
