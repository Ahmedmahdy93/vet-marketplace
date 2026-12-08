/** The request id or error digest a person can quote to support. */
export function SupportCode({ label, code }: { label: string; code: string }) {
  return (
    <p className="text-caption text-muted-foreground">
      {label}:{' '}
      <code dir="ltr" className="text-code select-all">
        {code}
      </code>
    </p>
  );
}
