import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DeliveryFilterForm } from '@/components/notifications/delivery-filter-form';
import { DeliveryRow } from '@/components/notifications/delivery-row';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { deliveriesHref, deliveriesPath, deliveryFilterFrom } from '@/lib/notifications/forms';
import { loadDeliveries } from '@/lib/notifications/server';
import { requireStaff } from '@/lib/admin/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.notifications.deliveries' });
  return { title: t('title') };
}

/** Every message sent or attempted, newest first, with masked addresses. */
export default async function DeliveriesPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = deliveryFilterFrom(await searchParams);
  const [{ deliveries, nextCursor }, t] = await Promise.all([
    loadDeliveries(locale, filter),
    getTranslations('admin.notifications.deliveries'),
  ]);
  await requireStaff(locale, deliveriesPath());

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <DeliveryFilterForm filter={filter} />
      {deliveries.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {deliveries.map((delivery) => (
            <DeliveryRow key={delivery.id} delivery={delivery} />
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={deliveriesHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
