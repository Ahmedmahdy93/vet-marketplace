import type { ReactNode } from 'react';
import { SellersNav } from '@/components/sellers/sellers-nav';

/** The sellers half of the staff area: the sellers themselves, or every seller's offers. */
export default function SellersLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SellersNav />
      <div className="space-y-6">{children}</div>
    </>
  );
}
