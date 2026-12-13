import { redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { productsPath } from '@/lib/catalog/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

/** `/admin/catalog` itself has nothing to show: the products are the first section. */
export default async function CatalogPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  redirect({ href: productsPath(), locale });
}
