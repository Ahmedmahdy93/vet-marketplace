import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { BADGE_OF_DELIVERY_STATUS, type DeliveryStatus } from '@/lib/notifications/forms';

/** Works in Server and Client Components alike (next-intl's hook does both). */
export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }) {
  const t = useTranslations('admin.notifications.deliveries.statuses');
  return <Badge variant={BADGE_OF_DELIVERY_STATUS[status]}>{t(status)}</Badge>;
}
