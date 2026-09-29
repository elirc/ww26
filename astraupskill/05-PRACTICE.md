# Graduated practice

**Level 1:** Trace a viewer releasing their own ACTIVE pessimistic lease. List the initial lookup, permission decision, transaction calls, lease status, holder fields, and audit event. Predict the final call sequence.

**Level 2:** Change the session to another viewer. Predict the status and every write that must be absent. Explain why a client-side ownership check is insufficient.

**Level 3:** Give renewal an expiry in the past. Predict why no scope lock or audit occurs. Then distinguish that from a lease that expires after the transaction begins.

**Level 4:** Let the initial lease object say ACTIVE but let the transaction's `currentLease` say RELEASED. Predict the error and the absence of release and clear calls. Identify the stale-read boundary.

**Level 5:** Design a provider test for two stale sweepers. It must model the scope row lock, current status reread, one successful EXPIRED transition, and one skipped candidate. Include the audit count and explain how rollback should behave if the EXPIRED audit fails. Attempt each exercise before reading the separate solutions, and change one fact at a time so a trace identifies the violated invariant.