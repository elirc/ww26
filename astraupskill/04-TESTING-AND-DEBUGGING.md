# Testing and debugging

## Use the first unexpected side effect as your breakpoint

- **A viewer denial contains `release`:** authorization ran too late. Check that `assertCanManageLease` still precedes `$transaction` (`lockCoordinatorService.ts:371` vs `:377`).
- **A release contains `release` but not `clear` for a pessimistic lease:** check the scope's `activeLeaseId` and the lease `mode` (line 389).
- **An expired lease reaches the transaction during renewal:** the preflight at 318-320 is missing, or the clock moved across the fixture boundary. The fixture computes `expiresAt` relative to `Date.now()` at fixture time (line 10).
- **The stale sweep writes after the locked status is RELEASED:** the guard at 426-428 is broken.

## Harness notes

- `tests/helpers/load-typescript.mjs` strips types and evaluates the service in a `node:vm` context. Objects and errors created inside that context come from a different realm than the test's objects. So the lab compares fields (`e.status === 403`, `e.code === 'LOCK_EXPIRED'`, `result.status === 'RELEASED'`). It never uses `instanceof ApiError`, which could mislead across realms.
- `@/types/lock` is stubbed with placeholder objects (test line 37), because `lockCoordinatorService.ts:31` imports `LockAcquireOutcome` and `Session` with a plain `import { ... }`. After type stripping, the loader still has to link those names.
- `lockLeaseRepository.ts` would import `@prisma/client` at runtime (line 12, a value import of `Prisma` and `PrismaClient`). The lab avoids that by stubbing the whole repository.

## Running

```text
node --experimental-vm-modules --test tests/runtime-lock-coordinator-lab.test.mjs
```

The root comes from `import.meta.url`, so you can run the command from any directory.

## What the lab cannot show

- Route validation (`src/lib/validation/lockSchemas.ts`: `ttlSeconds` 5-600, `expectedVersion` required for optimistic acquisition).
- Real `FOR UPDATE` blocking, and rollback when the audit insert fails.
- Concurrent sweepers or concurrent acquirers.
- `acquireLock` in either mode.

A provider-backed follow-up would run two workers. The first holds the scope row in an open transaction. The second calls `releaseLock` and must block, then observe the first worker's committed state. A second test would make `createAuditEvent` throw and assert that the lease is still ACTIVE and the scope still names it.

## Other tests in the repo

- `tests/unit/lockCoordinatorService.test.ts`
- `tests/unit/dashboardService.test.ts`
- `tests/unit/lockSchemas.test.ts`
- `tests/integration/expireStaleRoute.test.ts`

They all run under Vitest, which `vitest.config.ts` configures. None of them is part of the recorded evidence.

## Exercise

**Goal:** Prove that release locks the scope before it re-reads the lease.
**Check:** Make the `lockScopeRow` double push `'lock'`, and make `tx.lockLease.findUnique` push `'reread'`. The owner-release case's calls must then start `['lock', 'reread', 'release', ...]`. Update the expected array in line 45 and confirm that the case still passes.
