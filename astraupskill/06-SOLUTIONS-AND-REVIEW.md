# Separate solutions and review rubric

## Solutions

1. **Level 1:** `release`, `clear`, `audit:RELEASED`.
2. **Level 2:** `ApiError` 403, and no calls after the lookup, because the ownership check comes before any mutation.
3. **Level 3:** `LOCK_EXPIRED` before the transaction. A lease that expires mid-flight is caught by the in-transaction check.
4. **Level 4:** `LOCK_NOT_ACTIVE`. The initial object stops being authoritative once the transaction re-reads current state.
5. **Level 5:** B's pessimistic lease is granted alongside A's optimistic one. If the two modes are meant to exclude each other, make optimistic acquisition also refuse when an unexpired pessimistic holder exists. It already does that, through the shared check at 104-109. Separately, make pessimistic acquisition consider active optimistic leases. That needs a lease query, because the scope row records no optimistic holder.
6. **Level 6:** The upsert rewrites `displayName` and `metadata` on every acquire attempt. Use `update: {}` for existing scopes, or restrict metadata changes to ADMIN or OPERATOR.
7. **Level 7:** Expect a unique-violation error for the loser. Fix it by catching the error and re-running the acquisition, or by creating scopes in a separate idempotent step.
8. **Level 8:** It requires a real row lock, one successful transition, a second current-status miss, one expiration audit, and rollback evidence for an audit failure.

## Review rubric for the lab

1. It executes the real coordinator.
2. It models both the initial and the current lease state.
3. It asserts the order of side effects.
4. It keeps authorization, lifecycle state, and persistence limits separate.

The staged lab meets those criteria for its five cases. Reject a test that only calls `markLeaseReleased`, or that re-implements the service logic in the fixture.

## Senior review: findings across the repo

These come from reading this clone. None was reproduced against PostgreSQL.

| # | Severity | Location | Finding |
|---|---|---|---|
| 1 | High (demo) | `src/lib/auth/session.ts:19-26` | With no header and no cookie, the session falls back to `user-admin` (an ADMIN) unless `DEMO_SESSION_USER_ID` is set, so anonymous requests can expire stale locks and manage every lease. |
| 2 | Medium | `src/services/lockCoordinatorService.ts:83-88`, `src/repositories/lockScopeRepository.ts:46-49` | Every acquire attempt, including rejected ones, overwrites the scope's `displayName` and `metadata` with caller-supplied values. |
| 3 | Medium | `lockCoordinatorService.ts:167-258` | Optimistic leases never register as the scope holder, so they do not block pessimistic acquisition. Mode interaction is undefined. |
| 4 | Medium | `lockCoordinatorService.ts:159-165` | When a pessimistic acquire finds an expired holder, it clears the scope holder but leaves the old lease row `ACTIVE` until a sweeper runs. `listVisibleLocks` (`lockLeaseRepository.ts:119-137`) keeps showing that expired lease as active. |
| 5 | Low | `lockCoordinatorService.ts:83` | `ensureScope` is an upsert issued before any lock exists. Concurrent first acquisitions of a new scope can collide on the unique key. |
| 6 | Low | `lockCoordinatorService.ts:110-146, 177-210` | Every rejection inserts a `FAILED` lease and two audit rows, so contention grows the tables without bound. |
| 7 | Low | `lockCoordinatorService.ts:414-454` | The sweep runs one transaction per lease, and the first thrown error aborts the remaining leases. That partial progress is not reported. |
| 8 | Info | `src/lib/auth/permissions.ts:25` | VIEWER holds `locks:manage`, so viewers can acquire locks on any scope key, not only ones they own. Confirm that is intended. |

## Test blind spots

- `acquireLock` is not exercised at all (findings 2-6).
- The lab does not record `lockScopeRow`, so lock-before-reread ordering is not asserted (see the exercise in chapter 04).
- Nothing tests the session fallback (finding 1).
