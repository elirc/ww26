# Graduated practice

Change one fact at a time, so each trace identifies exactly one violated invariant. Every level has a **Goal** and a **Check**.

**Level 1: owner release**
*Goal:* Trace a VIEWER releasing their own ACTIVE pessimistic lease. List the initial lookup, the permission decision, the transaction calls, the lease status, the holder fields, and the audit event.
*Check:* Calls `['release','clear','audit:RELEASED']` (test line 45). The scope holder fields are nulled by `clearActiveHolder` (`src/repositories/lockScopeRepository.ts:80-91`).

**Level 2: another viewer**
*Goal:* Switch the session to a different VIEWER. Predict the status and every write that must be absent.
*Check:* 403 `FORBIDDEN` "Viewers can only manage their own locks." (`src/lib/auth/permissions.ts:43-45`), and no calls. Explain why a client-side ownership check is not enough: the API is callable directly.

**Level 3: expired renewal**
*Goal:* Give the renewal a past `expiresAt`. Predict the error, and why no scope lock is taken.
*Check:* `LOCK_EXPIRED` from the preflight at `lockCoordinatorService.ts:318-320`, before `$transaction`. Then distinguish this from a lease that expires **after** the transaction begins. That case is caught at 332-334, using the same `now` captured at 317.

**Level 4: release race**
*Goal:* The outside read says ACTIVE, and the transaction's read says RELEASED.
*Check:* `LOCK_NOT_ACTIVE` at 383-385, and no `release` or `clear` calls (test lines 60-64). The outside object is not authoritative.

**Level 5: optimistic plus pessimistic**
*Goal:* User A holds an ACTIVE optimistic lease on scope S. User B requests a pessimistic lease on S. Predict the outcome.
*Check:* B succeeds. Optimistic acquisition never calls `assignActiveHolder` (167-258), so `lockedScope.activeLeaseId` is null, and the conflict check at 104-109 passes. Decide whether that is the intended semantics, and write the guard you would add if it is not.

**Level 6: scope metadata overwrite**
*Goal:* Predict what happens to a scope's `displayName` when a VIEWER's acquisition is **rejected**.
*Check:* `ensureScope` upserts first, and its `update` branch overwrites `displayName` and `metadata` (`lockScopeRepository.ts:38-57`, called at `lockCoordinatorService.ts:83-88`). That write happens before the conflict check and commits together with the rejection audit. Any `locks:manage` holder can therefore rename any scope.

**Level 7: first acquire on a new scope, concurrently**
*Goal:* Two workers acquire a scope that does not exist yet. Predict the result with the current code.
*Check:* Both run `ensureScope` (an upsert) before any row exists to lock. Prisma's upsert is not a single atomic statement, so the loser can fail on the `@@unique([scopeType, scopeKey])` constraint used as `scopeType_scopeKey` (line 41). That surfaces as an unexpected error, not as a `CONFLICT` fallback. A provider test is needed to confirm the exact behavior.

**Level 8: design**
*Goal:* Design a provider test for two stale sweepers.
*Check:* It models the scope row lock, the re-read, exactly one EXPIRED transition, and one skipped candidate. It asserts a single `EXPIRED` audit row, and that if the audit insert fails, the lease remains ACTIVE.
