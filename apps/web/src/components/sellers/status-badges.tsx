import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { BADGE_OF_REQUEST_STATUS, type RequestStatus } from '@/lib/seller/forms';
import {
  BADGE_OF_OFFER_STATUS,
  BADGE_OF_SELLER_STATUS,
  type OfferStatus,
  type SellerStatus,
} from '@/lib/sellers/forms';

/** Works in Server and Client Components alike (next-intl's hook does both). */
export function SellerStatusBadge({ status }: { status: SellerStatus }) {
  const t = useTranslations('admin.sellers.statuses');
  return <Badge variant={BADGE_OF_SELLER_STATUS[status]}>{t(status)}</Badge>;
}

export function OfferStatusBadge({ status }: { status: OfferStatus }) {
  const t = useTranslations('admin.offers.statuses');
  return <Badge variant={BADGE_OF_OFFER_STATUS[status]}>{t(status)}</Badge>;
}

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const t = useTranslations('seller.requests.statuses');
  return <Badge variant={BADGE_OF_REQUEST_STATUS[status]}>{t(status)}</Badge>;
}
