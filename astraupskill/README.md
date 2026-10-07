# WW26 lock-coordinator CRUD lab

ww26 is a distributed-lock coordinator demo. It runs on Next.js route handlers with Prisma on PostgreSQL. Services acquire **pessimistic** or **optimistic** leases on named scopes (`RESOURCE`, `USER`, `JOB`), then renew, release, or let them expire. Each step is recorded as audit events, and a dashboard shows scopes, leases, and a simulation runner.

This course follows the real coordinator in [`src/services/lockCoordinatorService.ts`](../src/services/lockCoordinatorService.ts):

- `acquireLock` (76-302)
- `renewLock` (304-362)
- `releaseLock` (364-408)
- `expireStaleLocks` (410-460)

The review found no production defect that justified a code change within the bounded scope. The delivered improvement is an executable service lab, [`tests/runtime-lock-coordinator-lab.test.mjs`](../tests/runtime-lock-coordinator-lab.test.mjs), which loads the production TypeScript and supplies explicit repository and Prisma doubles.

## The pattern this code teaches

For renew, release, and expire, the coordinator:

1. reads the lease **outside** a transaction and checks ownership, status, and (for renew) expiry, which costs no locks when the request is obviously invalid
2. opens `db.$transaction`
3. takes a row lock on the scope with `SELECT ... FOR UPDATE` (`src/repositories/lockScopeRepository.ts:59-78`)
4. **re-reads** the lease inside the transaction, and refuses if its status changed
5. mutates the lease, updates the scope's visible holder when it still points at this lease, and appends an audit event

Step 4 is the important one. The outside read is advisory, and the locked re-read is authoritative.

## The five lab cases

1. The owner releases a lease: release, clear holder, audit `RELEASED`.
2. Another viewer is denied with 403 and no writes.
3. An expired lease cannot be renewed (`LOCK_EXPIRED`, no writes).
4. A lease that was ACTIVE at the first read and RELEASED at the locked read is refused (`LOCK_NOT_ACTIVE`).
5. The stale sweep skips a candidate that changed before the locked read.

```text
node --experimental-vm-modules --test tests/runtime-lock-coordinator-lab.test.mjs
```

The test computes its root from `import.meta.url` (line 6), so it does not depend on the working directory. The repo's other tests use Vitest (`tests/unit/*.test.ts`, `tests/integration/expireStaleRoute.test.ts`).

## Not covered

`acquireLock` and the optimistic-version path are outside the lab. So are route validation, Prisma SQL, the real `FOR UPDATE`, concurrent workers, and rollback. VERIFICATION.md separates what was recorded from what was only read.
