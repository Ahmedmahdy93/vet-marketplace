import { ExternalLink, Info } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { DocumentForm } from '@/components/organizations/document-form';
import { VerificationBadge } from '@/components/organizations/verification-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  askForVerification,
  attachDocument,
  removeDocument,
  requestDocumentUpload,
} from '@/lib/organizations/actions';
import { documentTypeName, organizationPath, verificationOffer } from '@/lib/organizations/forms';
import {
  buyerVerificationEnabled,
  loadDocuments,
  loadOrganization,
  loadVerification,
} from '@/lib/organizations/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
}

const MEBIBYTE = 1_048_576;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('organizations.verification');
  return { title: t('title') };
}

/**
 * Buyer verification for the organization's members: where it stands, the papers staff check,
 * and every step so far. Owners add and remove papers and ask, as `verificationOffer` allows.
 */
export default async function VerificationPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const [organization, verification, documents, enabled, t, tKinds, format] = await Promise.all([
    loadOrganization(locale, organizationId),
    loadVerification(locale, organizationId),
    loadDocuments(locale, organizationId),
    buyerVerificationEnabled(locale),
    getTranslations('organizations.verification'),
    getTranslations('organizations.verification.kinds'),
    getFormatter(),
  ]);

  if (organization.buyerType === 'consumer') {
    return <p className="text-body text-muted-foreground">{t('consumer')}</p>;
  }

  const offer = verificationOffer({
    role: organization.role,
    buyerType: organization.buyerType,
    status: verification.status,
    documentCount: documents.length,
    enabled,
  });
  const rejectionReason =
    verification.changes.findLast((change) => change.toStatus === 'rejected')?.reason ?? null;
  const size = (bytes: number) =>
    bytes >= MEBIBYTE
      ? t('documents.sizeMb', {
          value: format.number(bytes / MEBIBYTE, {
            maximumFractionDigits: 1,
            numberingSystem: 'latn',
          }),
        })
      : t('documents.sizeKb', {
          value: format.number(Math.max(1, Math.round(bytes / 1024)), 'integer'),
        });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <VerificationBadge status={verification.status} />
          <p className="text-body">{t(`explain.${verification.status}`)}</p>
          {verification.status === 'rejected' && rejectionReason !== null && (
            <p className="text-body">
              {t('rejectedReason')} <bdi className="whitespace-pre-line">{rejectionReason}</bdi>
            </p>
          )}
          {!enabled && verification.status === 'unverified' && (
            <Alert icon={<Info />}>
              <AlertDescription>{t('notOpen')}</AlertDescription>
            </Alert>
          )}
          {organization.role !== 'owner' && (
            <p className="text-body-sm text-muted-foreground">{t('ownersOnly')}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('documents.title')}</CardTitle>
          <CardDescription>{t('documents.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {documents.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('documents.empty')}</p>
          ) : (
            <ul className="divide-y">
              {documents.map((document) => {
                const kind = tKinds(document.kind);
                return (
                  <li
                    key={document.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-body">{kind}</p>
                      <p className="text-caption text-muted-foreground">
                        {t('documents.meta', {
                          type: documentTypeName(document.contentType),
                          size: size(document.sizeBytes),
                          date: format.dateTime(new Date(document.createdAt), 'short'),
                        })}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                      <Link
                        href={organizationPath(
                          organization.id,
                          `/verification/documents/${document.id}`,
                        )}
                        prefetch={false}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t('documents.openLabel', { kind })}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        <ExternalLink aria-hidden="true" />
                        {t('documents.open')}
                      </Link>
                      {offer.removeDocuments && (
                        <ActionButton
                          variant="ghost"
                          size="sm"
                          aria-label={t('documents.removeLabel', { kind })}
                          confirmMessage={t('documents.removeConfirm')}
                          action={removeDocument.bind(null, locale, organization.id, document.id)}
                        >
                          {t('documents.remove')}
                        </ActionButton>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {offer.addDocuments && (
            <section aria-labelledby="add-document" className="space-y-3 border-t pt-6">
              <h4 id="add-document" className="text-label">
                {t('add.title')}
              </h4>
              <DocumentForm
                key={documents.length}
                requestUpload={requestDocumentUpload.bind(null, locale)}
                action={attachDocument.bind(null, locale, organization.id)}
              />
            </section>
          )}
        </CardContent>
      </Card>

      {offer.ask !== 'none' && (
        <Card>
          <CardHeader>
            <CardTitle>{t('ask.title')}</CardTitle>
            <CardDescription>
              {offer.ask === 'ready' ? t('ask.ready') : t('ask.needsDocuments')}
            </CardDescription>
          </CardHeader>
          {offer.ask === 'ready' && (
            <CardContent>
              <ActionButton action={askForVerification.bind(null, locale, organization.id)}>
                {t('ask.submit')}
              </ActionButton>
            </CardContent>
          )}
        </Card>
      )}

      {verification.changes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('history.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {verification.changes.toReversed().map((change) => (
                <li key={`${change.at}-${change.toStatus}`} className="space-y-0.5">
                  <p className="text-body">{t(`history.${change.toStatus}`)}</p>
                  <p className="text-caption text-muted-foreground">
                    {format.dateTime(new Date(change.at), 'long')}
                  </p>
                  {change.reason !== null && (
                    <p className="text-body-sm">
                      <bdi className="whitespace-pre-line">{change.reason}</bdi>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </>
  );
}
