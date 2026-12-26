import { slugify } from '@/lib/slug';
import { buildApplicationWhere } from '@/lib/query';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { cached } from '@/lib/cached';
import { CATEGORIES } from '@/lib/constants';
import { CategoryIcon } from '@/components/CategoryIcon';

// Query the deployed database at request time, not while building the image.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'All categories',
  description: 'Browse self-hosted apps by category — Media, Backup, Passwords, Productivity, and more.',
  alternates: { canonical: '/category' },
};


const getCounts = cached('category-counts', 1, async () => {
  return Promise.all(
    CATEGORIES.map(async (c) => ({
      name: c,
      slug: slugify(c),
      count: await prisma.application.count({
        where: {
          ...buildApplicationWhere({}),
          category: c,
          repository: { unreachable: false },
        },
      }),
    })),
  );
});

export default async function CategoryIndex() {
  // One count query per category, in parallel. With 22 categories this is well within budget.
  const counts = await getCounts();
  const visible = counts;
  const total = visible.reduce((acc, c) => acc + c.count, 0);

  return (
    <div>
      <header className="mb-6">
        <p className="text-sm text-brand-600 dark:text-brand-400 font-medium mb-1">All categories</p>
        <h1 className="text-3xl font-bold tracking-tight mb-2">
          Browse self-hosted apps by category
        </h1>
        <p className="text-slate-600 dark:text-slate-400 max-w-2xl">
          {visible.length} {visible.length === 1 ? 'category' : 'categories'} ·{' '}
          {total.toLocaleString()} {total === 1 ? 'app' : 'apps'} in total. Pick a category
          to see the highest-health options first.
        </p>
      </header>

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {visible.map((c) => (
          <li key={c.slug}>
            <Link
              href={`/category/${c.slug}`}
              className="group flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-brand-500 hover:bg-slate-50 dark:hover:bg-slate-800/50 px-4 py-3 transition-colors"
            >
              <span className="shrink-0 w-9 h-9 rounded-md bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 flex items-center justify-center group-hover:bg-brand-100 dark:group-hover:bg-brand-900/60 transition-colors">
                <CategoryIcon name={c.name} className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-medium truncate">{c.name}</span>
                <span className="block text-xs text-slate-500">
                  {c.count.toLocaleString()} {c.count === 1 ? 'app' : 'apps'}
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-400 group-hover:text-brand-500 transition-colors">→</span>
            </Link>
          </li>
        ))}
      </ul>

      {total === 0 && (
        <p className="text-sm text-slate-500">
          No apps have been categorized yet — the catalog fills up after the first daily update.
        </p>
      )}
    </div>
  );
}
