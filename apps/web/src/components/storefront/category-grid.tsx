import { useTranslations } from 'next-intl';
import { badgeVariants } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { type CategoryChild, type CategoryNode, publicCategoryPath } from '@/lib/catalog/public';
import { cn } from '@/lib/utils';

/** Sub-categories as a row of pills. */
export function CategoryChips({
  categories,
  label,
}: {
  categories: readonly CategoryChild[];
  label: string;
}) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {categories.map((category) => (
        <li key={category.id}>
          <Link
            href={publicCategoryPath(category.slug)}
            lang={category.language}
            className={cn(badgeVariants({ variant: 'outline' }), 'py-1.5 hover:bg-accent')}
          >
            {category.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The top-level categories as cards, each with its sub-categories. */
export function CategoryGrid({ categories }: { categories: readonly CategoryNode[] }) {
  const t = useTranslations('catalog.categories');
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {categories.map((category) => (
        <li key={category.id}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>
                <Link
                  href={publicCategoryPath(category.slug)}
                  lang={category.language}
                  className="hover:underline"
                >
                  {category.name}
                </Link>
              </CardTitle>
              {category.description !== null && (
                <CardDescription>{category.description}</CardDescription>
              )}
            </CardHeader>
            {category.children.length > 0 && (
              <CardContent>
                <CategoryChips categories={category.children} label={t('subcategories')} />
              </CardContent>
            )}
          </Card>
        </li>
      ))}
    </ul>
  );
}
