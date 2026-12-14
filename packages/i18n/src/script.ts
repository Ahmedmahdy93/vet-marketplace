import type { Language } from './languages.js';

/**
 * The language of text a person wrote, told from its script (architecture doc, "Multilingual
 * data": text people write is stored as written with its language code, detected when saved).
 * Arabic letters make it Arabic; otherwise Latin letters make it English, the only other active
 * language. Text without letters counts as Arabic, the default language.
 */
export function languageOfText(text: string): Language {
  const arabic = (text.match(/\p{Script=Arabic}/gu) ?? []).length;
  const latin = (text.match(/\p{Script=Latin}/gu) ?? []).length;
  return arabic >= latin ? 'ar' : 'en';
}
