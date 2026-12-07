# Notes for Claude

- Monorepo: pnpm 12 workspaces + Turborepo. Node 26 (`.nvmrc`). TypeScript 6.0 strict (not 7: typescript-eslint supports `<6.1`).
- Run `pnpm check` before pushing; CI also runs `pnpm format:check`.
- Backend is a NestJS 12 modular monolith in `apps/api` (ES modules: relative imports end in `.js`).
- Module rules live in `apps/api/src/modules/README.md` and are enforced by `tools/eslint/module-boundaries.js` plus `no-restricted-imports` in `eslint.config.js`. Never weaken them to make code pass; restructure instead.
- Money: never JavaScript numbers or floats. Exact decimals via `packages/money` (big.js), decimal strings in JSON.
- Egypt only, Egyptian pounds only, Arabic first (RTL). No country or currency layer.
- Source of truth for design: the architecture doc and implementation plan linked in README.md.
