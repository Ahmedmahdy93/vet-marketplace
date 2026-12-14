'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { ZonesValues } from '@/lib/sellers/actions';
import { DELIVERY_MODES, MAX_DELIVERY_ZONES, type ZoneValues } from '@/lib/sellers/forms';

interface DeliveryZonesFormProps {
  regions: readonly { readonly code: string; readonly name: string }[];
  zones: readonly ZoneValues[];
  version: number;
  action: (state: FormStatus<ZonesValues>, formData: FormData) => Promise<FormStatus<ZonesValues>>;
  /** Operations staff see the list; only administrators change it. */
  readOnly?: boolean | undefined;
}

interface ZoneRow extends ZoneValues {
  readonly key: number;
}

/**
 * The governorates a seller delivers to, as one list: how it ships to each and the fee the buyer
 * pays. The rows live in state so they survive a failed submit as typed; the API checks the
 * codes and the amounts and answers 422 under the row.
 */
export function DeliveryZonesForm({
  regions,
  zones,
  version,
  action,
  readOnly = false,
}: DeliveryZonesFormProps) {
  const t = useTranslations('admin.sellers.zones');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = state.status === 'error' ? state.fields : {};
  const [rows, setRows] = useState<ZoneRow[]>(() => zones.map((zone, key) => ({ key, ...zone })));
  const [nextKey, setNextKey] = useState(zones.length);

  const addRow = () => {
    setRows([...rows, { key: nextKey, regionCode: '', mode: 'courier', fee: '' }]);
    setNextKey(nextKey + 1);
  };
  const updateRow = (key: number, change: Partial<ZoneValues>) => {
    setRows(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  };
  const removeRow = (key: number) => {
    setRows(rows.filter((row) => row.key !== key));
  };

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <fieldset disabled={readOnly} className="space-y-4">
        <input type="hidden" name="version" value={version} />
        {rows.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <ol className="space-y-3">
            {rows.map((row, at) => {
              const prefix = `zones.${String(at)}`;
              const rowError =
                fields[`${prefix}.regionCode`] ??
                fields[`${prefix}.fee`] ??
                fields[`${prefix}.mode`];
              return (
                <li key={row.key} className="space-y-1.5 rounded-md border p-3">
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`${prefix}.regionCode`} className="text-label">
                        {t('region')}
                      </label>
                      <NativeSelect
                        id={`${prefix}.regionCode`}
                        name={`${prefix}.regionCode`}
                        value={row.regionCode}
                        onChange={(event) => {
                          updateRow(row.key, { regionCode: event.target.value });
                        }}
                        aria-invalid={fields[`${prefix}.regionCode`] !== undefined || undefined}
                        required
                      >
                        <option value="">{t('regionPlaceholder')}</option>
                        {regions.map((region) => (
                          <option key={region.code} value={region.code}>
                            {region.name}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`${prefix}.mode`} className="text-label">
                        {t('mode')}
                      </label>
                      <NativeSelect
                        id={`${prefix}.mode`}
                        name={`${prefix}.mode`}
                        value={row.mode}
                        onChange={(event) => {
                          updateRow(row.key, { mode: event.target.value });
                        }}
                      >
                        {DELIVERY_MODES.map((mode) => (
                          <option key={mode} value={mode}>
                            {t(`modes.${mode}`)}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`${prefix}.fee`} className="text-label">
                        {t('fee')}
                      </label>
                      <Input
                        id={`${prefix}.fee`}
                        name={`${prefix}.fee`}
                        value={row.fee}
                        onChange={(event) => {
                          updateRow(row.key, { fee: event.target.value });
                        }}
                        placeholder="0"
                        dir="ltr"
                        inputMode="decimal"
                        pattern="\d{1,13}(\.\d{1,2})?"
                        autoComplete="off"
                        aria-invalid={fields[`${prefix}.fee`] !== undefined || undefined}
                      />
                    </div>
                    {!readOnly && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t('remove')}
                        onClick={() => {
                          removeRow(row.key);
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  {rowError !== undefined && (
                    <p className="text-caption text-destructive">{rowError}</p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {fields.zones !== undefined && (
          <p className="text-caption text-destructive">{fields.zones}</p>
        )}
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {rows.length < MAX_DELIVERY_ZONES && (
              <Button type="button" variant="outline" size="sm" onClick={addRow}>
                <Plus aria-hidden="true" />
                {t('add')}
              </Button>
            )}
            <SubmitButton size="sm">{t('submit')}</SubmitButton>
          </div>
        )}
      </fieldset>
    </form>
  );
}
