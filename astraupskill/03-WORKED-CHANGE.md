# Worked addition: a runnable lease boundary

## Before and after

The repo already had `tests/unit/lockCoordinatorService.test.ts`, a Vitest unit test that checks that releasing an already-released lease is refused. It did not run the coordinator with a full ownership, holder, and audit trace.

The addition is `tests/runtime-lock-coordinator-lab.test.mjs`. It imports the **real** `releaseLock`, `renewLock`, and `expireStaleLocks` and records the side effects they trigger. The production service is unchanged. This is a teaching improvement, not a production patch: the reviewed source already re-checks current status inside the transaction.

## The fixture (test lines 10-30)

- `lease`: `{ id: 'lease-1', scopeId: 'scope-1', ownerUserId: 'owner-1', mode: 'PESSIMISTIC', status: leaseStatus, expiresAt }`
- `scope`: `{ id: 'scope-1', activeLeaseId: 'lease-1' }`, so the scope names this lease as its holder
- `tx.lockLease.findUnique` returns the lease with `status: currentStatus` (line 14). Setting `currentStatus` differently from `leaseStatus` simulates another worker changing the lease between the outside read and the locked re-read.
- `db.$transaction` simply runs the callback with `tx` (line 15).
- Repository doubles push `'release'`, `'expire'`, `'clear'`, and `` `audit:${eventType}` `` into `calls`.

`serviceFor` (32-39) stubs `@/lib/db/prisma`, both repositories, and `@/types/lock`. It does not stub `@/lib/auth/permissions` or `@/lib/http/apiError`, so the real permission rule and the real `ApiError` run.

## Case walkthroughs

1. **Owner release** (41-46). `owner` is a VIEWER who owns the lease, so `assertCanManageLease` passes. The outside status is ACTIVE, the scope is "locked", and the current status is ACTIVE. Then `markLeaseReleased` runs, the scope's `activeLeaseId === 'lease-1'` causes `clearActiveHolder`, and the audit is written. Asserted calls: `['release', 'clear', 'audit:RELEASED']`. The result has `status: 'RELEASED'`.
2. **Another viewer** (48-52). `other-1` is a VIEWER who does not own the lease, so the real rule throws 403 at `permissions.ts:43-45`. Calls: `[]`.
3. **Expired renewal** (54-58). `expiresAt` is one second in the past. The pre-transaction check at `lockCoordinatorService.ts:318-320` throws `LOCK_EXPIRED`. Calls: `[]`. Because of the empty calls array, you can also deduce that the transaction never ran a write.
4. **Release race** (60-64). The outside status is ACTIVE, the locked status is RELEASED, and 383-385 throws `LOCK_NOT_ACTIVE`. Calls: `[]`.
5. **Stale sweep** (66-72). The candidate list returns the lease, but the locked read says RELEASED, so the transaction returns `null` (426-428). Result: `expiredCount: 0`, no calls.

## What the lab deliberately does not model

The `lockScopeRow` double returns immediately and is not recorded. The lab therefore cannot prove that the lock is taken **before** the re-read. You can see the order only in the source (lines 378-381). Chapter 07's exercise adds that recording.

## Exercise: cover optimistic acquisition

**Goal:** Add a sixth case for `acquireLock` in `OPTIMISTIC` mode with a version mismatch.
**Check:**

1. Extend the scope double so `lockScopeRow` returns `{ id: 'scope-1', version: 3, activeLeaseId: null, activeLeaseExpiresAt: null }`.
2. Call `acquireLock(owner, { mode: 'OPTIMISTIC', expectedVersion: 2, ... })`.
3. Expect a resolved result with `ok: false` and `conflictReason: 'VERSION_CONFLICT'` (lines 212-220). Note that it resolves rather than throws.
4. Expect audits `ACQUIRE_REQUESTED`, `ACQUIRE_REJECTED`, and `FALLBACK_TRIGGERED`.
5. You will need to record `createLease` and `createAuditEvent` calls. The current stubs return fixed values for `createLease` (line 35).
