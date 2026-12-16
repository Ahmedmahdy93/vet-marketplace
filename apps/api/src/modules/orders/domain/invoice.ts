import type { OrderStatus, StatusChange } from './order.js';

/**
 * The invoice of an order (spec, "Language": invoices are stored in both languages; Consumer
 * Protection Law 181 of 2018, articles 5 and 10: an invoice in Arabic, other languages beside it,
 * naming the supplier, the date, the products, their quantities and prices). It is the frozen
 * order read as the document of the sale, the same for the buyer, the store and staff. It exists
 * once the sale is complete, when the order is delivered, the moment the tax authority's
 * e-invoice will be issued from later (architecture doc, "Extensibility"); it carries the order's
 * number and is dated by the delivery. Nothing is stored for it: every value it prints was
 * frozen when the order was placed, or is a name the platform keeps in every language.
 */
export const INVOICED_STATUSES = ['delivered', 'closed'] as const satisfies readonly OrderStatus[];

export function hasInvoice(status: OrderStatus): boolean {
  return (INVOICED_STATUSES as readonly string[]).includes(status);
}

/** When the order was delivered: the last step to `delivered`, which no later step undoes. */
export function deliveredAtOf(changes: readonly StatusChange[]): Date | undefined {
  return changes.findLast((change) => change.toStatus === 'delivered')?.createdAt;
}

/** A name in each language it exists in, keyed by language code. */
export type Names = Readonly<Record<string, string>>;

/** The names among `translations` in the invoice's languages, in their order; languages without one are left out. */
export function namesIn(
  translations: readonly { readonly languageCode: string; readonly name: string }[],
  languages: readonly string[],
): Names {
  const names: Record<string, string> = {};
  for (const language of languages) {
    const found = translations.find((translation) => translation.languageCode === language);
    if (found !== undefined) names[language] = found.name;
  }
  return names;
}
