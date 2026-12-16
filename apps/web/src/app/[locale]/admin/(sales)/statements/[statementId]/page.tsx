import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import {
  StatementHeading,
  StatementLines,
  StatementTotals,
} from '@/components/commission/statement-sections';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { languageOrder, pickText } from '@/lib/catalog/forms';
import { loadLanguages } from '@/lib/catalog/server';
import { commissionPath, deskStatementsPath, monthDate } from '@/lib/commission/forms';
import { loadDeskStatement } from '@/lib/commission/server';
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

/** One store's statement for a month, as staff read it: the totals and every line it bills. */
export default async function DeskStatementPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { statementId } = await params;
  const [statement, languages, t, tl] = await Promise.all([
    loadDeskStatement(locale, statementId),
    loadLanguages(locale),
    getTranslations('admin.statements'),
    getTranslations('statements.lines'),
  ]);
  const products = await loadProductsByIds(
    locale,
    statement.lines.map((line) => line.productId),
  );
  const order = languageOrder(locale, languages);
  const productName = (productId: string): string => {
    const product = products.get(productId);
    return (
      (product === undefined ? undefined : pickText(product.translations, order)?.text.name) ??
      tl('unknownProduct')
    );
  };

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
      </p>
      <StatementTotals statement={statement} locale={locale} />
      <StatementLines
        statement={statement}
        locale={locale}
        productName={productName}
        orderHref={(line) => deskOrderPath(line.orderId)}
      />
    </>
  );
}
