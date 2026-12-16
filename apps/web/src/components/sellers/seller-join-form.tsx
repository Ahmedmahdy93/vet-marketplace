'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { type FormStatus, IDLE } from '@/lib/forms';
import { sellerAreaPath } from '@/lib/seller/forms';
import type { SellerJoinValues } from '@/lib/sellers/actions';

interface SellerJoinFormProps {
  action: (
    state: FormStatus<SellerJoinValues>,
    formData: FormData,
  ) => Promise<FormStatus<SellerJoinValues>>;
  initialCode?: string | undefined;
}

/** Enters the one-time code for a seller's team; on success the page says which team was joined. */
export function SellerJoinForm({ action, initialCode }: SellerJoinFormProps) {
  const t = useTranslations('sellers.join');
  const roles = useTranslations('organizations.roles');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : { code: initialCode };
  const fields = state.status === 'error' ? state.fields : {};

  if (state.status === 'success' && state.values?.sellerName !== undefined) {
    const role = state.values.role === 'owner' ? roles('owner') : roles('member');
    return (
      <div className="space-y-4">
        <FormSuccess>
          <p>{t('joined', { name: state.values.sellerName, role })}</p>
          <p className="mt-2">{t('next')}</p>
        </FormSuccess>
        {state.values.sellerId !== undefined && (
          <Link href={sellerAreaPath(state.values.sellerId)} className={buttonVariants()}>
            {t('open')}
          </Link>
        )}
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      <TextField
        name="code"
        label={t('code')}
        error={fields.code}
        defaultValue={values.code}
        autoComplete="off"
        dir="ltr"
        pattern="[A-Za-z0-9_\-]{22}"
        maxLength={22}
        required
      />
      <SubmitButton className="w-full">{t('submit')}</SubmitButton>
    </form>
  );
}
