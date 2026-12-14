import type { ReactNode } from 'react';
import { SellersNav } from '@/components/sellers/sellers-nav';

/** Every seller's offers share the sellers' sub-navigation. */
export default function OffersLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SellersNav />
      <div className="space-y-6">{children}</div>
    </>
  );
}
