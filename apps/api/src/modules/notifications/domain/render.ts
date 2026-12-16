import { isLanguage, localeTag } from '@vet/i18n';
import { formatPrice, isDecimalString, Money } from '@vet/money';
import { IntlMessageFormat } from 'intl-messageformat';

/** The values a message's text may use: names from `MESSAGE_KINDS`, strings and counts. */
export type MessageValues = Readonly<Record<string, string | number>>;

/** Our languages get the Egyptian locale with Western digits; any other code is passed as it is. */
function localeOf(languageCode: string): string {
  return isLanguage(languageCode) ? localeTag(languageCode) : languageCode;
}

/** Why the source does not compile as an ICU message, or undefined when it does. */
export function compileError(source: string, languageCode: string): string | undefined {
  try {
    new IntlMessageFormat(source, localeOf(languageCode));
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** The shape of the parsed message we walk: arguments, plurals and selects name a value; tags and options nest. */
interface AstNode {
  readonly type: number;
  readonly value?: unknown;
  readonly options?: Readonly<Record<string, { readonly value: readonly AstNode[] }>>;
  readonly children?: readonly AstNode[];
}

const ARGUMENT_TYPES = new Set([1, 2, 3, 4, 5, 6]); // argument, number, date, time, select, plural
const TAG_TYPE = 8;

/** The names of the values the message uses, in order of first use. Throws when the message does not compile. */
export function messageArguments(source: string): string[] {
  const names: string[] = [];
  const walk = (nodes: readonly AstNode[]): void => {
    for (const node of nodes) {
      if (ARGUMENT_TYPES.has(node.type) && typeof node.value === 'string') {
        if (!names.includes(node.value)) names.push(node.value);
      }
      if (node.options !== undefined) {
        for (const option of Object.values(node.options)) walk(option.value);
      }
      if (node.type === TAG_TYPE && node.children !== undefined) walk(node.children);
    }
  };
  walk(new IntlMessageFormat(source, 'en').getAst());
  return names;
}

/**
 * The values with each named amount (a decimal string, as events carry money) written as a price
 * in the message's language: "1,285.50 ج.م." in Arabic, "EGP 1,285.50" otherwise. A value that is
 * not a decimal string is left as it is.
 */
export function withAmounts(
  values: MessageValues,
  amounts: readonly string[],
  languageCode: string,
): MessageValues {
  if (amounts.length === 0) return values;
  const formatted: Record<string, string | number> = { ...values };
  for (const name of amounts) {
    const value = values[name];
    if (typeof value === 'string' && isDecimalString(value)) {
      formatted[name] = formatPrice(Money.of(value), languageCode === 'ar' ? 'ar' : 'en');
    }
  }
  return formatted;
}

/** Formats one text in the language, Arabic plural forms included. */
export function renderText(source: string, languageCode: string, values: MessageValues): string {
  const result = new IntlMessageFormat(source, localeOf(languageCode)).format(values);
  return typeof result === 'string' ? result : String(result);
}

export interface RenderedText {
  readonly subject: string | null;
  readonly body: string;
}

export function renderTranslation(
  translation: { readonly subject: string | null; readonly body: string },
  languageCode: string,
  values: MessageValues,
): RenderedText {
  return {
    subject:
      translation.subject === null ? null : renderText(translation.subject, languageCode, values),
    body: renderText(translation.body, languageCode, values),
  };
}

/** The values of a WhatsApp template's placeholders, in its order, as the text Meta puts in. */
export function whatsappValues(parameters: readonly string[], values: MessageValues): string[] {
  return parameters.map((name) => String(values[name] ?? ''));
}
