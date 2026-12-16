import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { Locale } from '@/i18n/routing';
import {
  type CommissionAgreement,
  type CommissionPromoPeriod,
  type CommissionTerms,
  isWithdrawn,
  type PeriodState,
  periodState,
} from '@/lib/commission/forms';
import { percent } from '@/lib/money';

type Shown = PeriodState | 'withdrawn';

const STATE_VARIANTS = {
  planned: 'outline',
  current: 'success',
  ended: 'neutral',
  withdrawn: 'neutral',
} as const satisfies Record<Shown, 'outline' | 'success' | 'neutral'>;

const shownState = (
  period: { readonly startsAt: string; readonly endsAt: string | null },
  now: Date,
): Shown => (isWithdrawn(period) ? 'withdrawn' : periodState(period, now));

/** The percent the store pays now on a product with no category agreement, and what set it. */
export function CommissionInEffect({ terms, locale }: { terms: CommissionTerms; locale: Locale }) {
  const t = useTranslations('commissionTerms');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('inEffect')}</CardTitle>
        <CardDescription>{t('inEffectIntro')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-baseline gap-3">
        <p className="text-h1">
          <bdi>{percent(terms.inEffect.commissionPercent, locale)}</bdi>
        </p>
        <Badge variant="outline">{t(`sources.${terms.inEffect.source.kind}`)}</Badge>
      </CardContent>
    </Card>
  );
}

interface PeriodRowProps {
  period: {
    readonly id: string;
    readonly startsAt: string;
    readonly endsAt: string | null;
    readonly commissionPercent: string;
    readonly reason: string | null;
    readonly createdBy: string | null;
  };
  /** What the period covers: a category, all of them, or every product for a promo. */
  label: string;
  locale: Locale;
  now: Date;
  /** Admins: the button that ends the period or withdraws it before it starts. */
  action?: ReactNode | undefined;
}

function PeriodRow({ period, label, locale, now, action }: PeriodRowProps) {
  const t = useTranslations('commissionTerms');
  const format = useFormatter();
  const state = shownState(period, now);
  const from = format.dateTime(new Date(period.startsAt), 'long');
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-title">
            <bdi>{percent(period.commissionPercent, locale)}</bdi>
          </p>
          <p className="text-body" dir="auto">
            {label}
          </p>
          <Badge variant={STATE_VARIANTS[state]}>{t(`states.${state}`)}</Badge>
        </div>
        {state !== 'withdrawn' && (
          <p className="text-body-sm text-muted-foreground">
            {period.endsAt === null
              ? t('openEnded', { from })
              : t('fromTo', { from, to: format.dateTime(new Date(period.endsAt), 'long') })}
          </p>
        )}
        {period.createdBy === null && (
          <p className="text-body-sm text-muted-foreground">{t('byApproval')}</p>
        )}
        {period.reason !== null && (
          <p className="text-body-sm text-muted-foreground" dir="auto">
            {t('reason', { reason: period.reason })}
          </p>
        )}
      </div>
      {action}
    </li>
  );
}

interface AgreementListProps {
  agreements: readonly CommissionAgreement[];
  /** Category names by id in the page's language. */
  categoryNames: ReadonlyMap<string, string>;
  locale: Locale;
  now: Date;
  /** Admins: the end or withdraw button of an agreement that is planned or in effect. */
  actionFor?: ((agreement: CommissionAgreement, state: PeriodState) => ReactNode) | undefined;
  /** A form above the list, for admins. */
  children?: ReactNode;
}

/** The store's agreements, latest start first: one percent per category, or for all categories. */
export function AgreementList({
  agreements,
  categoryNames,
  locale,
  now,
  actionFor,
  children,
}: AgreementListProps) {
  const t = useTranslations('commissionTerms');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('agreements')}</CardTitle>
        <CardDescription>{t('agreementsIntro')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {children}
        {agreements.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('noAgreements')}</p>
        ) : (
          <ul className="divide-y">
            {agreements.map((agreement) => {
              const state = shownState(agreement, now);
              return (
                <PeriodRow
                  key={agreement.id}
                  period={agreement}
                  label={
                    agreement.categoryId === null
                      ? t('allCategories')
                      : (categoryNames.get(agreement.categoryId) ?? t('unknownCategory'))
                  }
                  locale={locale}
                  now={now}
                  action={
                    state === 'planned' || state === 'current'
                      ? actionFor?.(agreement, state)
                      : undefined
                  }
                />
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

interface PromoListProps {
  promoPeriods: readonly CommissionPromoPeriod[];
  locale: Locale;
  now: Date;
  /** Admins: the end or withdraw button of a promo that is planned or in effect. */
  actionFor?: ((period: CommissionPromoPeriod, state: PeriodState) => ReactNode) | undefined;
  /** A form above the list, for admins. */
  children?: ReactNode;
}

/** The store's promo periods, latest start first: a percent that replaces every agreement. */
export function PromoList({ promoPeriods, locale, now, actionFor, children }: PromoListProps) {
  const t = useTranslations('commissionTerms');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('promoPeriods')}</CardTitle>
        <CardDescription>{t('promoIntro')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {children}
        {promoPeriods.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('noPromos')}</p>
        ) : (
          <ul className="divide-y">
            {promoPeriods.map((period) => {
              const state = shownState(period, now);
              return (
                <PeriodRow
                  key={period.id}
                  period={period}
                  label={t('everyProduct')}
                  locale={locale}
                  now={now}
                  action={
                    state === 'planned' || state === 'current'
                      ? actionFor?.(period, state)
                      : undefined
                  }
                />
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
