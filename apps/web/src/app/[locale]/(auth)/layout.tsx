import type { ReactNode } from 'react';

/** One narrow column for the sign-in, sign-up and password pages. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-md px-4 py-8 md:py-16">{children}</div>;
}
