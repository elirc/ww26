# Verification and limits

## 1. Recorded by the original Astra run (not re-run for this revision)

[evidence/results.json](evidence/results.json) records:

- command `node --experimental-vm-modules --test tests/runtime-lock-coordinator-lab.test.mjs`
- `executedTests: 5`, all passing, elapsed 5.22 s, started 2026-09-22T03:26:47Z
- `cwd` was a staging directory on the author's machine (`...\stage\971a7c784720`), not this clone

The TAP log it names, `crud-b06-astra-runtime.log`, is **not committed**. Only `results.json` is tracked, so the earlier links to the "captured TAP log" do not resolve here.

## 2. Confirmed by reading this clone

- `tests/runtime-lock-coordinator-lab.test.mjs` contains five `test(...)` calls, at lines 41, 48, 54, 60, and 66.
- The test stubs `@/lib/db/prisma`, both repositories, and `@/types/lock`. The real `@/lib/auth/permissions` and `@/lib/http/apiError` execute.
- `lockCoordinatorService.ts` re-reads the lease after `lockScopeRow` in renew (323-334), release (378-385), and expire (416-428).
- `lockScopeRow` issues `SELECT ... FOR UPDATE` (`src/repositories/lockScopeRepository.ts:61-75`).
- No production source change came with the lab.

## 3. Never executed, as far as the repo records

- Next.js routes and their Zod validation (`src/lib/validation/lockSchemas.ts`)
- Prisma SQL, the real `FOR UPDATE`, and rollback after an audit failure
- concurrent workers, whether sweepers or acquirers
- `acquireLock` in either mode
- the Vitest suites under `tests/unit` and `tests/integration`

## Before shipping changes to the lock protocol

1. Run the typecheck and the Vitest suites.
2. Add a provider-backed test: two workers on one scope, plus rollback on an audit failure.
3. Add `acquireLock` lab cases (optimistic mismatch and pessimistic conflict).
4. Re-run this lab and commit its log next to `results.json`.
