# CLAUDE.md

Follow `CLAUDE_BUILD_SPEC.md`. It is the single source of truth for this product.

- Log choices and assumptions in `DECISIONS.md`; track phase progress in `PROGRESS.md` (mirrors spec section 22).
- Never hardcode a company name, logo, color, currency, timezone, trade or division in UI code: read them from the `workspaces` row.
- Every agent action that sends or changes money goes through the Supervisor guardrail (spec section 13).
- Before finishing a phase: `pnpm lint && pnpm typecheck && pnpm test`, `pnpm seed`, `pnpm check:rls`.
