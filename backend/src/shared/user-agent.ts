import UAParser from 'ua-parser-js';

/** Normalized client characteristics extracted from a `User-Agent` header. */
export interface ParsedUserAgent {
  browser: string;
  os: string;
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'bot' | 'other';
}

const BOT_PATTERN = /bot|crawl|spider|slurp|preview|facebookexternalhit|curl|wget|httpclient/i;

/** Collapses vendor-specific browser names into the labels shown on the dashboard. */
const BROWSER_ALIASES: Record<string, string> = {
  'Mobile Safari': 'Safari',
  'Mobile Firefox': 'Firefox',
  'Chrome WebView': 'Chrome',
  'Chrome Headless': 'Chrome',
  'Samsung Browser': 'Samsung Internet',
  'Opera Touch': 'Opera',
};

const OS_ALIASES: Record<string, string> = {
  'Mac OS': 'macOS',
  'Chromium OS': 'ChromeOS',
  Ubuntu: 'Linux',
  Debian: 'Linux',
  Fedora: 'Linux',
};

/**
 * Parses a raw `User-Agent` string into browser, operating system and device class.
 *
 * @param userAgent - Raw header value (may be empty).
 * @returns Normalized labels; unknown values become `"Other"`.
 *
 * @description Parsing is CPU-bound regex work, so it runs in the analytics worker and never on
 * the redirect hot path.
 */
export function parseUserAgent(userAgent: string): ParsedUserAgent {
  if (userAgent.trim().length === 0) {
    return { browser: 'Other', os: 'Other', deviceType: 'other' };
  }
  if (BOT_PATTERN.test(userAgent)) {
    return { browser: 'Bot', os: 'Other', deviceType: 'bot' };
  }

  const result = new UAParser(userAgent).getResult();
  const browserName = result.browser.name ?? 'Other';
  const osName = result.os.name ?? 'Other';

  let deviceType: ParsedUserAgent['deviceType'];
  switch (result.device.type) {
    case 'mobile':
      deviceType = 'mobile';
      break;
    case 'tablet':
      deviceType = 'tablet';
      break;
    case undefined:
      deviceType = 'desktop';
      break;
    default:
      deviceType = 'other';
  }

  return {
    browser: (BROWSER_ALIASES[browserName] ?? browserName).slice(0, 50),
    os: (OS_ALIASES[osName] ?? osName).slice(0, 50),
    deviceType,
  };
}
