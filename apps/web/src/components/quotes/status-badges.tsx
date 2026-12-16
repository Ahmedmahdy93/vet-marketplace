import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import {
  BADGE_OF_QUOTE_STATUS,
  BADGE_OF_REQUEST_STATUS,
  type QuoteStatus,
  type RequestStatus,
} from '@/lib/quotes/forms';

/** Works in Server and Client Components alike (next-intl's hook does both). */
export function QuoteRequestStatusBadge({ status }: { status: RequestStatus }) {
  const t = useTranslations('quotes.requestStatuses');
  return <Badge variant={BADGE_OF_REQUEST_STATUS[status]}>{t(status)}</Badge>;
}

export function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  const t = useTranslations('quotes.statuses');
  return <Badge variant={BADGE_OF_QUOTE_STATUS[status]}>{t(status)}</Badge>;
}
