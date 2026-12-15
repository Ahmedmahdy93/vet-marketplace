import { type DomainErrorItem, isValidationIssueCode, type ProblemError } from '@vet/contracts';
import { errorText, type Language, validationIssueText } from '@vet/i18n';

/**
 * A domain error's field or record as an `errors[]` entry of problem details, with its text in
 * the request's language and its record ids (such as `lineId`) as keys of the entry. A cart's
 * `issues` use the same shape, so a client reads a cart and a refused checkout alike.
 */
export function problemErrorOf(item: DomainErrorItem, language: Language): ProblemError {
  const params = item.params ?? {};
  const detail = isValidationIssueCode(item.code)
    ? validationIssueText(language, item.code, params)
    : errorText(language, item.code, params).detail;
  const error: ProblemError = { ...item.records, code: item.code, detail };
  if (item.pointer !== undefined) error.pointer = item.pointer;
  if (Object.keys(params).length > 0) error.params = params;
  return error;
}
