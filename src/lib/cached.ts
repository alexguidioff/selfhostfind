import { unstable_cache } from 'next/cache';

// The free Neon plan allows 5 GB of transfer and 100 compute-hours a month, and blocks every
// connection once either runs out. Public pages are mostly read by crawlers, so they must be
// served from Next's cache and not query the database per request.
export const CATALOG_TAG = 'catalog';
export const DAY = 24 * 60 * 60;

// Results are stored as JSON (Dates come back as strings) and must stay under 2 MB.
// Outside the Next server (tests, pipeline) there is no cache, so the query just runs.
export function cached<A extends unknown[], R>(key: string, days: number, query: (...args: A) => Promise<R>) {
  return process.env.NEXT_RUNTIME
    ? unstable_cache(query, [key], { revalidate: days * DAY, tags: [CATALOG_TAG] })
    : query;
}
