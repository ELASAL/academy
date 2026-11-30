// Unit tests for the Supabase data layer (db.js) against the in-memory fake Supabase.
// Covers the request-approvals shape and the >1000-row paging that PostgREST forces.
// db.js caches its client at module level, so a single shared fake + one session is used for
// the whole file (each test uses unique data so they do not collide).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFakeSupabase} from './fake-supabase.js';

const fake = createFakeSupabase();
fake.addUser('admin@elasal.test', 'admin password 123', 'admin');
globalThis.supabase = fake.lib;
const adminClient = fake.lib.createClient('https://x.supabase.co', 'key');
await adminClient.auth.signInWithPassword({email: 'admin@elasal.test', password: 'admin password 123'});
const db = await import('../db.js?v=7');

test('loadRequests: approved requests populate the member→email map; pending ones are listed', async () => {
  const memberId = await db.api.addMember({name: 'يوسف علي', phone: '01004969332', package_type: 'p8',
    start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 8, price: 100, paid: 100});

  // Seed the account_requests table directly: one pending sign-up and one approved, linked to the member.
  fake.db.account_requests.push(
    {user_id: 'u-pending', email: 'pending@elasal.test', name: 'جديد', phone: '01011112222', status: 'pending', member_id: null, created_at: '2026-01-01T10:00:00.000Z'},
    {user_id: 'u-approved', email: 'approved@elasal.test', name: '', phone: '', status: 'approved', member_id: memberId, created_at: '2026-01-02T10:00:00.000Z'}
  );

  const req = await db.loadRequests();
  assert.equal(req.accounts.length, 1, 'only the pending sign-up is listed');
  assert.equal(req.accounts[0].email, 'pending@elasal.test');
  assert.equal(req.accounts[0].name, 'جديد');
  assert.deepEqual(req.emails, {[memberId]: 'approved@elasal.test'}, 'approved request maps member id → email');
  assert.deepEqual(req.checkins, [], 'no attendance requests yet');
});

test('loadRequests: pages beyond 1000 rows without dropping any', async () => {
  // Seed 1500 approved account requests, each linked to its own member.
  const memberIds = [];
  for (let i = 0; i < 1500; i++) {
    const m = await db.api.addMember({name: `مشترك ${i}`, phone: `019${String(i).padStart(8, '0')}`,
      package_type: 'p8', start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 8, price: 100, paid: 100});
    memberIds.push(m);
    fake.db.account_requests.push({user_id: 'u' + i, email: `u${i}@elasal.test`, name: '', phone: '',
      status: 'approved', member_id: m, created_at: '2026-01-01T10:00:00.000Z'});
  }
  const req = await db.loadRequests();
  assert.ok(Object.keys(req.emails).length >= 1500, 'all approved requests survive the 1000-row paging');
  assert.equal(req.emails[memberIds[1]], 'u1@elasal.test');
  assert.equal(req.emails[memberIds[1499]], 'u1499@elasal.test');
});

test('friendlyError: a message mentioning "fetch" is not treated as a network error', () => {
  // A row-level error whose text happens to contain "fetch" must keep its real code, not be
  // relabelled as a connection failure.
  const err = db.friendlyError({message: 'new row violates RLS and cannot be fetched', code: '42501'});
  assert.equal(err.message, 'لا تملك صلاحية لهذه العملية.');
  assert.equal(err.code, '42501');
  // An actual network failure is still reported as such.
  const net = db.friendlyError(new TypeError('fetch failed'));
  assert.match(net.message, /تعذر الاتصال بقاعدة البيانات/);
});

test('memberSubscriptions / memberAttendance return arrays and do not silently truncate at 1000', async () => {
  const memberId = await db.api.addMember({name: 'حضور كثيف', phone: '01888888888', package_type: 'p8',
    start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 1000, price: 100, paid: 100});
  // 1200 attendance rows for one member.
  const sub = fake.db.subscriptions.find(s => s.member_id === memberId && s.status === 'active');
  for (let i = 0; i < 1200; i++) {
    fake.db.attendance.push({id: ++fake.seq.attendance, member_id: memberId, subscription_id: sub.id,
      attended_at: new Date(Date.UTC(2026, 0, 1 + (i % 28), 10, i % 60)).toISOString()});
  }
  const attendance = await db.memberAttendance(memberId);
  assert.ok(Array.isArray(attendance), 'memberAttendance returns an array (not a {data,error} envelope)');
  assert.equal(attendance.length, 1200, 'all attendance rows are returned, past the 1000-row cap');
  const subs = await db.memberSubscriptions(memberId);
  assert.ok(Array.isArray(subs), 'memberSubscriptions returns an array');
  assert.equal(subs.length, 1);
});
