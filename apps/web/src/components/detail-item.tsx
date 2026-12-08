import type { ReactNode } from 'react';

interface DetailItemProps {
  label: string;
  children: ReactNode;
  /** For ids, numbers and codes, which read left to right in both languages. */
  ltr?: boolean;
}

/** One row of a `<dl>`: a caption label over its value. */
export function DetailItem({ label, children, ltr = false }: DetailItemProps) {
  return (
    <div>
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd dir={ltr ? 'ltr' : undefined} className="text-body text-start">
        {children}
      </dd>
    </div>
  );
}
