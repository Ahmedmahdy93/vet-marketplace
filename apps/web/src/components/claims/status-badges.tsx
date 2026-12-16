import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { BADGE_OF_CLAIM_STATUS, type ClaimStatus } from '@/lib/claims/forms';

/** Works in Server and Client Components alike (next-intl's hook does both). */
export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const t = useTranslations('claims.statuses');
  return <Badge variant={BADGE_OF_CLAIM_STATUS[status]}>{t(status)}</Badge>;
}
