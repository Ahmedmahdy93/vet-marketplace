/** A phone number in E.164: `+` and 8 to 15 digits. */
export const E164_PHONE = /^\+[1-9][0-9]{7,14}$/;

const EGYPT_LOCAL = /^0[0-9]{9,10}$/;

/**
 * Turns what people type into E.164, or undefined. Egyptian local numbers (`01012345678`), the
 * `0020` prefix and `20…` are accepted; spaces, dots, dashes and brackets are dropped. Callers
 * have already turned Arabic-Indic digits into ASCII (the API's validation pipe does).
 */
export function normalizePhone(raw: string): string | undefined {
  let digits = raw.replace(/[\s().-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (EGYPT_LOCAL.test(digits)) digits = `+20${digits.slice(1)}`;
  else if (/^20[0-9]{9,10}$/.test(digits)) digits = `+${digits}`;
  return E164_PHONE.test(digits) ? digits : undefined;
}
