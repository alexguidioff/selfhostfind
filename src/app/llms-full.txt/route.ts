import { buildApplicationWhere } from '@/lib/query';
import { prisma } from '@/lib/db';
import { cached } from '@/lib/cached';

// Machine-readable dump of every cataloged app, in Markdown. Designed to be fetched by LLM
// crawlers (GPTBot, ClaudeBot, PerplexityBot, etc.) when answering questions about
// self-hosted software. We keep it as a dynamic route (not a static file) so the data is
// always current without a redeploy.
//
// Format spec: https://llmstxt.org — extended here with structured "Stats" and "Links"
// sections per app so an LLM can extract facts precisely.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Cache entries are capped at 2 MB, so the dump is cached in chunks of finished Markdown.
const CHUNK = 500;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://selfhostfind.vercel.app';

const getCount = cached('llms-count', 7, () => prisma.application.count({ where: buildApplicationWhere({}) }));

const getChunk = cached('llms-chunk', 7, async (index: number) => {
  const apps = await prisma.application.findMany({
    where: buildApplicationWhere({}),
    select: {
      repositoryId: true, slug: true, name: true, shortDescription: true, category: true, subcategory: true,
      healthScore: true, verificationStatus: true, dockerSupported: true, composeSupported: true,
      amd64Supported: true, arm64Supported: true, alternativesTo: true, isNasFriendly: true,
      databases: true, ports: true, documentationUrl: true, demoUrl: true,
      repository: { select: {
        license: true, primaryLanguage: true, lastScannedAt: true, stars: true, pushedAt: true,
        latestReleaseTag: true, archived: true, repositoryUrl: true,
      } },
    },
    orderBy: [{ healthScore: 'desc' }, { name: 'asc' }, { id: 'asc' }],
    skip: index * CHUNK,
    take: CHUNK,
  });
  // Only the start of each 4 KB excerpt is printed, so only that leaves the database.
  const rows = await prisma.$queryRaw<{ id: string; excerpt: string | null }[]>`
    SELECT id, left("readmeExcerpt", 800) AS excerpt FROM "Repository"
    WHERE id = ANY(${apps.map((app) => app.repositoryId)})`;
  const excerpts = new Map(rows.map((row) => [row.id, row.excerpt]));

  const lines: string[] = [];
  for (const app of apps) {
    lines.push(`## ${app.name}`);
    lines.push('');
    if (app.shortDescription) {
      lines.push(app.shortDescription);
      lines.push('');
    }
    lines.push(`- **Slug**: ${app.slug}`);
    lines.push(`- **Category**: ${app.category ?? 'Uncategorized'}`);
    if (app.subcategory) lines.push(`- **Subcategory**: ${app.subcategory}`);
    lines.push(`- **Health score**: ${Math.round(app.healthScore)}/100`);
    lines.push(`- **Verification**: ${app.verificationStatus}`);
    if (app.repository.license) lines.push(`- **License**: ${app.repository.license}`);
    if (app.repository.primaryLanguage) lines.push(`- **Language**: ${app.repository.primaryLanguage}`);
    if (app.dockerSupported) {
      lines.push(`- **Docker support**: ${app.composeSupported ? 'Docker Compose' : 'Docker only'}`);
    }
    lines.push(`- **Architectures reported (not tested)**: ${[app.amd64Supported && 'amd64', app.arm64Supported && 'arm64'].filter(Boolean).join(', ') || 'Unknown'}`);
    lines.push(`- **Last analyzed**: ${app.repository.lastScannedAt?.toISOString().slice(0, 10) ?? 'Unknown'}`);
    lines.push(`- **Stars**: ${app.repository.stars.toLocaleString()}`);
    lines.push(`- **Last commit**: ${app.repository.pushedAt.toISOString().slice(0, 10)}`);
    if (app.repository.latestReleaseTag) {
      lines.push(`- **Latest release**: ${app.repository.latestReleaseTag}`);
    }
    if (app.repository.archived) lines.push('- **Status**: ARCHIVED upstream (still works, no more updates)');
    if (app.alternativesTo.length > 0) {
      lines.push(`- **Alternative to**: ${app.alternativesTo.join(', ')}`);
    }
    if (app.isNasFriendly) lines.push('- **NAS signals**: found; compatibility not tested');
    if (app.databases.length > 0) lines.push(`- **Databases mentioned**: ${app.databases.join(', ')}`);
    if (app.ports.length > 0) lines.push(`- **Default ports**: ${app.ports.join(', ')}`);
    lines.push(`- **Profile**: ${siteUrl}/apps/${app.slug}`);
    lines.push(`- **Repository**: ${app.repository.repositoryUrl}`);
    if (app.documentationUrl) lines.push(`- **Documentation**: ${app.documentationUrl}`);
    if (app.demoUrl) lines.push(`- **Live demo**: ${app.demoUrl}`);
    if (excerpts.get(app.repositoryId)) {
      const excerpt = excerpts.get(app.repositoryId)!
        .replace(/\s+/g, ' ')
        .slice(0, 400)
        .trim();
      lines.push('');
      lines.push(`> ${excerpt}${excerpt.length === 400 ? '…' : ''}`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }
  return lines.join('\n');
});

export async function GET() {
  const total = await getCount();
  const chunks = await Promise.all(Array.from({ length: Math.ceil(total / CHUNK) }, (_, index) => getChunk(index)));

  const lines: string[] = [];
  lines.push('# SelfHostFind — Full Catalog');
  lines.push('');
  lines.push(`> ${total} apps, refreshed weekly. Source: ${siteUrl}/llms.txt`);
  lines.push('');
  lines.push('---');
  lines.push('');

  // s-maxage lets the CDN answer crawlers without running this function at all. The route
  // stays force-dynamic so the Docker image can still be built without a database.
  return new Response([lines.join('\n'), ...chunks].join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
    },
  });
}
