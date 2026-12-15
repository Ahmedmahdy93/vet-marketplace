'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { NativeSelect } from '@/components/ui/native-select';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { SellerInviteValues } from '@/lib/sellers/actions';

interface SellerInviteFormProps {
  action: (
    state: FormStatus<SellerInviteValues>,
    formData: FormData,
  ) => Promise<FormStatus<SellerInviteValues>>;
  /** Staff usually invite the first owner; an owner usually invites a member. */
  defaultRole?: 'owner' | 'member' | undefined;
}

/** Creates an invite code for a seller's team and shows it once: the API keeps only its hash. */
export function SellerInviteForm({ action, defaultRole = 'owner' }: SellerInviteFormProps) {
  const t = useTranslations('admin.sellers.invites');
  const roles = useTranslations('organizations.roles');
  const format = useFormatter();
  const [state, formAction] = useActionState(action, IDLE);
  const created = state.status === 'success' ? state.values : undefined;

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {created?.code !== undefined && created.expiresAt !== undefined && (
        <FormSuccess>
          <p>{t('created')}</p>
          <p className="my-2">
            <code dir="ltr" className="rounded-md bg-background px-2 py-1 text-code select-all">
              {created.code}
            </code>
          </p>
          <p>{t('expires', { date: format.dateTime(new Date(created.expiresAt), 'long') })}</p>
        </FormSuccess>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="seller-invite-role" className="text-label">
          {t('role')}
        </label>
        <NativeSelect id="seller-invite-role" name="role" defaultValue={defaultRole}>
          <option value="owner">{roles('owner')}</option>
          <option value="member">{roles('member')}</option>
        </NativeSelect>
      </div>
      <SubmitButton variant="outline">{t('submit')}</SubmitButton>
    </form>
  );
}
