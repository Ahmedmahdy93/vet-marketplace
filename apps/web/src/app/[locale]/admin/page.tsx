import { redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { adminPath } from '@/lib/admin/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

/** `/admin` itself has nothing to show: the settings are the first section. */
export default async function AdminPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  redirect({ href: adminPath('/settings'), locale });
}
