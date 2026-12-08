/**
 * What a person signs in with: an email address or a phone number. Emails are lowercased;
 * phones become E.164 (`+201012345678`). Egyptian local numbers (`01012345678`) and the
 * `0020` prefix are accepted; the validation pipe has already turned Arabic-Indic digits
 * into ASCII.
 */
export type Identifier =
  | { readonly kind: 'email'; readonly value: string }
  | { readonly kind: 'phone'; readonly value: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const E164 = /^\+[1-9][0-9]{7,14}$/;
const EGYPT_LOCAL = /^0[0-9]{9,10}$/;

export function parseIdentifier(raw: string): Identifier | undefined {
  const trimmed = raw.trim();
  if (trimmed.includes('@')) {
    const value = trimmed.toLowerCase();
    return EMAIL.test(value) && value.length <= 254 ? { kind: 'email', value } : undefined;
  }
  const phone = normalizePhone(trimmed);
  return phone === undefined ? undefined : { kind: 'phone', value: phone };
}

export function normalizePhone(raw: string): string | undefined {
  let digits = raw.replace(/[\s().-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (EGYPT_LOCAL.test(digits)) digits = `+20${digits.slice(1)}`;
  else if (/^20[0-9]{9,10}$/.test(digits)) digits = `+${digits}`;
  return E164.test(digits) ? digits : undefined;
}
