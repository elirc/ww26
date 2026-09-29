# Trace lab

Use this table to predict the coordinator before running tests.

| Scenario | Initial observation | Transaction observation | Writes | Outcome |
|---|---|---|---|---|
| Owner release | owner, ACTIVE | current ACTIVE; holder is lease | release, clear, audit | RELEASED |
| Other viewer | owner differs | transaction never starts | none | 403 |
| Expired renewal | ACTIVE but expiry in past | transaction never starts | none | LOCK_EXPIRED |
| Release race | initial ACTIVE | current RELEASED | none | LOCK_NOT_ACTIVE |
| Stale sweep | expired candidate | current RELEASED | none | skipped |

The trace illustrates why a candidate list or initial object cannot authorize a write. The transaction observation is the decisive point for races. For pessimistic release, holder cleanup is conditional on the scope still naming the lease; for optimistic leases, the same cleanup is not expected. Run [the lab](../tests/runtime-lock-coordinator-lab.test.mjs) and compare recorded call arrays with the table. Then add a temporary call recording for `lockScopeRow` to verify the release path locks before rereading current lease status. A provider trace would add SQL and wait behavior. This lab's table intentionally stops at service boundary calls and does not imply database isolation.