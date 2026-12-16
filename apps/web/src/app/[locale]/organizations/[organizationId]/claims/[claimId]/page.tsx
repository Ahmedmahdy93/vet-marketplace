import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  ClaimAnswer,
  ClaimFacts,
  ClaimHeading,
  ClaimHistory,
  ClaimPhotos,
} from '@/components/claims/claim-sections';
import { ActionButton } from '@/components/forms/action-button';
import { ReasonForm } from '@/components/forms/reason-form';
import { resolveLocale } from '@/i18n/server';
import { disputeClaim, withdrawClaim } from '@/lib/claims/actions';
import { buyerClaimPhotoPath, claimsPath, MAX_DISPUTE_REASON_LENGTH } from '@/lib/claims/forms';
import { loadClaim } from '@/lib/claims/server';
import { orderPath } from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string; claimId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { organizationId, claimId } = await params;
  const [{ claim }, t] = await Promise.all([
    loadClaim(locale, organizationId, claimId),
    getTranslations({ locale, namespace: 'claims.parts' }),
  ]);
  return { title: t('title', { number: claim.number }) };
}

/**
 * One claim as the buyer follows it: what was claimed with the photos sent, the store's answer
 * and the deadlines, and the buyer's steps: take the claim back before the store answers, or ask
 * staff to decide when the answer is wrong or late.
 */
export default async function ClaimPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId, claimId } = await params;
  const [{ claim, photos, history, actions }, t] = await Promise.all([
    loadClaim(locale, organizationId, claimId),
    getTranslations('buyer.claims'),
  ]);

  return (
    <>
      <ClaimHeading
        claim={claim}
        backHref={claimsPath(organizationId)}
        backLabel={t('back')}
        party={claim.sellerName}
      />
      <ClaimFacts
        claim={claim}
        locale={locale}
        orderHref={orderPath(organizationId, claim.orderId)}
      />
      <ClaimPhotos
        photos={photos}
        photoHref={(photo) => buyerClaimPhotoPath(organizationId, claim.id, photo.id)}
      />
      <ClaimAnswer claim={claim} locale={locale} audience="buyer">
        {actions.includes('dispute') && (
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-title">{t('dispute.title')}</h4>
            <p className="text-body-sm text-muted-foreground">{t('dispute.intro')}</p>
            <ReasonForm
              label={t('dispute.reason')}
              hint={t('dispute.reasonHint')}
              submit={t('dispute.submit')}
              success={t('dispute.done')}
              confirmMessage={t('dispute.confirm')}
              required
              maxLength={MAX_DISPUTE_REASON_LENGTH}
              action={disputeClaim.bind(null, locale, organizationId, claim.id, claim.version)}
            />
          </div>
        )}
        {actions.includes('withdraw') && (
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-title">{t('withdraw.title')}</h4>
            <p className="text-body-sm text-muted-foreground">{t('withdraw.intro')}</p>
            <ActionButton
              variant="outline"
              confirmMessage={t('withdraw.confirm')}
              action={withdrawClaim.bind(null, locale, organizationId, claim.id, claim.version)}
            >
              {t('withdraw.submit')}
            </ActionButton>
          </div>
        )}
      </ClaimAnswer>
      <ClaimHistory history={history} audience="buyer" locale={locale} />
    </>
  );
}
