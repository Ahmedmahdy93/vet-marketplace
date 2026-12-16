import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { InvoiceDocument, InvoiceToolbar } from '@/components/orders/invoice-document';
import { resolveLocale } from '@/i18n/server';
import { loadDeskInvoice } from '@/lib/orders/desk-server';
import { deskOrderPath } from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string; orderId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { orderId } = await params;
  const [invoice, t] = await Promise.all([
    loadDeskInvoice(locale, orderId),
    getTranslations({ locale, namespace: 'invoice' }),
  ]);
  return { title: t('pageTitle', { number: invoice.number }) };
}

/** A delivered order's invoice for staff: the same document the buyer and the store read. */
export default async function DeskInvoicePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { orderId } = await params;
  const invoice = await loadDeskInvoice(locale, orderId);
  return (
    <>
      <InvoiceToolbar backHref={deskOrderPath(orderId)} number={invoice.number} />
      <InvoiceDocument invoice={invoice} locale={locale} />
    </>
  );
}
