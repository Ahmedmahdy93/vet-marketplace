import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

type Status = 'unverified' | 'pending' | 'verified' | 'rejected';

const VARIANTS = {
  unverified: 'neutral',
  pending: 'warning',
  verified: 'success',
  rejected: 'destructive',
} as const;

/** Works in Server and Client Components alike (next-intl's hook does both). */
export function VerificationBadge({ status }: { status: Status }) {
  const t = useTranslations('organizations.statuses');
  return <Badge variant={VARIANTS[status]}>{t(status)}</Badge>;
}
