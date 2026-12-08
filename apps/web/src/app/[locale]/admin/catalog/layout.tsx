import type { ReactNode } from 'react';
import { CatalogNav } from '@/components/catalog/catalog-nav';
import { isAdmin } from '@/lib/admin/forms';
import { currentClaims } from '@/lib/auth/server';

/** The catalog half of the staff area: products or terms, each with its own pages; imports for admins. */
export default async function CatalogLayout({ children }: { children: ReactNode }) {
  const claims = await currentClaims();
  return (
    <>
      <CatalogNav admin={claims !== undefined && isAdmin(claims.roles)} />
      <div className="space-y-6">{children}</div>
    </>
  );
}
