# @vet/web

The web app: Next.js (App Router) in Arabic and English on the design system.

- `src/app/[locale]/` holds the pages; `/ar/...` is the default, `/en/...` the second language, `/` redirects. `src/proxy.ts` adds the prefix and gives new visitors the pseudonymous id that consent records use.
- UI text lives in `src/messages/ar.json` and `en.json` (next-intl, ICU). A test keeps both files' keys and placeholders in step. Numbers and dates go through the named formats in `src/i18n/formats.ts`, which pin Western digits.
- `src/styles/globals.css` imports Tailwind and the generated theme from `@vet/design-tokens`; components in `src/components/ui/` follow shadcn/ui on Base UI (`components.json` lets `pnpm dlx shadcn add <name>` bring more).
- `src/lib/api/` is the typed API client: `schema.d.ts` is generated from `apps/api/openapi.json` (`pnpm --filter @vet/web api:types`; a test fails when it is stale), `client.ts` sends `lang` on every call, times out after 15 s and retries safe calls, `problem.ts` turns any error body into a `Problem` with the request id as support code.
- Server Components, Route Handlers and Server Actions call the API through `serverApi()` (`src/lib/api/server.ts`), which carries the signed-in user's access token and the visitor id from the cookies; the browser never calls the API directly.
- Sessions (`src/lib/auth/`): the API's access and refresh tokens live in the httpOnly cookies `vet_at` and `vet_rt`. `src/proxy.ts` renews the pair before a render when the access token is within a minute of expiring (one refresh per token, however many requests arrive at once) and clears both when the API says the session ended. Only Server Actions set or clear them (`storeSession`, `forgetSession`). Pages that need an account call `requireClaims(locale, path)`, which sends visitors to `/sign-in?next=path`.
- Forms are client components on React's `useActionState`; their Server Actions take the locale as the first argument (bound by the page), answer a `FormStatus` (`src/lib/forms.ts`) with the API's problem and its field errors by JSON pointer, and redirect on success. Field components live in `src/components/forms/`.
- Google and Apple buttons (`src/components/auth/social-buttons.tsx`) appear when the API's `social_login` switch is on and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` / `NEXT_PUBLIC_APPLE_CLIENT_ID` are set; the nonce comes from the `vet_nonce` cookie that `proxy.ts` sets on the sign-in pages.
- `error.tsx`, `global-error.tsx` and `not-found.tsx` show the digest or request id as a support code.

Run `pnpm --filter @vet/web dev` for http://localhost:3001 (the API on 3000). Environment variables: see `.env.example`.
