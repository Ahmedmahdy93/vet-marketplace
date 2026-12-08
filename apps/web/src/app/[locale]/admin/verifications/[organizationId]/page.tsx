import { CircleAlert, ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DecisionForm } from '@/components/admin/decision-form';
import { DetailItem } from '@/components/detail-item';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { decideVerification } from '@/lib/admin/actions';
import { adminPath } from '@/lib/admin/forms';
import { loadVerificationReview } from '@/lib/admin/server';
import { fallbackMessageKey } from '@/lib/api/problem';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Common upload types by their usual names; anything else shows its media type. */
const TYPE_NAMES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
};

const MEBIBYTE = 1_048_576;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const { organization } = await loadVerificationReview(locale, organizationId);
  return { title: organization.name };
}

export default async function VerificationReviewPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const query = await searchParams;
  const [{ organization, documents }, t, tOrganizations, tErrors, format] = await Promise.all([
    loadVerificationReview(locale, organizationId),
    getTranslations('admin.verifications'),
    getTranslations('organizations'),
    getTranslations('errors'),
    getFormatter(),
  ]);
  // The documents route sends staff back here with the status it got when a link could not be made.
  const documentStatus = typeof query.document === 'string' ? Number(query.document) : Number.NaN;
  const size = (bytes: number) =>
    bytes >= MEBIBYTE
      ? t('sizeMb', {
          value: format.number(bytes / MEBIBYTE, {
            maximumFractionDigits: 1,
            numberingSystem: 'latn',
          }),
        })
      : t('sizeKb', { value: format.number(Math.max(1, Math.round(bytes / 1024)), 'integer') });

  return (
    <>
      <div>
        <p className="text-label text-primary">
          {tOrganizations(`buyerTypes.${organization.buyerType}`)}
        </p>
        <h2 className="text-h2">{organization.name}</h2>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('details')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('taxNumber')} ltr>
              {organization.taxNumber ?? tOrganizations('fields.taxNumberNone')}
            </DetailItem>
            <DetailItem label={t('submittedAt')}>
              {format.dateTime(new Date(organization.submittedAt), 'long')}
            </DetailItem>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('documentsTitle')}</CardTitle>
          <CardDescription>{t('documentsIntro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {Number.isInteger(documentStatus) && (
            <Alert variant="destructive" icon={<CircleAlert />}>
              <AlertDescription>
                {t('documentError')}{' '}
                {tErrors(
                  `api.${fallbackMessageKey({ status: documentStatus, code: `http.${String(documentStatus)}` })}`,
                )}
              </AlertDescription>
            </Alert>
          )}
          {documents.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('noDocuments')}</p>
          ) : (
            <ul className="divide-y">
              {documents.map((document) => (
                <li
                  key={document.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-body">{t(`kinds.${document.kind}`)}</p>
                    <p className="text-caption text-muted-foreground">
                      {t('documentMeta', {
                        type: TYPE_NAMES[document.contentType] ?? document.contentType,
                        size: size(document.sizeBytes),
                        date: format.dateTime(new Date(document.createdAt), 'short'),
                      })}
                    </p>
                  </div>
                  <Link
                    href={adminPath(`/verifications/${organization.id}/documents/${document.id}`)}
                    prefetch={false}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    <ExternalLink aria-hidden="true" />
                    {t('open')}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('decision.title')}</CardTitle>
          <CardDescription>{t('decision.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <DecisionForm action={decideVerification.bind(null, locale, organization.id)} />
        </CardContent>
      </Card>
    </>
  );
}
