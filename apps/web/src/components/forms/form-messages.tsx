'use client';

import { CircleAlert, CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { fallbackMessageKey, type Problem } from '@/lib/api/problem';
import type { FormOutcome } from '@/lib/forms';

/** The API's own words when it gave some (they are in the request's language), else a generic line. */
export function useProblemMessage(): (problem: Problem) => string {
  const t = useTranslations('errors');
  return (problem) => problem.detail ?? problem.title ?? t(`api.${fallbackMessageKey(problem)}`);
}

interface FormErrorProps {
  state: FormOutcome;
  /** Replaces the problem's text; for forms that must not repeat what the API knows. */
  message?: string | undefined;
}

/** The failure of the last submit, with the support code when it was the server's fault. */
export function FormError({ state, message }: FormErrorProps) {
  const t = useTranslations('errors');
  const problemMessage = useProblemMessage();
  if (state.status !== 'error') return null;
  const { problem } = state;
  const requestId = problem.status >= 500 ? problem.requestId : undefined;
  return (
    <Alert variant="destructive" icon={<CircleAlert />}>
      <AlertDescription>{message ?? problemMessage(problem)}</AlertDescription>
      {requestId !== undefined && (
        <p className="text-caption">
          {t('supportCode')}:{' '}
          <span dir="ltr" className="text-code">
            {requestId}
          </span>
        </p>
      )}
    </Alert>
  );
}

export function FormSuccess({ children }: { children: ReactNode }) {
  return (
    <Alert variant="success" role="status" icon={<CircleCheck />}>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
