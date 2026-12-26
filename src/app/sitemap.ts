import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/db';
import { cached } from '@/lib/cached';
import { slugify } from '@/lib/slug';
import { getAlternativeProducts } from '@/lib/alternatives';
import { CATEGORIES } from '@/lib/constants';

// Query the deployed database at request time, not while building the image.
export const dynamic = 'force-dynamic';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://selfhostfind.vercel.app';

// One row per app detail page. We use the latest pushedAt as lastModified so search engines
// know when to come back; pages for unreachable repos are excluded so Google doesn't index
// dead content.
const getSitemapApps = cached('sitemap-apps', 1, () => prisma.application.findMany({
  where: { hidden: false, repository: { unreachable: false } },
  select: { slug: true, repository: { select: { pushedAt: true } } },
}));

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const apps = await getSitemapApps();

  const appEntries: MetadataRoute.Sitemap = apps.map((a) => ({
      url: `${SITE_URL}/apps/${a.slug}`,
      lastModified: a.repository.pushedAt,
      changeFrequency: 'weekly',
      priority: 0.8,
    }));

  // Category landing pages — each one is a long-tail SEO target ("self-hosted media server",
  // "self-hosted password manager", etc.). Static list, so we can hardcode them.
  const now = new Date();

  const categoryEntries: MetadataRoute.Sitemap = CATEGORIES.map((slug) => ({
    url: `${SITE_URL}/category/${slugify(slug)}`,
    changeFrequency: 'daily',
    priority: 0.7,
  }));

  // Capability tags — same SEO treatment as category pages, scoped to popular long-tail
  // queries like "self-hosted docker compose apps" and "arm64 self-hosted".
  const tagSlugs = ['docker-compose', 'docker', 'arm64', 'nas-friendly'];
  const tagEntries: MetadataRoute.Sitemap = tagSlugs.map((slug) => ({
    url: `${SITE_URL}/tag/${slug}`,
    changeFrequency: 'daily',
    priority: 0.7,
  }));

  const categoryIndex: MetadataRoute.Sitemap[number] = {
    url: `${SITE_URL}/category`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.6,
  };

  return [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/?sort=trending`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/?sort=newest`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/llms-full.txt`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.5,
    },
    categoryIndex,
    ...categoryEntries,
    {
      url: `${SITE_URL}/tag`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    { url: `${SITE_URL}/alternatives`, changeFrequency: 'daily', priority: 0.7 },
    ...(await getAlternativeProducts()).map((product) => ({ url: `${SITE_URL}/alternatives/${product.slug}`, changeFrequency: 'daily' as const, priority: 0.7 })),
    ...tagEntries,
    ...appEntries,
  ];
}
