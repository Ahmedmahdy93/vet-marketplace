import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { BuyerStatus } from '@/lib/buyers/forms';

/** Shown only for a blocked organization: an active one needs no badge. */
export function BuyerStatusBadge({ status }: { status: BuyerStatus }) {
  const t = useTranslations('admin.buyers.statuses');
  return status === 'blocked' ? <Badge variant="destructive">{t('blocked')}</Badge> : null;
}

/** A suspended or erased account; an active one needs no badge. */
export function AccountStatusBadge({ status }: { status: 'active' | 'suspended' | 'erased' }) {
  const t = useTranslations('admin.accounts.statuses');
  if (status === 'active') return null;
  return <Badge variant={status === 'suspended' ? 'destructive' : 'neutral'}>{t(status)}</Badge>;
}
