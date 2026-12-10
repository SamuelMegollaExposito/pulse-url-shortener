import { describe, expect, it } from 'vitest';
import { enrichClick } from '../../src/application/services/click-enricher.js';
import { countryFromHeaders } from '../../src/shared/geo.js';
import { IpAnonymizer, truncateIp } from '../../src/shared/ip-anonymizer.js';
import { normalizeReferrer } from '../../src/shared/referrer.js';
import { parseUserAgent } from '../../src/shared/user-agent.js';

const UA = {
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  firefoxLinux: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  samsungAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
};

describe('parseUserAgent', () => {
  it.each([
    [UA.chromeWindows, { browser: 'Chrome', os: 'Windows', deviceType: 'desktop' }],
    [UA.safariIphone, { browser: 'Safari', os: 'iOS', deviceType: 'mobile' }],
    [UA.firefoxLinux, { browser: 'Firefox', os: 'Linux', deviceType: 'desktop' }],
    [UA.samsungAndroid, { browser: 'Samsung Internet', os: 'Android', deviceType: 'mobile' }],
    [UA.safariMac, { browser: 'Safari', os: 'macOS', deviceType: 'desktop' }],
    [UA.ipad, { browser: 'Safari', os: 'iOS', deviceType: 'tablet' }],
  ])('normalizes %s', (userAgent, expected) => {
    expect(parseUserAgent(userAgent)).toEqual(expected);
  });

  it('flags bots and command-line clients', () => {
    expect(parseUserAgent('curl/8.5.0').deviceType).toBe('bot');
    expect(parseUserAgent('Googlebot/2.1 (+http://www.google.com/bot.html)').browser).toBe('Bot');
  });

  it('handles empty headers', () => {
    expect(parseUserAgent('')).toEqual({ browser: 'Other', os: 'Other', deviceType: 'other' });
  });
});

describe('IP anonymization', () => {
  it.each([
    ['203.0.113.77', '203.0.113.0'],
    ['::ffff:198.51.100.23', '198.51.100.0'],
    ['2001:db8:85a3:8d3:1319:8a2e:370:7348', '2001:db8:85a3::'],
    ['2001:db8::1', '2001:db8:0::'],
    ['not-an-ip', 'not-an-ip'],
  ])('truncates %s to %s', (input, expected) => {
    expect(truncateIp(input)).toBe(expected);
  });

  it('produces a stable keyed hash that never contains the IP', () => {
    const anonymizer = new IpAnonymizer('unit-test-ip-secret');
    const hash = anonymizer.hash('203.0.113.77');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('203');
    // Same /24 network → same pseudonym; different network → different pseudonym.
    expect(anonymizer.hash('203.0.113.5')).toBe(hash);
    expect(anonymizer.hash('203.0.114.5')).not.toBe(hash);
    // A different key yields unrelated hashes (no global rainbow table).
    expect(new IpAnonymizer('another-ip-secret-value').hash('203.0.113.77')).not.toBe(hash);
  });
});

describe('normalizeReferrer', () => {
  it.each([
    [null, 'Direct'],
    ['', 'Direct'],
    ['https://www.google.es/search?q=secret+terms', 'google.es'],
    ['https://t.co/abc123', 'x.com'],
    ['https://l.facebook.com/l.php?u=x', 'facebook.com'],
    ['https://News.YCombinator.com/item?id=1', 'news.ycombinator.com'],
    ['android-app://com.slack', 'com.slack'],
    ['javascript:void(0)', 'Unknown'],
    ['not a url', 'Unknown'],
  ])('maps %s to %s', (input, expected) => {
    expect(normalizeReferrer(input)).toBe(expected);
  });
});

describe('countryFromHeaders', () => {
  it('reads trusted edge headers in priority order', () => {
    expect(countryFromHeaders({ 'cf-ipcountry': 'es' })).toBe('ES');
    expect(countryFromHeaders({ 'x-vercel-ip-country': 'DE', 'x-country-code': 'FR' })).toBe('DE');
  });

  it('ignores unknown, Tor and malformed values', () => {
    expect(countryFromHeaders({ 'cf-ipcountry': 'XX' })).toBeNull();
    expect(countryFromHeaders({ 'cf-ipcountry': 'T1' })).toBeNull();
    expect(countryFromHeaders({ 'x-country-code': 'Spain' })).toBeNull();
    expect(countryFromHeaders({})).toBeNull();
  });
});

describe('enrichClick', () => {
  it('turns a raw queued event into a database row', () => {
    const record = enrichClick({
      shortUrlId: '6f1c8f9e-0000-4000-8000-000000000001',
      clickedAt: '2026-12-10T12:00:00.000Z',
      ipHash: 'a'.repeat(64),
      userAgent: UA.safariIphone,
      referrer: 'https://www.linkedin.com/feed/',
      country: null,
    });
    expect(record).toEqual({
      shortUrlId: '6f1c8f9e-0000-4000-8000-000000000001',
      clickedAt: new Date('2026-12-10T12:00:00.000Z'),
      ipHash: 'a'.repeat(64),
      browser: 'Safari',
      os: 'iOS',
      deviceType: 'mobile',
      referrer: 'linkedin.com',
      country: 'ZZ',
    });
  });
});
