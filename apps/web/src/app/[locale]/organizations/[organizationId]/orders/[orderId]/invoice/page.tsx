import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { InvoiceDocument, InvoiceToolbar } from '@/components/orders/invoice-document';
import { resolveLocale } from '@/i18n/server';
import { orderPath } from '@/lib/orders/forms';
import { loadInvoice } from '@/lib/orders/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string; orderId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { organizationId, orderId } = await params;
  const [invoice, t] = await Promise.all([
    loadInvoice(locale, organizationId, orderId),
    getTranslations({ locale, namespace: 'invoice' }),
  ]);
  return { title: t('pageTitle', { number: invoice.number }) };
}

/** A delivered order's invoice as the buyer keeps it: in Arabic and English, ready to print. */
export default async function BuyerInvoicePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId, orderId } = await params;
  const invoice = await loadInvoice(locale, organizationId, orderId);
  return (
    <>
      <InvoiceToolbar backHref={orderPath(organizationId, orderId)} number={invoice.number} />
      <InvoiceDocument invoice={invoice} locale={locale} />
    </>
  );
}
