import type { ReactNode } from 'react';
import { CatalogNav } from '@/components/catalog/catalog-nav';

/** The catalog half of the staff area: products or terms, each with its own pages. */
export default function CatalogLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CatalogNav />
      <div className="space-y-6">{children}</div>
    </>
  );
}
