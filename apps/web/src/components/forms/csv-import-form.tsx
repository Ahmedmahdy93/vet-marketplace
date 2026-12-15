'use client';

import { type CsvTable, formatCsv, parseCsvTable } from '@vet/csv';
import { CircleAlert, CircleCheck, FileUp, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, type SyntheticEvent, useId, useRef, useState } from 'react';
import { ColumnMapper } from '@/components/forms/column-mapper';
import { useProblemMessage } from '@/components/forms/form-messages';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { Problem, ProblemError } from '@/lib/api/problem';
import {
  type ColumnMapping,
  csvContentType,
  headerMatches,
  IMPORT_MODES,
  type ImportError,
  type ImportMode,
  type ImportOutcome,
  importErrors,
  importRows,
  matchColumns,
  MAX_IMPORT_BYTES,
  remapTable,
} from '@/lib/csv-import';
import type { UploadRequest } from '@/lib/uploads/request';

export interface ImportCount {
  readonly label: string;
  readonly value: number;
}

interface CsvImportFormProps<R> {
  /** Asks the API for a signed upload policy; bound to the page's locale. */
  request: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** Runs the import of the uploaded file; bound to the page's locale and whatever it is for. */
  run: (uploadKey: string, mode: ImportMode) => Promise<ImportOutcome<R>>;
  /** The result's counts to show, labelled by the screen. */
  countsOf: (result: R) => readonly ImportCount[];
  /** The API's code for "every row was checked and these failed": its errors become the table. */
  invalidCode: string;
  /** Rows that went through but deserve a look; shown as a table under the result. */
  warningsOf?: ((result: R) => readonly ProblemError[]) | undefined;
  /** Anything else to show under the counts, such as a link to a log. */
  resultOf?: ((result: R) => ReactNode) | undefined;
  /**
   * The template's columns. Given, a file whose header differs is mapped to them in the browser
   * before it is uploaded, so a supplier's sheet goes in without being renamed by hand.
   */
  columns?: readonly string[] | undefined;
  /** Fields above the file, such as what the file holds; disabled while a run is under way. */
  children?: ReactNode;
}

type Phase = 'idle' | 'reading' | 'uploading' | 'importing';

interface Chosen {
  readonly file: File;
  /** Parsed when the template's columns are known. */
  readonly table?: CsvTable;
  /** Set when the header is not the template's. */
  readonly mapping?: ColumnMapping;
}

interface Finished<R> {
  readonly mode: ImportMode;
  readonly outcome: ImportOutcome<R>;
}

/**
 * Sends a CSV file straight to the bucket with the policy the API signs, then asks the API to
 * check it (nothing saved) or apply it. The file never passes through the web server or the API's
 * request body; the API reads it back from the bucket. The screen that uses it says what the
 * file holds and what the counts mean.
 */
export function CsvImportForm<R>({
  request,
  run,
  countsOf,
  invalidCode,
  warningsOf,
  resultOf,
  columns,
  children,
}: CsvImportFormProps<R>) {
  const t = useTranslations('csvImport');
  const problemMessage = useProblemMessage();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<ImportMode>('validate');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | undefined>(undefined);
  const [chosen, setChosen] = useState<Chosen | undefined>(undefined);
  const [finished, setFinished] = useState<Finished<R> | undefined>(undefined);
  const busy = phase !== 'idle';

  /** Reads the header as soon as a file is picked, so the mapping shows before the run. */
  const choose = async (file: File | undefined) => {
    setError(undefined);
    setFinished(undefined);
    if (file === undefined || columns === undefined) {
      setChosen(file === undefined ? undefined : { file });
      return;
    }
    setPhase('reading');
    try {
      const table = parseCsvTable(await file.text());
      setChosen(
        headerMatches(columns, table.columns)
          ? { file, table }
          : { file, table, mapping: matchColumns(columns, table.columns) },
      );
    } catch {
      setChosen({ file });
      setError(t('form.unreadable'));
    } finally {
      setPhase('idle');
    }
  };

  const remap = (column: string, source: string | undefined) => {
    setChosen((current) =>
      current?.mapping === undefined
        ? current
        : { ...current, mapping: { ...current.mapping, [column]: source } },
    );
  };

  /** The file to send: the one picked, or the same rows under the template's header. */
  const toSend = (): { blob: Blob; name: string } | undefined => {
    if (chosen === undefined) return undefined;
    if (chosen.mapping === undefined || chosen.table === undefined || columns === undefined) {
      return { blob: chosen.file, name: chosen.file.name };
    }
    const text = formatCsv(remapTable(chosen.table.rows, columns, chosen.mapping));
    return { blob: new Blob([text], { type: 'text/csv' }), name: chosen.file.name };
  };

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = toSend();
    if (file === undefined) {
      setError(t('form.noFile'));
      return;
    }
    if (file.blob.size > MAX_IMPORT_BYTES) {
      setError(t('form.tooLarge', { size: String(MAX_IMPORT_BYTES / 1_048_576) }));
      return;
    }
    setError(undefined);
    setFinished(undefined);
    setPhase('uploading');
    try {
      const contentType = csvContentType(file.blob.type);
      const requested = await request(contentType, file.blob.size);
      if (!requested.ok) {
        setError(problemMessage(requested.problem));
        return;
      }
      const { policy } = requested;
      const body = new FormData();
      for (const [name, value] of Object.entries(policy.fields)) body.append(name, value);
      body.append('file', file.blob, file.name);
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
      const outcome = await run(policy.key, mode);
      setFinished({ mode, outcome });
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
        {children !== undefined && (
          <fieldset disabled={busy} className="contents">
            {children}
          </fieldset>
        )}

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
            onChange={(event) => {
              void choose(event.target.files?.[0]);
            }}
            className="block w-full rounded-md border border-input bg-background text-body file:me-3 file:h-11 file:border-0 file:bg-secondary file:px-4 file:text-button file:text-secondary-foreground disabled:opacity-50"
          />
          <p className="text-caption text-muted-foreground">
            {t('form.fileHint', { size: String(MAX_IMPORT_BYTES / 1_048_576) })}
          </p>
        </div>

        {chosen?.mapping !== undefined && chosen.table !== undefined && columns !== undefined && (
          <ColumnMapper
            expected={columns}
            found={chosen.table.columns}
            mapping={chosen.mapping}
            onChange={remap}
            disabled={busy}
          />
        )}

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
          {phase === 'reading'
            ? t('form.reading')
            : phase === 'uploading'
              ? t('form.uploading')
              : phase === 'importing'
                ? t('form.importing')
                : t(`form.submit.${mode}`)}
        </Button>
      </form>

      {finished !== undefined && (
        <ImportOutcomeView
          finished={finished}
          countsOf={countsOf}
          invalidCode={invalidCode}
          warningsOf={warningsOf}
          resultOf={resultOf}
        />
      )}
    </div>
  );
}

interface ImportOutcomeViewProps<R> {
  finished: Finished<R>;
  countsOf: (result: R) => readonly ImportCount[];
  invalidCode: string;
  warningsOf: ((result: R) => readonly ProblemError[]) | undefined;
  resultOf: ((result: R) => ReactNode) | undefined;
}

function ImportOutcomeView<R>({
  finished,
  countsOf,
  invalidCode,
  warningsOf,
  resultOf,
}: ImportOutcomeViewProps<R>) {
  const t = useTranslations('csvImport');
  const tErrors = useTranslations('errors');
  const problemMessage = useProblemMessage();
  const { outcome, mode } = finished;

  if (outcome.ok) {
    const warnings = warningsOf?.(outcome.result) ?? [];
    return (
      <div className="space-y-3">
        <Alert variant="success" role="status" icon={<CircleCheck />}>
          <AlertTitle>{t(`result.${mode}`)}</AlertTitle>
          <AlertDescription>
            <Counts counts={countsOf(outcome.result)} />
            {resultOf?.(outcome.result)}
          </AlertDescription>
        </Alert>
        {warnings.length > 0 && <ImportWarningsTable warnings={importRows(warnings)} />}
      </div>
    );
  }

  const { problem } = outcome;
  if (problem.code === invalidCode) return <ImportErrorsTable problem={problem} />;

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

function ImportErrorsTable({ problem }: { problem: Problem }) {
  const t = useTranslations('csvImport.errors');
  const format = useFormatter();
  const errors = importErrors(problem);
  return (
    <div className="space-y-3">
      <Alert variant="destructive" icon={<CircleAlert />}>
        <AlertTitle>{t('title')}</AlertTitle>
        <AlertDescription>
          {t('intro', { count: errors.length, n: format.number(errors.length, 'integer') })}
        </AlertDescription>
      </Alert>
      <RowsTable rows={errors} />
    </div>
  );
}

function ImportWarningsTable({ warnings }: { warnings: readonly ImportError[] }) {
  const t = useTranslations('csvImport.warnings');
  const format = useFormatter();
  return (
    <div className="space-y-3">
      <Alert variant="warning" icon={<TriangleAlert />}>
        <AlertTitle>{t('title')}</AlertTitle>
        <AlertDescription>
          {t('intro', { count: warnings.length, n: format.number(warnings.length, 'integer') })}
        </AlertDescription>
      </Alert>
      <RowsTable rows={warnings} />
    </div>
  );
}

/** Errors or warnings by row and column, as the file's spreadsheet numbers them. */
function RowsTable({ rows }: { rows: readonly ImportError[] }) {
  const t = useTranslations('csvImport.errors');
  const format = useFormatter();
  return (
    <>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-body-sm">
          <thead className="bg-muted text-start">
            <tr>
              <th scope="col" className="px-3 py-2 text-start text-label">
                {t('row')}
              </th>
              <th scope="col" className="px-3 py-2 text-start text-label">
                {t('column')}
              </th>
              <th scope="col" className="px-3 py-2 text-start text-label">
                {t('message')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((error, index) => (
              <tr key={`${String(index)}-${error.code}`}>
                <td className="px-3 py-2 text-code">
                  {error.row === undefined ? t('wholeFile') : format.number(error.row, 'integer')}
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
    </>
  );
}

function Counts({ counts }: { counts: readonly ImportCount[] }) {
  const format = useFormatter();
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
      {counts.map((count) => (
        <div key={count.label} className="flex justify-between gap-2 sm:block">
          <dt className="text-caption text-muted-foreground">{count.label}</dt>
          <dd className="text-code">{format.number(count.value, 'integer')}</dd>
        </div>
      ))}
    </dl>
  );
}
