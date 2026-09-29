import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const owner = { user: { userId: 'owner-1', role: 'VIEWER' } };
const otherViewer = { user: { userId: 'other-1', role: 'VIEWER' } };

function fixture({ leaseStatus = 'ACTIVE', expiresAt = new Date(Date.now() + 60_000), currentStatus = leaseStatus } = {}) {
  const calls = [];
  const lease = { id: 'lease-1', scopeId: 'scope-1', ownerUserId: 'owner-1', mode: 'PESSIMISTIC', status: leaseStatus, expiresAt };
  const scope = { id: 'scope-1', activeLeaseId: 'lease-1' };
  const tx = { name: 'transaction', lockLease: { findUnique: async () => ({ ...lease, status: currentStatus, expiresAt }) } };
  const db = { $transaction: async fn => fn(tx) };
  return {
    calls, lease, scope, db,
    repos: {
      findLeaseById: async () => lease,
      markLeaseReleased: async () => { calls.push('release'); return { ...lease, status: 'RELEASED' }; },
      markLeaseExpired: async () => { calls.push('expire'); return { ...lease, status: 'EXPIRED' }; },
      listExpiredActiveLeases: async () => [lease],
      createAuditEvent: async (_db, input) => calls.push(`audit:${input.eventType}`),
    },
    scopeRepo: {
      lockScopeRow: async () => scope,
      clearActiveHolder: async () => calls.push('clear'),
    },
  };
}

async function serviceFor(f) {
  return loadTypeScript('src/services/lockCoordinatorService.ts', { root, stubs: {
    '@/lib/db/prisma': { prisma: f.db },
    '@/repositories/lockLeaseRepository': { ...f.repos, createLease: async () => ({ id: 'new-lease', token: 'token', expiresAt: new Date(Date.now() + 60_000) }), renewLease: async () => f.lease },
    '@/repositories/lockScopeRepository': { ...f.scopeRepo, ensureScope: async () => ({ id: 'scope-1' }), assignActiveHolder: async () => {}, incrementScopeVersion: async () => ({ version: 2 }) },
    '@/types/lock': { LockAcquireOutcome: {}, Session: {}, UserRole: {} },
  }});
}

test('owner release marks the lease and clears the pessimistic holder before audit', async () => {
  const f = fixture(); const { releaseLock } = await serviceFor(f);
  const result = await releaseLock(owner, 'lease-1', { reason: 'finished' });
  assert.equal(result.status, 'RELEASED');
  assert.deepEqual(f.calls, ['release', 'clear', 'audit:RELEASED']);
});

test('viewer cannot release another owner lease and performs no writes', async () => {
  const f = fixture(); const { releaseLock } = await serviceFor(f);
  await assert.rejects(releaseLock(otherViewer, 'lease-1', {}), e => e.status === 403);
  assert.deepEqual(f.calls, []);
});

test('expired lease cannot be renewed', async () => {
  const f = fixture({ expiresAt: new Date(Date.now() - 1_000) }); const { renewLock } = await serviceFor(f);
  await assert.rejects(renewLock(owner, 'lease-1', { ttlSeconds: 30 }), e => e.code === 'LOCK_EXPIRED');
  assert.deepEqual(f.calls, []);
});

test('release rechecks current active status inside the transaction', async () => {
  const f = fixture({ currentStatus: 'RELEASED' }); const { releaseLock } = await serviceFor(f);
  await assert.rejects(releaseLock(owner, 'lease-1', {}), e => e.code === 'LOCK_NOT_ACTIVE');
  assert.deepEqual(f.calls, []);
});

test('stale expiration skips a lease that changed before the locked transaction read', async () => {
  const f = fixture({ currentStatus: 'RELEASED', expiresAt: new Date(Date.now() - 1_000) }); const { expireStaleLocks } = await serviceFor(f);
  const result = await expireStaleLocks({ user: { userId: 'admin-1', role: 'ADMIN' } });
  assert.equal(result.expiredCount, 0);
  assert.equal(result.expiredLockIds.length, 0);
  assert.deepEqual(f.calls, []);
});
