import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import {
  StatementAdjustments,
  StatementHeading,
  StatementLines,
  StatementPayments,
  StatementTotals,
} from '@/components/commission/statement-sections';
import { resolveLocale } from '@/i18n/server';
import { myClaimPath } from '@/lib/claims/forms';
import { monthDate } from '@/lib/commission/forms';
import { loadMyStatement } from '@/lib/commission/server';
import { myOrderPath, myStatementsPath } from '@/lib/seller/forms';
import { loadMySeller, loadPublicProductsByIds } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; statementId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId, statementId } = await params;
  const [statement, t, format] = await Promise.all([
    loadMyStatement(locale, sellerId, statementId),
    getTranslations({ locale, namespace: 'statements' }),
    getFormatter({ locale }),
  ]);
  return { title: t('title', { month: format.dateTime(monthDate(statement.month), 'month') }) };
}

/**
 * One month's statement: what the store owes, the money it paid towards it, the adjustments it
 * carries and every order line it bills.
 */
export default async function MyStatementPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, statementId } = await params;
  const seller = await loadMySeller(locale, sellerId);
  const [statement, t, tl] = await Promise.all([
    loadMyStatement(locale, seller.id, statementId),
    getTranslations('seller.statements'),
    getTranslations('statements.lines'),
  ]);
  const products = await loadPublicProductsByIds(
    locale,
    statement.lines.map((line) => line.productId),
  );

  return (
    <>
      <StatementHeading
        statement={statement}
        backHref={myStatementsPath(seller.id)}
        backLabel={t('back')}
      />
      <StatementTotals statement={statement} locale={locale} />
      <StatementPayments payments={statement.payments} locale={locale} />
      <StatementAdjustments
        adjustments={statement.adjustments}
        locale={locale}
        claimHref={(claimId) => myClaimPath(seller.id, claimId)}
      />
      <StatementLines
        statement={statement}
        locale={locale}
        productName={(productId) => products.get(productId)?.name ?? tl('unknownProduct')}
        orderHref={(line) => myOrderPath(seller.id, line.orderId)}
      />
    </>
  );
}
