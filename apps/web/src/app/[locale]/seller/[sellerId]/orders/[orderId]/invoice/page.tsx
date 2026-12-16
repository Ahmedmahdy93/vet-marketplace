import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { InvoiceDocument, InvoiceToolbar } from '@/components/orders/invoice-document';
import { resolveLocale } from '@/i18n/server';
import { loadMyInvoice } from '@/lib/orders/desk-server';
import { myOrderPath } from '@/lib/seller/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; orderId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId, orderId } = await params;
  const [invoice, t] = await Promise.all([
    loadMyInvoice(locale, sellerId, orderId),
    getTranslations({ locale, namespace: 'invoice' }),
  ]);
  return { title: t('pageTitle', { number: invoice.number }) };
}

/** A delivered order's invoice as the store prints it for the buyer: the same document the buyer reads. */
export default async function SellerInvoicePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, orderId } = await params;
  const invoice = await loadMyInvoice(locale, sellerId, orderId);
  return (
    <>
      <InvoiceToolbar backHref={myOrderPath(sellerId, orderId)} number={invoice.number} />
      <InvoiceDocument invoice={invoice} locale={locale} />
    </>
  );
}
