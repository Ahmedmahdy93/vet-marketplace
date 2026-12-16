import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import {
  BADGE_OF_ORDER_STATUS,
  BADGE_OF_PAYMENT_STATUS,
  BADGE_OF_PROOF_STATUS,
  type OrderStatus,
  type PaymentStatus,
  type ProofStatus,
} from '@/lib/orders/forms';

/** Works in Server and Client Components alike (next-intl's hook does both). */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const t = useTranslations('buyer.orderStatuses');
  return <Badge variant={BADGE_OF_ORDER_STATUS[status]}>{t(status)}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const t = useTranslations('buyer.paymentStatuses');
  return <Badge variant={BADGE_OF_PAYMENT_STATUS[status]}>{t(status)}</Badge>;
}

export function ProofStatusBadge({ status }: { status: ProofStatus }) {
  const t = useTranslations('buyer.proofStatuses');
  return <Badge variant={BADGE_OF_PROOF_STATUS[status]}>{t(status)}</Badge>;
}
