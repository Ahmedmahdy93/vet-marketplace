import { Camera } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DetailItem } from '@/components/detail-item';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { Claim, ClaimPhoto, ClaimStep } from '@/lib/claims/forms';
import { price } from '@/lib/money';
import { ClaimStatusBadge } from './status-badges';

/**
 * The parts of a claim page that the buyer, the store's team and staff share. They differ only in
 * who reads them: deadlines speak to the side that must act, and the history names each side from
 * the reader's point of view.
 */
export type ClaimAudience = 'buyer' | 'seller' | 'staff';

interface ClaimHeadingProps {
  claim: Claim;
  backHref: string;
  backLabel: string;
  /** The other side: the store for the buyer, the buyer for the store. */
  party: string;
}

export function ClaimHeading({ claim, backHref, backLabel, party }: ClaimHeadingProps) {
  const t = useTranslations('claims.parts');
  const format = useFormatter();
  return (
    <div className="space-y-1">
      <p className="text-body-sm">
        <Link href={backHref} className="text-primary underline-offset-4 hover:underline">
          {backLabel}
        </Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-h2">{t('title', { number: claim.number })}</h2>
        <ClaimStatusBadge status={claim.status} />
      </div>
      <p className="text-body-sm text-muted-foreground">
        <bdi>{party}</bdi> ·{' '}
        {t('openedOn', { date: format.dateTime(new Date(claim.createdAt), 'long') })}
      </p>
    </div>
  );
}

interface ClaimFactsProps {
  claim: Claim;
  locale: Locale;
  /** The order's page for the reader, if they may open it. */
  orderHref?: string | undefined;
}

/** What is claimed: the order and its line, the packs, the problem and the buyer's words. */
export function ClaimFacts({ claim, locale, orderHref }: ClaimFactsProps) {
  const t = useTranslations('claims.parts');
  const kinds = useTranslations('claims.kinds');
  const format = useFormatter();
  const { line } = claim;
  // The pack as the order recorded it (`100 ml`), when it did.
  const pack =
    line?.packQuantity == null || line.packUnit === null
      ? undefined
      : `${format.number(line.packQuantity, 'integer')} ${line.packUnit}`;
  return (
    <section aria-labelledby="claim-facts" className="space-y-4 rounded-xl border bg-card p-4">
      <h3 id="claim-facts" className="text-h3">
        {t('facts')}
      </h3>
      <dl className="grid gap-3 sm:grid-cols-2">
        <DetailItem label={t('order')}>
          {orderHref === undefined ? (
            t('orderNumber', { number: claim.orderNumber })
          ) : (
            <Link href={orderHref} className="text-primary underline-offset-4 hover:underline">
              {t('orderNumber', { number: claim.orderNumber })}
            </Link>
          )}
        </DetailItem>
        <DetailItem label={t('product')}>
          <span dir="auto">{line?.productName ?? t('unknownProduct')}</span>
          {pack !== undefined && (
            <span className="text-muted-foreground">
              {' · '}
              <bdi>{pack}</bdi>
            </span>
          )}
        </DetailItem>
        <DetailItem label={t('kind')}>{kinds(claim.kind)}</DetailItem>
        <DetailItem label={t('packs')}>
          {line === null
            ? t('packCount', { count: claim.quantity, n: format.number(claim.quantity, 'integer') })
            : t('packsOf', {
                count: claim.quantity,
                n: format.number(claim.quantity, 'integer'),
                bought: format.number(line.quantity, 'integer'),
              })}
        </DetailItem>
        <DetailItem label={t('unitPrice')}>
          <bdi>{price(claim.unitPrice, locale)}</bdi>
        </DetailItem>
      </dl>
      <div className="space-y-1">
        <p className="text-caption text-muted-foreground">{t('description')}</p>
        <p
          lang={claim.descriptionLanguage}
          dir="auto"
          className="border-s-2 ps-3 text-body whitespace-pre-line"
        >
          {claim.description}
        </p>
      </div>
    </section>
  );
}

interface ClaimPhotosProps {
  photos: readonly ClaimPhoto[];
  /** A route that answers with a short-lived link to the photo. */
  photoHref: (photo: ClaimPhoto) => string;
}

export function ClaimPhotos({ photos, photoHref }: ClaimPhotosProps) {
  const t = useTranslations('claims.parts');
  if (photos.length === 0) return null;
  return (
    <section aria-labelledby="claim-photos" className="space-y-3 rounded-xl border bg-card p-4">
      <h3 id="claim-photos" className="text-h3">
        {t('photos')}
      </h3>
      <ul className="flex flex-wrap gap-3">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            {/* A route handler that answers with a short-lived link: opened in a new tab. */}
            <Link
              href={photoHref(photo)}
              prefetch={false}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-md border px-4 text-label text-primary hover:bg-accent"
            >
              <Camera aria-hidden="true" className="size-4" />
              {t('photo', { n: index + 1 })}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ClaimAnswerProps {
  claim: Claim;
  locale: Locale;
  audience: ClaimAudience;
  /** The reader's own step, such as the dispute form, under the answer. */
  children?: ReactNode;
}

/**
 * Where the claim stands: the deadline of the side that must act, the answer (by the store or by
 * staff) with its refund and note, and the buyer's dispute.
 */
export function ClaimAnswer({ claim, locale, audience, children }: ClaimAnswerProps) {
  const t = useTranslations('claims.parts');
  const resolutions = useTranslations('claims.resolutions');
  const format = useFormatter();
  const when = (iso: string) => format.dateTime(new Date(iso), 'long');
  const deadline =
    claim.status === 'open'
      ? t(`answerBy.${audience}`, { date: when(claim.answerBy) })
      : claim.status === 'resolved' && claim.disputeBy !== null
        ? t(`disputeBy.${audience}`, { date: when(claim.disputeBy) })
        : claim.status === 'disputed'
          ? t(`awaitingStaff.${audience}`)
          : undefined;
  return (
    <section aria-labelledby="claim-answer" className="space-y-4 rounded-xl border bg-card p-4">
      <h3 id="claim-answer" className="text-h3">
        {t('answer')}
      </h3>
      {deadline !== undefined && <p className="text-body">{deadline}</p>}
      {claim.resolution !== null && (
        <dl className="grid gap-3 sm:grid-cols-2">
          <DetailItem label={t('resolution')}>
            {resolutions(claim.resolution)}
            {claim.resolvedBy !== null && (
              <span className="text-muted-foreground">
                {' · '}
                {t(`resolvedBy.${audience}.${claim.resolvedBy}`)}
              </span>
            )}
          </DetailItem>
          {claim.refundAmount !== null && (
            <DetailItem label={t('refund')}>
              <bdi>{price(claim.refundAmount, locale)}</bdi>
            </DetailItem>
          )}
          {claim.resolvedAt !== null && (
            <DetailItem label={t('resolvedAt')}>{when(claim.resolvedAt)}</DetailItem>
          )}
          {claim.resolutionNote !== null && (
            <div className="sm:col-span-2">
              <dt className="text-caption text-muted-foreground">{t('note')}</dt>
              <dd
                lang={claim.resolutionNoteLanguage ?? undefined}
                dir="auto"
                className="text-body whitespace-pre-line"
              >
                {claim.resolutionNote}
              </dd>
            </div>
          )}
        </dl>
      )}
      {claim.resolution === null && claim.status !== 'open' && claim.status !== 'disputed' && (
        <p className="text-body-sm text-muted-foreground">{t('noAnswer')}</p>
      )}
      {claim.disputeReason !== null && (
        <div className="space-y-1 border-t pt-4">
          <p className="text-caption text-muted-foreground">
            {claim.disputedAt === null
              ? t('disputed')
              : t('disputedOn', { date: when(claim.disputedAt) })}
          </p>
          <p
            lang={claim.disputeReasonLanguage ?? undefined}
            dir="auto"
            className="text-body whitespace-pre-line"
          >
            {claim.disputeReason}
          </p>
        </div>
      )}
      {claim.closedAt !== null && (
        <p className="text-body-sm text-muted-foreground">
          {claim.status === 'withdrawn'
            ? t('withdrawnOn', { date: when(claim.closedAt) })
            : t('closedOn', { date: when(claim.closedAt) })}
        </p>
      )}
      {children}
    </section>
  );
}

interface ClaimHistoryProps {
  history: readonly ClaimStep[];
  audience: ClaimAudience;
  locale: Locale;
}

/** Every step of the claim, oldest first, with who took it, the answer given and the words. */
export function ClaimHistory({ history, audience, locale }: ClaimHistoryProps) {
  const t = useTranslations('claims.parts');
  const statuses = useTranslations('claims.statuses');
  const resolutions = useTranslations('claims.resolutions');
  const format = useFormatter();
  return (
    <section aria-labelledby="claim-history" className="space-y-3 rounded-xl border bg-card p-4">
      <h3 id="claim-history" className="text-h3">
        {t('history')}
      </h3>
      <ol className="space-y-3 border-s ps-4">
        {history.map((step) => (
          <li key={`${step.createdAt}-${step.toStatus}`} className="space-y-0.5">
            <p className="text-body">
              <span className="font-medium">{statuses(step.toStatus)}</span>
              <span className="text-muted-foreground">
                {' · '}
                {t(`actors.${audience}.${step.actorKind}`)}
              </span>
            </p>
            <p className="text-body-sm text-muted-foreground">
              {format.dateTime(new Date(step.createdAt), 'long')}
            </p>
            {step.resolution !== null && (
              <p className="text-body-sm">
                {resolutions(step.resolution)}
                {step.refundAmount !== null && (
                  <>
                    {' · '}
                    <bdi>{price(step.refundAmount, locale)}</bdi>
                  </>
                )}
              </p>
            )}
            {step.note !== null && (
              <p
                lang={step.noteLanguage ?? undefined}
                dir="auto"
                className="text-body-sm whitespace-pre-line"
              >
                {step.note}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
