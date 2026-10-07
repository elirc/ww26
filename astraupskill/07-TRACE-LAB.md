# Trace lab

Use this table to predict what the coordinator does before you run the lab.

## Service traces (lab cases)

| Scenario | Initial observation | Transaction observation | Writes | Outcome | Test line |
|---|---|---|---|---|---|
| Owner release | owner, ACTIVE | current ACTIVE; scope holder is this lease | release, clear, audit | RELEASED | 41-46 |
| Other viewer | owner differs | transaction never starts | none | 403 | 48-52 |
| Expired renewal | ACTIVE, expiry in the past | transaction never starts | none | `LOCK_EXPIRED` | 54-58 |
| Release race | ACTIVE | current RELEASED | none | `LOCK_NOT_ACTIVE` | 60-64 |
| Stale sweep | expired candidate | current RELEASED | none | skipped (`expiredCount 0`) | 66-72 |

## Traces not in the lab

| Scenario | Path | Outcome |
|---|---|---|
| Release of an optimistic lease | 377-404; `mode !== "PESSIMISTIC"`, so `clearActiveHolder` is skipped | RELEASED; no holder change |
| Release when the scope names a *different* lease | 389 condition is false | lease RELEASED; holder untouched |
| Renewal of a pessimistic holder | 336-358 | lease renewed; `assignActiveHolder` refreshes `activeLeaseExpiresAt` |
| Pessimistic acquire with an unexpired holder | 104-157 | `ok: false`, `ACTIVE_LEASE_PRESENT`, FAILED lease row, audits `ACQUIRE_REQUESTED`, `ACQUIRE_REJECTED`, `FALLBACK_TRIGGERED` |
| Pessimistic acquire with an expired holder | 159-165 then 260-300 | holder cleared, new lease ACTIVE, old lease row still ACTIVE |
| Optimistic acquire, version matches | 223-257 | version incremented, lease ACTIVE, no holder assigned |

The first table shows why neither a candidate list nor an initially fetched object can authorize a write: the transaction observation is what decides. Holder cleanup for pessimistic release depends on the scope still naming the lease. Optimistic leases have no holder to clean up.

## HTTP view (read from source)

| Request | Status | Why |
|---|---|---|
| no header, no cookie, `POST /api/locks/expire-stale` | 200 | the session falls back to `user-admin` (`session.ts:19`), and ADMIN holds `locks:expire` |
| `x-demo-user-id` of a VIEWER, `POST /api/locks/expire-stale` | 403 | `locks:expire` belongs to ADMIN only |
| unknown `x-demo-user-id` | 401 `UNAUTHENTICATED` | `session.ts:40-42` |

## Exercise

**Goal:** Record the lock and re-read steps, then rebuild the first table with them.
**Check:** After adding `'lock'` and `'reread'` recordings (see chapter 04), the owner-release calls become `['lock','reread','release','clear','audit:RELEASED']`. The release-race calls become `['lock','reread']`. This is the first time the lab, rather than the source alone, shows that the lock precedes the decisive read. A provider trace would add SQL statements and wait behavior. This table stops at service-boundary calls and does not imply anything about database isolation.
