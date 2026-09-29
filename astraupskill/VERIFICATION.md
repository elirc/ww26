# Verification and limits

Executed from the staged `ww26` project:

```text
node --experimental-vm-modules --test tests/runtime-lock-coordinator-lab.test.mjs
```

Five cases passed: owner release updates and audits the pessimistic lease, another viewer is denied without writes, expired renewal is refused, release rechecks current active status inside the transaction, and stale expiration skips a lease changed before the locked read. The actual coordinator module was loaded through the VM helper. The machine-readable result is [evidence/results.json](evidence/results.json); the TAP log is [evidence/crud-b06-astra-runtime.log](evidence/crud-b06-astra-runtime.log).

This evidence does not run Next routes, Prisma, a real database, `FOR UPDATE`, concurrent workers, or rollback after audit failure. It verifies service ordering, permission boundary behavior, and current-state checks with explicit doubles. Existing native Vitest tests remain separate and were not claimed as part of this result. A release review should run typecheck and provider-backed transaction tests before shipping. No production fix was warranted in this staged review; the bounded improvement is the runnable lab and its source-grounded course.
## Astra execution evidence

The captured focused production-source suite executed 5 tests: all passed, zero failed and zero skipped. Read the [captured output](evidence/crud-b06-astra-runtime.log) and [exact command and limits](evidence/results.json). Earlier check records remain preserved in the workspace.
