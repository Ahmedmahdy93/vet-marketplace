'use client'; // Replaces the root layout when it fails, so it brings its own html, body and styles.

import { errorDigest } from '@/lib/errors';
import '@/styles/globals.css';

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = errorDigest(error);
  return (
    <html lang="ar" dir="rtl">
      <body className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
        <main className="w-full max-w-md space-y-6 rounded-xl border bg-card p-6 shadow-lg">
          <div className="space-y-2">
            <h1 className="text-h2">حدث خطأ غير متوقع</h1>
            <p className="text-body-sm text-muted-foreground">
              جرّب مرة أخرى. إذا تكررت المشكلة، أرسل إلينا رمز الدعم.
            </p>
          </div>
          <div lang="en" dir="ltr" className="space-y-2">
            <h2 className="text-h3">Something went wrong</h2>
            <p className="text-body-sm text-muted-foreground">
              Try again. If the problem continues, send us the support code.
            </p>
          </div>
          {digest !== undefined && (
            <p dir="ltr" className="text-caption text-muted-foreground">
              <code className="text-code select-all">{digest}</code>
            </p>
          )}
          <button
            type="button"
            onClick={retry}
            className="h-11 w-full rounded-md bg-primary px-5 text-button text-primary-foreground"
          >
            حاول مرة أخرى · Try again
          </button>
        </main>
      </body>
    </html>
  );
}
