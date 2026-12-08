'use client';

import { useTranslations, useFormatter } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { NativeSelect } from '@/components/ui/native-select';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { InviteValues } from '@/lib/organizations/actions';

interface InviteFormProps {
  action: (
    state: FormStatus<InviteValues>,
    formData: FormData,
  ) => Promise<FormStatus<InviteValues>>;
}

/** Creates an invite code and shows it once: the API keeps only its hash. */
export function InviteForm({ action }: InviteFormProps) {
  const t = useTranslations('organizations');
  const format = useFormatter();
  const [state, formAction] = useActionState(action, IDLE);
  const created = state.status === 'success' ? state.values : undefined;

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {created?.code !== undefined && created.expiresAt !== undefined && (
        <FormSuccess>
          <p>{t('invites.created')}</p>
          <p className="my-2">
            <code dir="ltr" className="rounded-md bg-background px-2 py-1 text-code select-all">
              {created.code}
            </code>
          </p>
          <p>
            {t('invites.expires', { date: format.dateTime(new Date(created.expiresAt), 'long') })}
          </p>
        </FormSuccess>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="invite-role" className="text-label">
          {t('invites.role')}
        </label>
        <NativeSelect id="invite-role" name="role" defaultValue="member">
          <option value="member">{t('roles.member')}</option>
          <option value="owner">{t('roles.owner')}</option>
        </NativeSelect>
      </div>
      <SubmitButton variant="outline">{t('invites.submit')}</SubmitButton>
    </form>
  );
}
