# Codebase map

## Routes

| Route | Guard | Service |
|---|---|---|
| `POST /api/locks/acquire` | `requireSession` + `locks:manage` (`src/app/api/locks/acquire/route.ts:23`) | `acquireLock` |
| `POST /api/locks/[lockId]/renew` | `locks:manage` | `renewLock` |
| `POST /api/locks/[lockId]/release` | `locks:manage` (`.../release/route.ts:26`) | `releaseLock` |
| `POST /api/locks/expire-stale` | `locks:expire`, ADMIN only (`expire-stale/route.ts:21-22`) | `expireStaleLocks` |

`requireSession` (`src/lib/auth/session.ts:37-45`) resolves the user from the `x-demo-user-id` header, then from the `demo-user-id` cookie, then from `DEMO_SESSION_USER_ID` or the literal **`user-admin`** (lines 19-26). A request with no identity is therefore an ADMIN, unless the environment variable says otherwise.

Permissions (`src/lib/auth/permissions.ts:22-28`):

- `locks:manage` goes to ADMIN, OPERATOR, and VIEWER.
- `locks:expire` goes to ADMIN only.
- `assertCanManageLease` (40-46) adds a lease-level rule: a **VIEWER** may only manage leases they own. ADMIN and OPERATOR may manage anyone's.

## Release, line by line (`src/services/lockCoordinatorService.ts:364-408`)

| Line(s) | Step | Writes? |
|---|---|---|
| 365 | `findLeaseById(lockId)` (global `prisma`, includes `owner` and `scope`) | no |
| 367-369 | 404 `LOCK_NOT_FOUND` | no |
| 371 | `assertCanManageLease(session, lease.ownerUserId)` → 403 | no |
| 373-375 | `lease.status !== "ACTIVE"` → 409 `LOCK_NOT_ACTIVE` | no |
| 377 | `db.$transaction` | — |
| 378 | `lockScopeRow(tx, scopeId)`, a `FOR UPDATE` row lock | lock only |
| 379-385 | re-read `currentLease`, refuse if not ACTIVE | no |
| 387 | `markLeaseReleased` sets `RELEASED` and `releasedAt` | yes |
| 389-391 | if `PESSIMISTIC` and the scope still names this lease, `clearActiveHolder` | yes |
| 393-404 | `createAuditEvent(RELEASED)` with the reason | yes |

`renewLock` (304-362) has the same shape. It also checks expiry before **and** inside the transaction (318-320, 332-334). Then it renews the lease and, if the scope still names it, re-assigns the holder expiry (339-347).

`expireStaleLocks` (410-460) lists `ACTIVE` leases with `expiresAt <= now` (`lockLeaseRepository.ts:163-175`). Then, **one transaction per lease**, it locks the scope, re-reads the lease, and skips it unless the lease is still ACTIVE and expired (426-428). Otherwise it marks the lease EXPIRED, clears the holder if the scope still names it, and audits.

## Repositories

- `src/repositories/lockLeaseRepository.ts` writes leases with an update by `id` (56-84) and audit events (96-117).
- `src/repositories/lockScopeRepository.ts` owns the raw `FOR UPDATE` query (59-78), holder assignment and clearing (80-113), and the version increment (115-125).

## Exercise

**Goal:** For an OPERATOR releasing a VIEWER's ACTIVE pessimistic lease, list every call.
**Check:** `findLeaseById`, then `assertCanManageLease` (passes, because the actor is not a VIEWER), then the status check, then `$transaction`, `lockScopeRow`, `tx.lockLease.findUnique`, `markLeaseReleased`, `clearActiveHolder`, and `createAuditEvent`. The audit's `actorUserId` is the operator, not the owner (line 396).
