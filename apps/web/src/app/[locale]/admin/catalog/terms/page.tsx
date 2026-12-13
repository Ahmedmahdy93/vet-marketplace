import { redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { termsPath } from '@/lib/catalog/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

/** `/admin/catalog/terms` opens on the categories. */
export default async function TermsIndexPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  redirect({ href: termsPath('categories'), locale });
}
