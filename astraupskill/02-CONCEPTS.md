# Concepts: leases, ownership, and stale state

## 1. A lease is time-bounded ownership

A lease row (`lockLease`) carries `ownerUserId`, `mode`, `status`, and `expiresAt`, plus an opaque `token` (`src/repositories/lockLeaseRepository.ts:37-54`). For pessimistic leases, the **scope** row also names its current holder (`activeLeaseId`, `activeOwnerUserId`, `activeLeaseExpiresAt`). CRUD correctness means the lease, the scope holder, and the audit trail all agree, inside one transaction.

## 2. Two checks, two purposes

- **Authorization:** `assertCanManageLease` (`src/lib/auth/permissions.ts:40-46`) decides whether this session may touch this owner's lease. It runs on the pre-transaction read, and that is safe, because `ownerUserId` never changes after creation.
- **State:** the status and expiry re-check after `lockScopeRow` (`lockCoordinatorService.ts:328-334, 383-385, 426-428`) decides whether the transition is still legal **now**. It must run on the locked re-read, because another worker may have released, renewed, or expired the lease in between.

A hidden button covers neither check, and a previously fetched object cannot stand in for either one.

## 3. Lock the parent, re-read the child

The coordinator locks the **scope** row (`FOR UPDATE`, `lockScopeRepository.ts:61-75`), then reads the **lease** row with an ordinary `findUnique`. The design works only if every writer of a scope's leases takes the same scope lock first. `acquireLock`, `renewLock`, `releaseLock`, and `expireStaleLocks` all do. Any future writer that skips `lockScopeRow`, such as a bulk "release all my locks" endpoint, would break the serialization.

## 4. Advisory candidate lists

`expireStaleLocks` reads its candidates without a lock (line 411). The candidate list is only a hint. For each candidate, the locked re-read decides (426-428). So two sweepers running at once each expire a given lease at most once: the second sees EXPIRED and skips it. The SENIOR NOTE at line 432 calls this out.

## 5. Pessimistic versus optimistic

- **Pessimistic** acquire fails with `ACTIVE_LEASE_PRESENT` while the scope names an unexpired holder (104-157). On success it assigns the holder (272-277).
- **Optimistic** acquire requires `expectedVersion` to equal the scope's `version`. It increments the version and creates an ACTIVE lease, but it **never assigns the scope holder** (167-258). Two consequences follow:
  - an optimistic lease does not block a later pessimistic acquire on the same scope, because the holder check only looks at `activeLeaseId`
  - release and expiry skip `clearActiveHolder` for optimistic leases (389, 433), because there is nothing to clear

## 6. What the transaction does not cover

The audit `ACQUIRE_REQUESTED` (90-96) is written **before** the row lock is taken. That is harmless, because it shares the transaction. Every rejected acquisition also inserts a `FAILED` lease row and two audit events (110-146, 177-210). That is good for forensics, but the table grows without bound under contention.

## Self-check

**Goal:** Explain why `releaseLock` can trust `lease.ownerUserId` from the outside read, but not `lease.status`.
**Check:** Your answer says ownership is immutable after `createLease`. No code path updates `ownerUserId` (`lockLeaseRepository.ts:56-84` only touches `expiresAt`, `renewedAt`, `status`, and `releasedAt`). Status is mutable by other transactions, so it must be re-read under the scope lock (379-385).
