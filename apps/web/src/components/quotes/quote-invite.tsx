import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { quoteForProductHref } from '@/lib/quotes/forms';

interface QuoteInviteProps {
  productId: string;
  /** The organizations the person orders for; one link each when there are several. */
  organizations: readonly { readonly id: string; readonly name: string }[];
}

/** On a product page: the way to ask stores for a price on a large quantity of the product. */
export async function QuoteInvite({ productId, organizations }: QuoteInviteProps) {
  const t = await getTranslations('buyer.quotes.invite');
  const linkClass = 'font-medium text-primary underline-offset-4 hover:underline';
  return (
    <aside className="mt-4 rounded-lg border border-dashed p-4">
      <p className="text-body-sm">{t('text')}</p>
      {organizations.length === 1 ? (
        <Link
          href={quoteForProductHref(organizations[0]?.id ?? '', productId)}
          className={`${linkClass} mt-2 inline-block text-body-sm`}
        >
          {t('link')}
        </Link>
      ) : (
        <ul className="mt-2 space-y-1 text-body-sm">
          {organizations.map((organization) => (
            <li key={organization.id}>
              <Link href={quoteForProductHref(organization.id, productId)} className={linkClass}>
                {t('linkFor', { organization: organization.name })}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
