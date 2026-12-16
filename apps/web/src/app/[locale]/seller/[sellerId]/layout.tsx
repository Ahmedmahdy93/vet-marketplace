import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { SellerAreaNav } from '@/components/seller/seller-area-nav';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { resolveLocale } from '@/i18n/server';
import { loadMySeller } from '@/lib/seller/server';

interface SellerAreaLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string; sellerId: string }>;
}

export default async function SellerAreaLayout({ children, params }: SellerAreaLayoutProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, t, roles] = await Promise.all([
    loadMySeller(locale, sellerId),
    getTranslations('seller'),
    getTranslations('organizations.roles'),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12 print:max-w-none print:p-0">
      <div className="print:hidden">
        <p className="text-label text-primary">{t('eyebrow')}</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-h1">{seller.name}</h1>
          <SellerStatusBadge status={seller.status} />
        </div>
        {seller.role !== null && (
          <p className="mt-1 text-body-sm text-muted-foreground">
            {t('roleLine', { role: roles(seller.role) })}
          </p>
        )}
        <SellerAreaNav sellerId={seller.id} />
      </div>
      <div className="mt-6 space-y-6 print:mt-0">{children}</div>
    </div>
  );
}
