import type { Application, Prisma, Repository } from '@prisma/client';

// readmeExcerpt is 4 KB a row and only /apps/[slug] and /llms-full.txt render it, truncated. Every other query omits it, so the shared shape leaves it
// out and the compiler stops anyone from rendering what the listing queries no longer fetch.
// Use AppWithFullRepo (assignable to this) where the excerpt really is needed.
export type AppWithRepo = Application & { repository: Omit<Repository, 'readmeExcerpt'> };
export type AppWithFullRepo = Application & { repository: Repository };

// The only columns a listing card renders. A full row is several times larger, and listings
// are the most requested pages.
export const CARD_SELECT = {
  id: true, slug: true, name: true, shortDescription: true, category: true, alternativesTo: true,
  logoUrl: true, screenshotUrls: true, dockerSupported: true, composeSupported: true,
  arm64Supported: true, verificationStatus: true, healthScore: true,
  repository: { select: { license: true, archived: true, stars: true, pushedAt: true } },
} satisfies Prisma.ApplicationSelect;
export type CardApp = Prisma.ApplicationGetPayload<{ select: typeof CARD_SELECT }>;

// Cached rows went through JSON, which turns pushedAt into a string.
export function reviveCard(app: CardApp): CardApp {
  return { ...app, repository: { ...app.repository, pushedAt: new Date(app.repository.pushedAt) } };
}

export function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  const steps: [number, string][] = [
    [60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month'],
  ];
  let value = seconds;
  for (const [divisor, name] of steps) {
    if (value < divisor) return value <= 1 ? `1 ${name} ago` : `${value} ${name}s ago`;
    value = Math.floor(value / divisor);
  }
  return value <= 1 ? '1 year ago' : `${value} years ago`;
}
