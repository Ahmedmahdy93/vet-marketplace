import { useFormatter, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { Claim } from '@/lib/claims/forms';
import type { ClaimAudience } from './claim-sections';
import { ClaimStatusBadge } from './status-badges';

interface ClaimListProps {
  claims: readonly Claim[];
  audience: ClaimAudience;
  claimHref: (claim: Claim) => string;
}

/**
 * Claims as a list: the product and problem, the other side and the order, and the deadline that
 * matters now to the reader (the store's answer, or the last day to dispute it).
 */
export function ClaimList({ claims, audience, claimHref }: ClaimListProps) {
  const t = useTranslations('claims.list');
  const kinds = useTranslations('claims.kinds');
  const format = useFormatter();
  const when = (iso: string) => format.dateTime(new Date(iso), 'short');
  const party = (claim: Claim) =>
    audience === 'buyer'
      ? claim.sellerName
      : audience === 'seller'
        ? claim.organizationName
        : t('parties', { buyer: claim.organizationName, store: claim.sellerName });
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {claims.map((claim) => (
        <li
          key={claim.id}
          className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={claimHref(claim)} className="text-title hover:underline">
                {t('number', { number: claim.number })}
              </Link>
              <ClaimStatusBadge status={claim.status} />
            </div>
            <p className="text-body-sm">
              <span dir="auto">{claim.line?.productName ?? t('unknownProduct')}</span>
              {' · '}
              {kinds(claim.kind)}
              {' · '}
              {t('packs', { count: claim.quantity, n: format.number(claim.quantity, 'integer') })}
            </p>
            <p className="text-body-sm text-muted-foreground">
              <bdi>{party(claim)}</bdi> · {t('order', { number: claim.orderNumber })} ·{' '}
              {t('openedOn', { date: when(claim.createdAt) })}
            </p>
            {claim.status === 'open' && (
              <p className="text-body-sm">
                {t(`answerBy.${audience}`, { date: when(claim.answerBy) })}
              </p>
            )}
            {claim.status === 'resolved' && claim.disputeBy !== null && (
              <p className="text-body-sm">{t('disputeBy', { date: when(claim.disputeBy) })}</p>
            )}
          </div>
          <Link
            href={claimHref(claim)}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            {t('open')}
          </Link>
        </li>
      ))}
    </ul>
  );
}
