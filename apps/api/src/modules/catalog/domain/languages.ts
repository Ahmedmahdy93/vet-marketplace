/** The required languages that have no translation row: what the completeness badge shows. */
export function missingLanguages(
  translations: readonly { readonly languageCode: string }[],
  required: readonly string[],
): string[] {
  return required.filter(
    (code) => !translations.some((translation) => translation.languageCode === code),
  );
}
