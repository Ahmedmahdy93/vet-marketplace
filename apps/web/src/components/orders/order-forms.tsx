'use client';

import { FileUp, LoaderCircle, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useActionState, useId, useState } from 'react';
import { FormError, FormSuccess, useProblemMessage } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { Button } from '@/components/ui/button';
import { type FormStatus, IDLE } from '@/lib/forms';
import {
  MAX_CANCEL_REASON_LENGTH,
  MAX_PROOF_BYTES,
  MAX_PROOF_REFERENCE_LENGTH,
  PROOF_REFERENCE_PATTERN,
  PROOF_TYPES,
  type ProofValues,
} from '@/lib/orders/forms';
import type { UploadRequest } from '@/lib/uploads/request';

interface CancelOrderFormProps {
  /** The order's version as the page showed it: a step the seller took since makes the API refuse. */
  version: number;
  /** `cancelOrder` with the locale, the organization and the order bound. */
  action: (
    state: FormStatus<{ reason: string }>,
    formData: FormData,
  ) => Promise<FormStatus<{ reason: string }>>;
}

/** Cancels the order before it ships; the reason is optional and the store reads it. */
export function CancelOrderForm({ version, action }: CancelOrderFormProps) {
  const t = useTranslations('buyer.order.cancel');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm'))) event.preventDefault();
      }}
    >
      <input type="hidden" name="version" value={version} />
      <TextareaField
        name="reason"
        label={t('reason')}
        description={t('reasonHint')}
        error={fields.reason}
        defaultValue={values.reason ?? ''}
        dir="auto"
        rows={2}
        maxLength={MAX_CANCEL_REASON_LENGTH}
      />
      <FormError state={state} />
      <SubmitButton variant="destructive">{t('submit')}</SubmitButton>
    </form>
  );
}

interface ProofFormProps {
  /** Rendered once per page: a second click sends the same proof, which the API keeps once. */
  idempotencyKey: string;
  /** Asks the API for a signed upload policy for the receipt; bound to the page's locale. */
  requestUpload: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** `sendProof` with the locale, the organization and the order bound. */
  action: (state: FormStatus<ProofValues>, formData: FormData) => Promise<FormStatus<ProofValues>>;
}

interface Receipt {
  readonly key: string;
  readonly name: string;
}

/**
 * The InstaPay transfer's proof for the store: the transfer's reference, a picture or PDF of the
 * receipt, or both. The file goes straight to the bucket when it is picked and travels as a key.
 */
export function ProofForm({ idempotencyKey, requestUpload, action }: ProofFormProps) {
  const t = useTranslations('buyer.order.proof');
  const problemMessage = useProblemMessage();
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE);
  const [receipt, setReceipt] = useState<Receipt | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};

  const upload = async (file: File): Promise<Receipt | string> => {
    if (!(PROOF_TYPES as readonly string[]).includes(file.type)) return t('wrongType');
    if (file.size > MAX_PROOF_BYTES) {
      return t('tooLarge', { size: String(MAX_PROOF_BYTES / 1_048_576) });
    }
    const requested = await requestUpload(file.type, file.size);
    if (!requested.ok) return problemMessage(requested.problem);
    const { policy } = requested;
    const body = new FormData();
    for (const [name, value] of Object.entries(policy.fields)) body.append(name, value);
    body.append('file', file);
    let response: Response;
    try {
      response = await fetch(policy.url, { method: 'POST', body });
    } catch {
      return t('uploadFailed');
    }
    if (!response.ok) return t('uploadFailed');
    return { key: policy.key, name: file.name };
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    setFailure(undefined);
    setUploading(true);
    void upload(file)
      .then((result) => {
        if (typeof result === 'string') setFailure(result);
        else setReceipt(result);
      })
      .finally(() => {
        setUploading(false);
      });
  };

  if (state.status === 'success') return <FormSuccess>{t('sent')}</FormSuccess>;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="uploadKey" value={receipt?.key ?? ''} />
      <TextField
        name="reference"
        label={t('reference')}
        description={t('referenceHint')}
        error={fields.reference}
        defaultValue={values.reference ?? ''}
        dir="ltr"
        maxLength={MAX_PROOF_REFERENCE_LENGTH}
        pattern={PROOF_REFERENCE_PATTERN}
        autoComplete="off"
      />
      <div className="space-y-2">
        <p id={`${id}-receipt`} className="text-label">
          {t('receipt')}
        </p>
        {receipt === undefined ? (
          <label
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-4 text-label hover:bg-accent has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
            aria-describedby={`${id}-receipt-hint`}
          >
            {uploading ? (
              <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
            ) : (
              <FileUp aria-hidden="true" className="size-5" />
            )}
            {uploading ? t('uploading') : t('pickReceipt')}
            <input
              type="file"
              accept={PROOF_TYPES.join(',')}
              className="sr-only"
              disabled={uploading}
              onChange={onPick}
              aria-labelledby={`${id}-receipt`}
            />
          </label>
        ) : (
          <p className="flex items-center gap-2 text-body-sm">
            <span dir="auto" className="truncate">
              {receipt.name}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('removeReceipt')}
              onClick={() => {
                setReceipt(undefined);
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </p>
        )}
        <p id={`${id}-receipt-hint`} className="text-body-sm text-muted-foreground">
          {t('receiptHint', { size: String(MAX_PROOF_BYTES / 1_048_576) })}
        </p>
        {(failure ?? fields.uploadKey) !== undefined && (
          <p role="alert" className="text-body-sm text-destructive">
            {failure ?? fields.uploadKey}
          </p>
        )}
      </div>
      <FormError state={state} />
      <SubmitButton disabled={uploading}>{t('submit')}</SubmitButton>
    </form>
  );
}
