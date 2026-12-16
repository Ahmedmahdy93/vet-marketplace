import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DecideClaimForm } from '@/components/claims/claim-forms';
import {
  ClaimAnswer,
  ClaimFacts,
  ClaimHeading,
  ClaimHistory,
  ClaimPhotos,
} from '@/components/claims/claim-sections';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { buyerPath } from '@/lib/buyers/forms';
import { decideClaim } from '@/lib/claims/actions';
import {
  deskClaimPhotoPath,
  deskClaimsHref,
  deskClaimsPath,
  isResolution,
} from '@/lib/claims/forms';
import { loadDeskClaim } from '@/lib/claims/server';
import { price } from '@/lib/money';
import { deskOrderPath } from '@/lib/orders/forms';
import { sellerPath } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string; claimId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { claimId } = await params;
  const [{ claim }, t] = await Promise.all([
    loadDeskClaim(locale, claimId),
    getTranslations({ locale, namespace: 'claims.parts' }),
  ]);
  return { title: t('title', { number: claim.number }) };
}

/**
 * One claim as staff read it: both sides, the packs and the buyer's words and photos, the store's
 * answer and the dispute, and the history. Staff decide a claim that is still in progress; the
 * decision is final, and a refund that stands credits the store's commission on its next statement.
 */
export default async function DeskClaimPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { claimId } = await params;
  const [{ claim, photos, history, actions, refundCeiling }, t] = await Promise.all([
    loadDeskClaim(locale, claimId),
    getTranslations('admin.claims'),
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
        backHref={deskClaimsPath()}
        backLabel={t('back')}
        party={t('parties', { buyer: claim.organizationName, store: claim.sellerName })}
      />
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
        <Link href={buyerPath(claim.organizationId)} className="text-primary hover:underline">
          {t('buyer')}
        </Link>
        <Link href={sellerPath(claim.sellerId)} className="text-primary hover:underline">
          {t('store')}
        </Link>
        <Link
          href={deskClaimsHref({ sellerId: claim.sellerId })}
          className="text-primary hover:underline"
        >
          {t('storeClaims')}
        </Link>
      </p>
      <ClaimFacts claim={claim} locale={locale} orderHref={deskOrderPath(claim.orderId)} />
      <ClaimPhotos photos={photos} photoHref={(photo) => deskClaimPhotoPath(claim.id, photo.id)} />
      <ClaimAnswer claim={claim} locale={locale} audience="staff">
        {actions.includes('decide') && (
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-title">{t('decide.title')}</h4>
            <p className="max-w-prose text-body-sm text-muted-foreground">{t('decide.intro')}</p>
            <DecideClaimForm
              ceiling={price(refundCeiling, locale)}
              current={current}
              action={decideClaim.bind(null, locale, claim.id, claim.version)}
            />
          </div>
        )}
      </ClaimAnswer>
      <ClaimHistory history={history} audience="staff" locale={locale} />
    </>
  );
}
