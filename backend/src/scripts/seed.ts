import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { loadDotEnv } from '../config/load-dotenv.js';
import { createPrismaClient } from '../infrastructure/db/prisma-client.js';
import { BcryptPasswordHasher } from '../infrastructure/security/bcrypt-password-hasher.js';

/**
 * Realistic demo-data seeder.
 *
 * @description Creates a demo account, a set of campaign links and a few thousand click events
 * spread across the last 14 days so the dashboard looks alive right after `docker compose up`.
 *
 * Realism techniques:
 *  - **Deterministic PRNG** (Mulberry32) → identical data on every run, reproducible screenshots.
 *  - **Visitor pool** → each simulated visitor keeps the same IP hash, device, OS, browser and
 *    country across clicks, so "unique visitors" is meaningful.
 *  - **Traffic shape** → weekday/weekend factor, hourly curve with lunch and evening peaks,
 *    per-campaign Gaussian launch spikes and per-campaign referrer mixes.
 *
 * Usage: `npm run db:seed` (idempotent) or `npm run db:seed -- --force` (reset demo data).
 */

/** Demo credentials (documented in the README). */
export const DEMO_USER = {
  email: 'demo@pulse.dev',
  name: 'Demo User',
  password: 'DemoPass123!',
} as const;

const DAYS = 14;
const BASE_EVENTS_PER_WEIGHT = 400;
const VISITOR_POOL_SIZE = 1200;
const DAY_MS = 24 * 60 * 60 * 1000;

type Weighted<T> = ReadonlyArray<readonly [T, number]>;

interface SeedLink {
  code: string;
  title: string;
  targetUrl: string;
  isCustom: boolean;
  isActive?: boolean;
  /** Days from now until expiry; negative means already expired. */
  expiresInDays?: number;
  /** Relative traffic volume. */
  weight: number;
  /** Day offset (0 = 13 days ago … 13 = today) of the launch spike, if any. */
  peakDay?: number;
  referrers?: Weighted<string>;
}

interface Visitor {
  ipHash: string;
  os: string;
  browser: string;
  deviceType: string;
  country: string;
}

/**
 * Mulberry32 — tiny, fast 32-bit seeded PRNG.
 *
 * @param seed - Integer seed.
 * @returns A function returning floats uniformly distributed in `[0, 1)`.
 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261215);

/**
 * Picks a value from a weighted list (roulette-wheel selection).
 *
 * @param entries - `[value, weight]` tuples; weights need not sum to 1.
 * @returns The selected value.
 */
function pick<T>(entries: Weighted<T>): T {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1]![0];
}

interface Platform {
  os: string;
  deviceType: string;
  browsers: Weighted<string>;
}

/** Operating system / device / browser combinations, weighted by market share. */
const PLATFORMS: Weighted<Platform> = [
  [
    {
      os: 'Windows',
      deviceType: 'desktop',
      browsers: [
        ['Chrome', 68],
        ['Edge', 24],
        ['Firefox', 8],
      ],
    },
    30,
  ],
  [
    {
      os: 'macOS',
      deviceType: 'desktop',
      browsers: [
        ['Chrome', 52],
        ['Safari', 38],
        ['Firefox', 10],
      ],
    },
    16,
  ],
  [
    {
      os: 'Linux',
      deviceType: 'desktop',
      browsers: [
        ['Chrome', 58],
        ['Firefox', 42],
      ],
    },
    5,
  ],
  [
    {
      os: 'iOS',
      deviceType: 'mobile',
      browsers: [
        ['Safari', 86],
        ['Chrome', 14],
      ],
    },
    23,
  ],
  [{ os: 'iOS', deviceType: 'tablet', browsers: [['Safari', 100]] }, 4],
  [
    {
      os: 'Android',
      deviceType: 'mobile',
      browsers: [
        ['Chrome', 74],
        ['Samsung Internet', 19],
        ['Firefox', 7],
      ],
    },
    22,
  ],
];

const COUNTRIES: Weighted<string> = [
  ['US', 30],
  ['ES', 14],
  ['GB', 10],
  ['DE', 9],
  ['IN', 7],
  ['MX', 7],
  ['FR', 6],
  ['BR', 6],
  ['CA', 5],
  ['NL', 3],
  ['AR', 3],
];

const DEFAULT_REFERRERS: Weighted<string> = [
  ['Direct', 30],
  ['google.com', 22],
  ['x.com', 12],
  ['linkedin.com', 12],
  ['facebook.com', 8],
  ['news.ycombinator.com', 6],
  ['reddit.com', 6],
  ['github.com', 4],
];

/** Hour-of-day traffic curve (UTC): quiet nights, lunch peak, evening peak. */
const HOURS: Weighted<number> = Array.from({ length: 24 }, (_, hour) => {
  const lunch = Math.exp(-((hour - 12) ** 2) / 8);
  const evening = 1.2 * Math.exp(-((hour - 20) ** 2) / 6);
  return [hour, 0.08 + lunch + evening] as const;
});

const LINKS: SeedLink[] = [
  {
    code: 'winter26',
    title: 'Winter Campaign 2026 — Landing Page',
    targetUrl:
      'https://www.wikipedia.org/?utm_source=newsletter&utm_medium=email&utm_campaign=winter-2026',
    isCustom: true,
    weight: 1.0,
    referrers: [
      ['Direct', 45],
      ['mail.google.com', 25],
      ['outlook.live.com', 12],
      ['x.com', 10],
      ['linkedin.com', 8],
    ],
  },
  {
    code: 'holiday26',
    title: 'Holiday Sale 2026 — Deals',
    targetUrl: 'https://www.example.com/holiday-sale?utm_source=social&utm_campaign=holiday-2026',
    isCustom: true,
    weight: 1.4,
    peakDay: 10,
    referrers: [
      ['facebook.com', 28],
      ['instagram.com', 24],
      ['Direct', 20],
      ['google.com', 16],
      ['x.com', 12],
    ],
  },
  {
    code: 'Xq7pL2m',
    title: 'Engineering Blog — Redis Streams in Production',
    targetUrl: 'https://redis.io/docs/latest/develop/data-types/streams/',
    isCustom: false,
    weight: 0.8,
    peakDay: 4,
    referrers: [
      ['news.ycombinator.com', 38],
      ['reddit.com', 18],
      ['x.com', 14],
      ['Direct', 14],
      ['google.com', 16],
    ],
  },
  {
    code: 'httpdocs',
    title: 'HTTP Reference (MDN)',
    targetUrl: 'https://developer.mozilla.org/en-US/docs/Web/HTTP',
    isCustom: true,
    weight: 0.5,
  },
  {
    code: 'b8Kd2Wz',
    title: 'Webinar — Scaling PostgreSQL Indexes',
    targetUrl: 'https://www.postgresql.org/docs/current/indexes-types.html',
    isCustom: false,
    weight: 0.6,
    peakDay: 8,
    referrers: [
      ['linkedin.com', 46],
      ['Direct', 22],
      ['mail.google.com', 18],
      ['x.com', 14],
    ],
  },
  {
    code: 'R4nTq9e',
    title: 'Open Source — Fastify Repository',
    targetUrl: 'https://github.com/fastify/fastify',
    isCustom: false,
    weight: 0.7,
    referrers: [
      ['github.com', 34],
      ['reddit.com', 20],
      ['news.ycombinator.com', 16],
      ['google.com', 18],
      ['Direct', 12],
    ],
  },
  {
    code: 'jobs',
    title: 'Careers — Senior Backend Engineer',
    targetUrl: 'https://news.ycombinator.com/jobs',
    isCustom: true,
    weight: 0.35,
    referrers: [
      ['linkedin.com', 55],
      ['Direct', 25],
      ['google.com', 20],
    ],
  },
  {
    code: 'spring27',
    title: 'Spring 2027 Preview (paused)',
    targetUrl: 'https://www.example.com/spring-2027',
    isCustom: true,
    isActive: false,
    weight: 0.1,
  },
  {
    code: 'summer26',
    title: 'Summer Sale 2026 (expired)',
    targetUrl: 'https://www.example.com/summer-sale',
    isCustom: true,
    expiresInDays: -4,
    weight: 0.3,
  },
];

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function buildVisitorPool(): Visitor[] {
  return Array.from({ length: VISITOR_POOL_SIZE }, (_, index) => {
    const platform = pick(PLATFORMS);
    return {
      ipHash: sha256(`seed-visitor-${index}`),
      os: platform.os,
      deviceType: platform.deviceType,
      browser: pick(platform.browsers),
      country: pick(COUNTRIES),
    };
  });
}

/**
 * Relative traffic of each of the last {@link DAYS} days for a link.
 *
 * @param link - Link definition.
 * @param startOfWindow - Midnight (UTC) of the first day.
 * @returns One weight per day.
 */
function dailyWeights(link: SeedLink, startOfWindow: Date): number[] {
  return Array.from({ length: DAYS }, (_, day) => {
    const date = new Date(startOfWindow.getTime() + day * DAY_MS);
    const weekday = date.getUTCDay();
    const weekendFactor = weekday === 0 || weekday === 6 ? 0.6 : 1;
    const growth = 0.75 + (day / DAYS) * 0.5;
    const spike =
      link.peakDay === undefined ? 0 : 3.2 * Math.exp(-((day - link.peakDay) ** 2) / 2.5);
    const noise = 0.8 + rng() * 0.4;
    return (growth + spike) * weekendFactor * noise;
  });
}

/**
 * Generates the click events of a single link.
 *
 * @param link - Link definition.
 * @param shortUrlId - Persisted id of the link.
 * @param visitors - Shared visitor pool.
 * @param now - Upper bound for generated timestamps.
 * @returns Rows ready for `createMany`.
 */
function generateClicks(
  link: SeedLink,
  shortUrlId: string,
  visitors: Visitor[],
  now: Date,
): Prisma.ClickEventCreateManyInput[] {
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startOfWindow = new Date(startOfToday - (DAYS - 1) * DAY_MS);
  const cutoff =
    link.expiresInDays !== undefined && link.expiresInDays < 0
      ? now.getTime() + link.expiresInDays * DAY_MS
      : now.getTime();

  const days = dailyWeights(link, startOfWindow).map((weight, day) => [day, weight] as const);
  // Each link attracts a subset of the audience; some visitors come back several times.
  const audienceSize = Math.max(20, Math.round(visitors.length * (0.25 + rng() * 0.3)));
  const offset = Math.floor(rng() * visitors.length);
  const total = Math.round(link.weight * BASE_EVENTS_PER_WEIGHT);
  const rows: Prisma.ClickEventCreateManyInput[] = [];

  while (rows.length < total) {
    const day = pick(days);
    const hour = pick(HOURS);
    const timestamp =
      startOfWindow.getTime() + day * DAY_MS + hour * 3_600_000 + Math.floor(rng() * 3_600_000);
    if (timestamp > cutoff) continue;

    // Squaring the roll skews selection towards "loyal" (returning) visitors.
    const visitor = visitors[(offset + Math.floor(rng() ** 2 * audienceSize)) % visitors.length]!;
    rows.push({
      shortUrlId,
      clickedAt: new Date(timestamp),
      ipHash: visitor.ipHash,
      browser: visitor.browser,
      os: visitor.os,
      deviceType: visitor.deviceType,
      country: visitor.country,
      referrer: pick(link.referrers ?? DEFAULT_REFERRERS),
    });
  }
  return rows;
}

/**
 * Seeds the database.
 *
 * @param force - When `true`, an existing demo account (and its data) is wiped first.
 */
async function seed(force: boolean): Promise<void> {
  loadDotEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not defined');

  const prisma = createPrismaClient(databaseUrl);
  try {
    const existing = await prisma.user.findUnique({ where: { email: DEMO_USER.email } });
    if (existing && !force) {
      console.info(`Demo data already present (${DEMO_USER.email}); use --force to reset.`);
      return;
    }
    if (existing) {
      await prisma.user.delete({ where: { id: existing.id } });
    }

    const now = new Date();
    const hasher = new BcryptPasswordHasher(10);
    const user = await prisma.user.create({
      data: {
        email: DEMO_USER.email,
        name: DEMO_USER.name,
        passwordHash: await hasher.hash(DEMO_USER.password),
        createdAt: new Date(now.getTime() - 30 * DAY_MS),
      },
    });

    const visitors = buildVisitorPool();
    let totalClicks = 0;

    for (const [index, link] of LINKS.entries()) {
      const shortUrl = await prisma.shortUrl.create({
        data: {
          code: link.code,
          title: link.title,
          targetUrl: link.targetUrl,
          isCustom: link.isCustom,
          isActive: link.isActive ?? true,
          expiresAt:
            link.expiresInDays === undefined
              ? null
              : new Date(now.getTime() + link.expiresInDays * DAY_MS),
          userId: user.id,
          createdAt: new Date(now.getTime() - (DAYS + 1) * DAY_MS + index * 60_000),
        },
      });

      const clicks = generateClicks(link, shortUrl.id, visitors, now);
      for (let start = 0; start < clicks.length; start += 1000) {
        await prisma.clickEvent.createMany({ data: clicks.slice(start, start + 1000) });
      }
      await prisma.shortUrl.update({
        where: { id: shortUrl.id },
        data: { clickCount: clicks.length },
      });
      totalClicks += clicks.length;
    }

    console.info(
      `Seed completed: user=${DEMO_USER.email} links=${LINKS.length} clicks=${totalClicks}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

seed(process.argv.includes('--force')).catch((error: unknown) => {
  console.error('Seed failed', error);
  process.exit(1);
});
