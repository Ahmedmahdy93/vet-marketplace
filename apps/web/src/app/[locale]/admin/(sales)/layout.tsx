import type { ReactNode } from 'react';
import { SalesNav } from '@/components/admin/sales-nav';

/** The sales half of the staff area: every order, every payment and the monthly statements. */
export default function SalesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="print:hidden">
        <SalesNav />
      </div>
      <div className="space-y-6">{children}</div>
    </>
  );
}
