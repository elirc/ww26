# Domain Model

```mermaid
erDiagram
  User ||--o{ LockLease : owns
  User ||--o{ LockAuditEvent : acts_in
  User ||--o{ SimulationRun : requests
  LockScope ||--o{ LockLease : tracks
  LockScope ||--o{ LockAuditEvent : emits
  LockScope ||--o{ SimulationRun : simulates
  LockLease ||--o{ LockAuditEvent : logs
  LockScope ||--o| LockLease : active_pessimistic_holder
```

## Entities

### User
- Schema/model file: `prisma/schema.prisma` - `model User`
- Primary service owner: `src/lib/auth/session.ts` - `getSessionFromRequest()`
- Role in the system: carries the RBAC identity used by routes and services.

### LockScope
- Schema/model file: `prisma/schema.prisma` - `model LockScope`
- Primary service owner: `src/services/lockCoordinatorService.ts` - `acquireLock()`
- Role in the system: represents a scoped coordination target such as `RESOURCE:invoice:123` or `JOB:nightly-reconciliation`.
- Why it exists separately from leases: `LockScope.version` supports optimistic concurrency, while `activeLeaseId` and `activeLeaseExpiresAt` track the current pessimistic holder.

### LockLease
- Schema/model file: `prisma/schema.prisma` - `model LockLease`
- Primary service owner: `src/services/lockCoordinatorService.ts` - `acquireLock()`, `renewLock()`, `releaseLock()`
- Role in the system: stores each acquisition attempt and its lifecycle state (`ACTIVE`, `RELEASED`, `EXPIRED`, `FAILED`).

### LockAuditEvent
- Schema/model file: `prisma/schema.prisma` - `model LockAuditEvent`
- Primary service owner: `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()`
- Role in the system: keeps a readable event history for the dashboard and for debugging race conditions later.

### SimulationRun
- Schema/model file: `prisma/schema.prisma` - `model SimulationRun`
- Primary service owner: `src/services/simulationService.ts` - `runSimulation()`
- Role in the system: records the outcome of concurrency experiments so they can be compared over time in the dashboard.

## Relationship notes

- `LockScope.activeLeaseId` points at the current pessimistic holder only. The active scope row is updated in `src/repositories/lockScopeRepository.ts` - `assignActiveHolder()`.
- Optimistic coordination does not store its winner on the scope row as the active holder. Instead, `src/services/lockCoordinatorService.ts` - `acquireLock()` checks `LockScope.version`, increments it, and records the winning `LockLease`.
- Audit history is append-only through `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()`, even when a request fails to acquire a lock. That is why failed acquisitions still create `LockLease` rows with `status: "FAILED"`.

## Lease and holder states as implemented

| Transition | Where | Holder effect |
|---|---|---|
| none → ACTIVE (pessimistic) | `acquireLock` 260-300 | `assignActiveHolder` |
| none → ACTIVE (optimistic) | `acquireLock` 223-257 | **none**. The scope version is incremented instead |
| none → FAILED | rejected acquire, 110-120 and 177-187 | none |
| ACTIVE → ACTIVE (renew) | `renewLock` 336-347 | holder expiry refreshed if the scope names the lease |
| ACTIVE → RELEASED | `releaseLock` 387-391 | cleared if pessimistic and the scope still names the lease |
| ACTIVE → EXPIRED | `expireStaleLocks` 430-435 | cleared if the scope still names the lease |

One more path changes the holder without touching the lease: when a pessimistic acquire finds an **expired** holder, it clears the holder (`lockCoordinatorService.ts:159-165`). The old lease row stays `ACTIVE` until the sweeper marks it `EXPIRED`. The `LockScope ||--o| LockLease : active_pessimistic_holder` edge in the diagram above is therefore a pointer that can briefly disagree with the lease rows.
