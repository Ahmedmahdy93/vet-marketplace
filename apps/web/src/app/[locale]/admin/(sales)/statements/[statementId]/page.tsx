import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { SettlementPaymentForm } from '@/components/commission/commission-forms';
import {
  StatementAdjustments,
  StatementHeading,
  StatementLines,
  StatementPayments,
  StatementTotals,
} from '@/components/commission/statement-sections';
import { ReasonForm } from '@/components/forms/reason-form';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { cairoDay } from '@/lib/cairo';
import { languageOrder, pickText } from '@/lib/catalog/forms';
import { loadLanguages } from '@/lib/catalog/server';
import { deskClaimPath } from '@/lib/claims/forms';
import { recordSettlementPayment, reverseSettlementPayment } from '@/lib/commission/actions';
import {
  commissionPath,
  deskAdjustmentsPath,
  deskStatementPath,
  deskStatementsPath,
  MAX_SETTLEMENT_REASON_LENGTH,
  monthDate,
  reversible,
  statementsHref,
} from '@/lib/commission/forms';
import { loadDeskStatement } from '@/lib/commission/server';
import { isZeroAmount } from '@/lib/money';
import { deskOrderPath } from '@/lib/orders/forms';
import { sellerPath } from '@/lib/sellers/forms';
import { loadProductsByIds } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; statementId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { statementId } = await params;
  const [statement, t, format] = await Promise.all([
    loadDeskStatement(locale, statementId),
    getTranslations({ locale, namespace: 'statements' }),
    getFormatter({ locale }),
  ]);
  return {
    title: `${t('title', { month: format.dateTime(monthDate(statement.month), 'month') })} · ${statement.sellerName}`,
  };
}

/**
 * One store's statement for a month, as staff read it: the totals, every line and adjustment it
 * bills, and the money paid towards it. Admins record a payment (with its own Idempotency-Key, so
 * a second click records it once) and reverse one recorded by mistake.
 */
export default async function DeskStatementPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { statementId } = await params;
  const [claims, statement, languages, t, tl] = await Promise.all([
    requireStaff(locale, deskStatementPath(statementId)),
    loadDeskStatement(locale, statementId),
    loadLanguages(locale),
    getTranslations('admin.statements'),
    getTranslations('statements.lines'),
  ]);
  const [products, names] = await Promise.all([
    loadProductsByIds(
      locale,
      statement.lines.map((line) => line.productId),
    ),
    loadUserNames(
      locale,
      statement.payments.flatMap((payment) =>
        payment.recordedBy === undefined ? [] : [payment.recordedBy],
      ),
    ),
  ]);
  const order = languageOrder(locale, languages);
  const productName = (productId: string): string => {
    const product = products.get(productId);
    return (
      (product === undefined ? undefined : pickText(product.translations, order)?.text.name) ??
      tl('unknownProduct')
    );
  };
  const admin = isAdmin(claims.roles);
  const payable = admin && statement.status === 'open' && !isZeroAmount(statement.balance);

  return (
    <>
      <StatementHeading
        statement={statement}
        backHref={deskStatementsPath()}
        backLabel={t('back')}
      />
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
        <Link href={sellerPath(statement.sellerId)} className="text-primary hover:underline">
          {t('seller')}
        </Link>
        <Link href={commissionPath(statement.sellerId)} className="text-primary hover:underline">
          {t('commission')}
        </Link>
        <Link
          href={statementsHref(deskStatementsPath(), { sellerId: statement.sellerId })}
          className="text-primary hover:underline"
        >
          {t('storeStatements')}
        </Link>
        <Link
          href={statementsHref(deskAdjustmentsPath(), { sellerId: statement.sellerId })}
          className="text-primary hover:underline"
        >
          {t('storeAdjustments')}
        </Link>
      </p>
      <StatementTotals statement={statement} locale={locale} />
      <StatementPayments
        payments={statement.payments}
        locale={locale}
        names={names}
        actionFor={
          admin
            ? (payment) =>
                reversible(payment) && (
                  <details className="pt-1">
                    <summary className="cursor-pointer text-label text-primary">
                      {t('reverse.title')}
                    </summary>
                    <div className="mt-3">
                      <ReasonForm
                        label={t('reverse.reason')}
                        hint={t('reverse.reasonHint')}
                        submit={t('reverse.submit')}
                        success={t('reverse.done')}
                        confirmMessage={t('reverse.confirm')}
                        required
                        variant="destructive"
                        maxLength={MAX_SETTLEMENT_REASON_LENGTH}
                        action={reverseSettlementPayment.bind(
                          null,
                          locale,
                          statement.id,
                          payment.id,
                          statement.version,
                        )}
                      />
                    </div>
                  </details>
                )
            : undefined
        }
      >
        {payable ? (
          <SettlementPaymentForm
            balance={statement.balance}
            today={cairoDay(new Date())}
            idempotencyKey={crypto.randomUUID()}
            action={recordSettlementPayment.bind(null, locale, statement.id, statement.version)}
          />
        ) : undefined}
      </StatementPayments>
      <StatementAdjustments
        adjustments={statement.adjustments}
        locale={locale}
        claimHref={deskClaimPath}
      />
      <StatementLines
        statement={statement}
        locale={locale}
        productName={productName}
        orderHref={(line) => deskOrderPath(line.orderId)}
      />
    </>
  );
}
