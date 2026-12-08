import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuditEntryCard } from '@/components/admin/audit-entry';
import { AuditFilterForm } from '@/components/admin/audit-filter-form';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { auditFilterFrom, auditLogHref } from '@/lib/admin/forms';
import { loadAuditLog, loadUserNames } from '@/lib/admin/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.auditLog' });
  return { title: t('title') };
}

export default async function AuditLogPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = auditFilterFrom(await searchParams);
  const [{ entries, nextCursor }, t] = await Promise.all([
    loadAuditLog(locale, filter),
    getTranslations('admin'),
  ]);
  const names = await loadUserNames(
    locale,
    entries.flatMap((entry) => (entry.actorId === null ? [] : [entry.actorId])),
  );
  const actorOf = (actorId: string | null) =>
    actorId === null ? t('auditLog.system') : (names.get(actorId) ?? t('unknownUser'));

  return (
    <>
      <div>
        <h2 className="text-h2">{t('auditLog.title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('auditLog.intro')}</p>
      </div>
      <AuditFilterForm filter={filter} />
      {entries.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('auditLog.empty')}
        </p>
      ) : (
        <ol className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id}>
              <AuditEntryCard entry={entry} actor={actorOf(entry.actorId)} />
            </li>
          ))}
        </ol>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={auditLogHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('auditLog.older')}
          </Link>
        </p>
      )}
    </>
  );
}
