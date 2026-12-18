import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AgreementForm, CorrectionForm, PromoForm } from '@/components/commission/commission-forms';
import {
  AgreementList,
  CommissionInEffect,
  PromoList,
} from '@/components/commission/commission-terms';
import { AdjustmentRows } from '@/components/commission/statement-sections';
import { ActionButton } from '@/components/forms/action-button';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { languageOrder } from '@/lib/catalog/forms';
import { categoryOptions, namesById } from '@/lib/catalog/options';
import { loadLanguages, loadTerms } from '@/lib/catalog/server';
import { deskClaimPath } from '@/lib/claims/forms';
import {
  addPromoPeriod,
  endAgreement,
  endPromoPeriod,
  recordCorrection,
  setAgreement,
} from '@/lib/commission/actions';
import {
  commissionPath,
  deskAdjustmentsPath,
  deskStatementPath,
  deskStatementsPath,
  type PeriodState,
  statementsHref,
} from '@/lib/commission/forms';
import { loadCommissionTerms, loadDeskAdjustments } from '@/lib/commission/server';
import type { FormStatus } from '@/lib/forms';
import { sellerPath } from '@/lib/sellers/forms';
import { loadSeller } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, t] = await Promise.all([
    loadSeller(locale, sellerId),
    getTranslations({ locale, namespace: 'admin.commission' }),
  ]);
  return { title: t('pageTitle', { name: seller.name }) };
}

/**
 * A store's commission: the percent in effect, its agreements per category or for all, and its
 * promo periods. Admins set a new percent or a promo and end or withdraw one; every change is
 * audited and touches no order already placed.
 */
export default async function SellerCommissionPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [claims, seller, terms, adjustments, languages, categories, t, tAdmin] = await Promise.all([
    requireStaff(locale, commissionPath(sellerId)),
    loadSeller(locale, sellerId),
    loadCommissionTerms(locale, sellerId),
    loadDeskAdjustments(locale, { sellerId }, commissionPath(sellerId)),
    loadLanguages(locale),
    loadTerms(locale, 'categories'),
    getTranslations('admin.commission'),
    getTranslations('admin'),
  ]);
  const editable = isAdmin(claims.roles);
  const order = languageOrder(locale, languages);
  const now = new Date();
  const endButton = (action: () => Promise<FormStatus>, state: PeriodState) => (
    <ActionButton
      variant="outline"
      size="sm"
      action={action}
      confirmMessage={t(state === 'planned' ? 'end.withdrawConfirm' : 'end.endConfirm')}
    >
      {t(state === 'planned' ? 'end.withdraw' : 'end.endNow')}
    </ActionButton>
  );

  return (
    <>
      <div>
        <Link href={sellerPath(seller.id)} className="text-label text-primary hover:underline">
          {seller.name}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h2">{t('title')}</h2>
          <SellerStatusBadge status={seller.status} />
        </div>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">
          {editable ? t('intro') : tAdmin('readOnly')}
        </p>
      </div>

      <CommissionInEffect terms={terms} locale={locale} />

      <AgreementList
        agreements={terms.agreements}
        categoryNames={namesById(categories, order)}
        locale={locale}
        now={now}
        actionFor={
          editable
            ? (agreement, state) =>
                endButton(endAgreement.bind(null, locale, seller.id, agreement.id), state)
            : undefined
        }
      >
        {editable && (
          <AgreementForm
            categories={categoryOptions(categories, order)}
            action={setAgreement.bind(null, locale, seller.id)}
          />
        )}
      </AgreementList>

      <PromoList
        promoPeriods={terms.promoPeriods}
        locale={locale}
        now={now}
        actionFor={
          editable
            ? (period, state) =>
                endButton(endPromoPeriod.bind(null, locale, seller.id, period.id), state)
            : undefined
        }
      >
        {editable && <PromoForm action={addPromoPeriod.bind(null, locale, seller.id)} />}
      </PromoList>

      <Card>
        <CardHeader>
          <CardTitle>{t('adjustments.title')}</CardTitle>
          <CardDescription>
            {seller.isPlatform ? t('adjustments.ownStore') : t('adjustments.intro')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {adjustments.items.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('adjustments.none')}</p>
          ) : (
            <AdjustmentRows
              adjustments={adjustments.items}
              locale={locale}
              claimHref={deskClaimPath}
              statementHref={deskStatementPath}
            />
          )}
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
            <Link
              href={statementsHref(deskAdjustmentsPath(), { sellerId: seller.id })}
              className="text-primary hover:underline"
            >
              {t('adjustments.all')}
            </Link>
            <Link
              href={statementsHref(deskStatementsPath(), { sellerId: seller.id })}
              className="text-primary hover:underline"
            >
              {t('adjustments.statements')}
            </Link>
          </p>
          {editable && !seller.isPlatform && (
            <CorrectionForm
              idempotencyKey={crypto.randomUUID()}
              action={recordCorrection.bind(null, locale, seller.id)}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
