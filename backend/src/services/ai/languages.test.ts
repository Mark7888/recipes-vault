import { describe, expect, it } from 'vitest';
import {
  AI_LANGUAGES,
  DEFAULT_AI_LANGUAGE,
  getLanguageName,
  isSupportedLanguage,
  resolveAcceptLanguage,
  resolveLanguageTag,
} from './languages.js';

describe('the language list', () => {
  it('has unique codes and starts with the default', () => {
    const codes = AI_LANGUAGES.map((l) => l.code.toLowerCase());
    expect(new Set(codes).size).toBe(codes.length);
    expect(AI_LANGUAGES[0].code).toBe(DEFAULT_AI_LANGUAGE);
  });
});

describe('isSupportedLanguage / getLanguageName', () => {
  it('matches codes case-insensitively', () => {
    expect(isSupportedLanguage('hu')).toBe(true);
    expect(isSupportedLanguage('ZH-hant')).toBe(true);
    expect(isSupportedLanguage('xx')).toBe(false);
    expect(getLanguageName('PT-br')).toBe('Brazilian Portuguese');
  });

  it('falls back to English for an unknown code instead of failing the request', () => {
    expect(getLanguageName('xx')).toBe('English');
    expect(getLanguageName('')).toBe('English');
  });
});

describe('resolveLanguageTag', () => {
  it.each([
    ['hu', 'hu'],
    ['HU', 'hu'],
    ['de-AT', 'de'],
    ['en-GB', 'en'],
    [' fr-CA ', 'fr'],
    ['pt-BR', 'pt-BR'],
    ['pt-br', 'pt-BR'],
    ['pt-PT', 'pt'],
    ['pt', 'pt'],
  ])('maps %j to %j', (tag, code) => {
    expect(resolveLanguageTag(tag)).toBe(code);
  });

  it.each([
    ['zh', 'zh'],
    ['zh-CN', 'zh'],
    ['zh-SG', 'zh'],
    ['zh-Hans', 'zh'],
    ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-MO', 'zh-Hant'],
    ['zh-Hant', 'zh-Hant'],
    ['zh-Hant-CN', 'zh-Hant'],
    // An explicit script outranks the region.
    ['zh-Hans-TW', 'zh'],
  ])('maps the Chinese tag %j to the right script, %j', (tag, code) => {
    expect(resolveLanguageTag(tag)).toBe(code);
  });

  it.each([
    ['nb-NO', 'no'],
    ['nb', 'no'],
    ['nn-NO', 'no'],
    ['fil-PH', 'tl'],
    ['iw', 'he'],
    ['in-ID', 'id'],
  ])('maps the alias %j to %j', (tag, code) => {
    expect(resolveLanguageTag(tag)).toBe(code);
  });

  it.each(['', '  ', 'xx', 'xx-YY', 'klingon'])('has no match for %j', (tag) => {
    expect(resolveLanguageTag(tag)).toBeNull();
  });
});

describe('resolveAcceptLanguage', () => {
  it.each([
    ['hu-HU,hu;q=0.9,en-US;q=0.8,en;q=0.7', 'hu'],
    ['fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5', 'fr'],
    ['en;q=0.2, hu;q=0.9', 'hu'],
    ['xx, de;q=0.5', 'de'],
    ['hu;q=0, de', 'de'],
    ['zh-TW,zh;q=0.9', 'zh-Hant'],
    ['nb-NO,nb;q=0.9,no;q=0.8', 'no'],
  ])('picks the best supported language from %j', (header, code) => {
    expect(resolveAcceptLanguage(header)).toBe(code);
  });

  it('keeps header order between equal qualities', () => {
    expect(resolveAcceptLanguage('de, fr')).toBe('de');
    expect(resolveAcceptLanguage('fr;q=0.5, de;q=0.5')).toBe('fr');
  });

  it.each([undefined, '', '*', 'xx, yy;q=0.5', 'de;q=0'])('has no match for %j', (header) => {
    expect(resolveAcceptLanguage(header)).toBeNull();
  });
});
