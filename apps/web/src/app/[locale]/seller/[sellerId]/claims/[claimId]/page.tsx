import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ResolveClaimForm } from '@/components/claims/claim-forms';
import {
  ClaimAnswer,
  ClaimFacts,
  ClaimHeading,
  ClaimHistory,
  ClaimPhotos,
} from '@/components/claims/claim-sections';
import { resolveLocale } from '@/i18n/server';
import { resolveClaim } from '@/lib/claims/actions';
import { isResolution, myClaimPhotoPath, myClaimsPath } from '@/lib/claims/forms';
import { loadMyClaim } from '@/lib/claims/server';
import { price } from '@/lib/money';
import { myOrderPath } from '@/lib/seller/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; claimId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId, claimId } = await params;
  const [{ claim }, t] = await Promise.all([
    loadMyClaim(locale, sellerId, claimId),
    getTranslations({ locale, namespace: 'claims.parts' }),
  ]);
  return { title: t('title', { number: claim.number }) };
}

/**
 * One claim as the store's team answers it: the packs and the buyer's words and photos, the order
 * they came from, and the answer (a refund up to what the packs cost, a replacement, or a refusal
 * with the reason), which can be changed while the claim is in progress.
 */
export default async function MyClaimPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, claimId } = await params;
  const [{ claim, photos, history, actions, refundCeiling }, t] = await Promise.all([
    loadMyClaim(locale, sellerId, claimId),
    getTranslations('seller.claims'),
  ]);
  const current =
    claim.resolution !== null && isResolution(claim.resolution)
      ? {
          resolution: claim.resolution,
          refundAmount: claim.refundAmount ?? '',
          note: claim.resolutionNote ?? '',
        }
      : undefined;

  return (
    <>
      <ClaimHeading
        claim={claim}
        backHref={myClaimsPath(sellerId)}
        backLabel={t('back')}
        party={claim.organizationName}
      />
      <ClaimFacts claim={claim} locale={locale} orderHref={myOrderPath(sellerId, claim.orderId)} />
      <ClaimPhotos
        photos={photos}
        photoHref={(photo) => myClaimPhotoPath(sellerId, claim.id, photo.id)}
      />
      <ClaimAnswer claim={claim} locale={locale} audience="seller">
        {actions.includes('resolve') && (
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-title">
              {current === undefined ? t('answer.title') : t('answer.change')}
            </h4>
            <p className="max-w-prose text-body-sm text-muted-foreground">{t('answer.intro')}</p>
            <ResolveClaimForm
              ceiling={price(refundCeiling, locale)}
              {...(current !== undefined && { current })}
              action={resolveClaim.bind(null, locale, sellerId, claim.id, claim.version)}
            />
          </div>
        )}
      </ClaimAnswer>
      <ClaimHistory history={history} audience="seller" locale={locale} />
    </>
  );
}
