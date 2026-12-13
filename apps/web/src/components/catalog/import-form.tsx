'use client';

import { CircleAlert, CircleCheck, FileUp, LoaderCircle } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type SyntheticEvent, useId, useRef, useState } from 'react';
import { useProblemMessage } from '@/components/forms/form-messages';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import type { ImportOutcome, UploadRequest } from '@/lib/catalog/actions';
import {
  csvContentType,
  IMPORT_MODES,
  IMPORT_TARGETS,
  type ImportMode,
  type ImportResult,
  type ImportTarget,
  importErrors,
  isImportInvalid,
  MAX_IMPORT_BYTES,
  TARGET_KEYS,
} from '@/lib/catalog/csv';

interface ImportFormProps {
  /** Asks the API for a signed upload policy; bound to the page's locale. */
  request: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** Runs the import of the uploaded file; bound to the page's locale. */
  run: (target: ImportTarget, uploadKey: string, mode: ImportMode) => Promise<ImportOutcome>;
}

type Phase = 'idle' | 'uploading' | 'importing';

interface Finished {
  readonly mode: ImportMode;
  readonly target: ImportTarget;
  readonly outcome: ImportOutcome;
}

const COUNTS = ['rows', 'created', 'updated', 'unchanged', 'published', 'unpublished'] as const;

/**
 * Sends a CSV file straight to the bucket with the policy the API signs, then asks the API to
 * check it (nothing saved) or apply it. The file never passes through the web server or the API's
 * request body; the API reads it back from the bucket.
 */
export function ImportForm({ request, run }: ImportFormProps) {
  const t = useTranslations('admin.catalog.imports');
  const problemMessage = useProblemMessage();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<ImportTarget>('products');
  const [mode, setMode] = useState<ImportMode>('validate');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | undefined>(undefined);
  const [finished, setFinished] = useState<Finished | undefined>(undefined);
  const busy = phase !== 'idle';

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (file === undefined) {
      setError(t('form.noFile'));
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setError(t('form.tooLarge', { size: String(MAX_IMPORT_BYTES / 1_048_576) }));
      return;
    }
    setError(undefined);
    setFinished(undefined);
    setPhase('uploading');
    try {
      const contentType = csvContentType(file.type);
      const requested = await request(contentType, file.size);
      if (!requested.ok) {
        setError(problemMessage(requested.problem));
        return;
      }
      const { policy } = requested;
      const body = new FormData();
      for (const [name, value] of Object.entries(policy.fields)) body.append(name, value);
      body.append('file', file, file.name);
      let response: Response;
      try {
        response = await fetch(policy.url, { method: 'POST', body });
      } catch {
        setError(t('form.uploadFailed'));
        return;
      }
      if (!response.ok) {
        setError(t('form.uploadFailed'));
        return;
      }
      setPhase('importing');
      const outcome = await run(target, policy.key, mode);
      setFinished({ mode, target, outcome });
    } finally {
      setPhase('idle');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={(event) => {
          void submit(event);
        }}
        className="space-y-5"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-target`} className="text-label">
            {t('form.target')}
          </label>
          <NativeSelect
            id={`${id}-target`}
            name="target"
            value={target}
            disabled={busy}
            onChange={(event) => {
              const value = event.target.value;
              if ((IMPORT_TARGETS as readonly string[]).includes(value)) {
                setTarget(value as ImportTarget);
              }
            }}
          >
            {IMPORT_TARGETS.map((option) => (
              <option key={option} value={option}>
                {t(`targets.${TARGET_KEYS[option]}`)}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-file`} className="text-label">
            {t('form.file')}
          </label>
          <input
            id={`${id}-file`}
            ref={fileInput}
            name="file"
            type="file"
            accept=".csv,text/csv,application/vnd.ms-excel,text/plain"
            required
            disabled={busy}
            className="block w-full rounded-md border border-input bg-background text-body file:me-3 file:h-11 file:border-0 file:bg-secondary file:px-4 file:text-button file:text-secondary-foreground disabled:opacity-50"
          />
          <p className="text-caption text-muted-foreground">
            {t('form.fileHint', { size: String(MAX_IMPORT_BYTES / 1_048_576) })}
          </p>
        </div>

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="mb-2 text-label">{t('form.mode')}</legend>
          {IMPORT_MODES.map((option) => (
            <label
              key={option}
              className="grid grid-cols-[auto_1fr] items-start gap-x-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-primary/5"
            >
              <input
                type="radio"
                name="mode"
                value={option}
                checked={mode === option}
                onChange={() => {
                  setMode(option);
                }}
                className="mt-0.5 size-5 accent-primary"
              />
              <span className="text-body">{t(`form.modes.${option}`)}</span>
              <span className="col-start-2 text-caption text-muted-foreground">
                {t(`form.modes.${option}Hint`)}
              </span>
            </label>
          ))}
        </fieldset>

        {error !== undefined && (
          <p role="alert" className="text-caption text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} aria-busy={busy}>
          {busy ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <FileUp aria-hidden="true" />
          )}
          {phase === 'uploading'
            ? t('form.uploading')
            : phase === 'importing'
              ? t('form.importing')
              : t(`form.submit.${mode}`)}
        </Button>
      </form>

      {finished !== undefined && <ImportOutcomeView finished={finished} />}
    </div>
  );
}

function ImportOutcomeView({ finished }: { finished: Finished }) {
  const t = useTranslations('admin.catalog.imports');
  const tErrors = useTranslations('errors');
  const format = useFormatter();
  const problemMessage = useProblemMessage();
  const { outcome, mode } = finished;

  if (outcome.ok) {
    return (
      <Alert variant="success" role="status" icon={<CircleCheck />}>
        <AlertTitle>{t(`result.${mode}`)}</AlertTitle>
        <AlertDescription>
          <Counts result={outcome.result} />
        </AlertDescription>
      </Alert>
    );
  }

  const { problem } = outcome;
  if (isImportInvalid(problem)) {
    const errors = importErrors(problem);
    return (
      <div className="space-y-3">
        <Alert variant="destructive" icon={<CircleAlert />}>
          <AlertTitle>{t('errors.title')}</AlertTitle>
          <AlertDescription>
            {t('errors.intro', {
              count: errors.length,
              n: format.number(errors.length, 'integer'),
            })}
          </AlertDescription>
        </Alert>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-body-sm">
            <thead className="bg-muted text-start">
              <tr>
                <th scope="col" className="px-3 py-2 text-start text-label">
                  {t('errors.row')}
                </th>
                <th scope="col" className="px-3 py-2 text-start text-label">
                  {t('errors.column')}
                </th>
                <th scope="col" className="px-3 py-2 text-start text-label">
                  {t('errors.message')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {errors.map((error, index) => (
                <tr key={`${String(index)}-${error.code}`}>
                  <td className="px-3 py-2 text-code">
                    {error.row === undefined
                      ? t('errors.wholeFile')
                      : format.number(error.row, 'integer')}
                  </td>
                  <td dir="ltr" className="px-3 py-2 text-code text-start">
                    {error.column ?? '—'}
                  </td>
                  <td className="px-3 py-2">{error.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const requestId = problem.status >= 500 ? problem.requestId : undefined;
  return (
    <Alert variant="destructive" icon={<CircleAlert />}>
      <AlertDescription>{problemMessage(problem)}</AlertDescription>
      {requestId !== undefined && (
        <p className="text-caption">
          {tErrors('supportCode')}:{' '}
          <span dir="ltr" className="text-code">
            {requestId}
          </span>
        </p>
      )}
    </Alert>
  );
}

function Counts({ result }: { result: ImportResult }) {
  const t = useTranslations('admin.catalog.imports.result');
  const format = useFormatter();
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
      {COUNTS.map((key) => (
        <div key={key} className="flex justify-between gap-2 sm:block">
          <dt className="text-caption text-muted-foreground">{t(key)}</dt>
          <dd className="text-code">{format.number(result[key], 'integer')}</dd>
        </div>
      ))}
    </dl>
  );
}
