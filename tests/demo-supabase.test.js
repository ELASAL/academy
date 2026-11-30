// Unit tests for the in-browser Supabase stand-in (demo-supabase.js) that also powers the DOM suites.
// Covers the query builder (filters, order, range/limit), auth + RLS, and the admin_* RPCs —
// including the admin_update_member notes upsert, which must match the real ON CONFLICT DO UPDATE.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFakeSupabase, DEMO_ACCOUNTS} from '../demo-supabase.js?v=7';

function adminFake() {
  const fake = createFakeSupabase();
  fake.addUser('admin@elasal.test', 'admin password 123', 'admin');
  return fake;
}

test('query builder: eq/order/range/limit filter and slice rows correctly', async () => {
  const fake = adminFake();
  const client = fake.lib.createClient('https://x.supabase.co', 'key');
  await client.auth.signInWithPassword({email: 'admin@elasal.test', password: 'admin password 123'});
  for (let i = 1; i <= 5; i++) fake.db.members.push({id: i, name: `m${i}`, phone: `010${String(i).padStart(7, '0')}`});
  const q = client.from('members').select('id,name').order('id').range(1, 3);
  const {data, error} = await q;
  assert.equal(error, null);
  assert.deepEqual(data.map(r => r.id), [2, 3, 4], 'range(1,3) returns rows 2–4 (1-based inclusive)');
  const limited = await client.from('members').select('id').order('id', {ascending: false}).limit(2);
  assert.deepEqual(limited.data.map(r => r.id), [5, 4], 'limit + descending order');
});

test('RLS: an anonymous client is denied; a member sees only their own rows', async () => {
  const fake = adminFake();
  const memberId = fake.addUser('member@elasal.test', 'member password 123', 'member');
  fake.db.members.push({id: 1, name: 'يوسف', phone: '010', user_id: memberId});
  fake.db.members.push({id: 2, name: 'آخر', phone: '011', user_id: null});
  fake.db.subscriptions.push({id: 10, member_id: 1, package_type: 'p8', status: 'active', remaining_sessions: 5});
  fake.db.subscriptions.push({id: 11, member_id: 2, package_type: 'p8', status: 'active', remaining_sessions: 5});

  // Anonymous first (before any sign-in): RLS denies table access.
  const anon = fake.lib.createClient('https://x.supabase.co', 'key');
  const denied = await anon.from('members').select('id');
  assert.equal(denied.data, null);
  assert.equal(denied.error.code, '42501');

  // Admin sees everything.
  const admin = fake.lib.createClient('https://x.supabase.co', 'key');
  await admin.auth.signInWithPassword({email: 'admin@elasal.test', password: 'admin password 123'});
  assert.equal((await admin.from('members').select('id')).data.length, 2);

  // A member only sees their own subscription.
  const member = fake.lib.createClient('https://x.supabase.co', 'key');
  await member.auth.signInWithPassword({email: 'member@elasal.test', password: 'member password 123'});
  const subs = await member.from('subscriptions').select('id');
  assert.deepEqual(subs.data.map(r => r.id), [10], 'member sees only their own subscription');
});

test('admin_* RPCs require the admin role', async () => {
  const fake = adminFake();
  fake.addUser('member@elasal.test', 'member password 123', 'member');
  const member = fake.lib.createClient('https://x.supabase.co', 'key');
  await member.auth.signInWithPassword({email: 'member@elasal.test', password: 'member password 123'});
  const {error} = await member.rpc('admin_add_member', {p: {name: 'x', phone: '010', package_type: 'p8',
    start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 8, price: 100, paid: 0}});
  assert.equal(error?.code, '42501', 'a non-admin cannot call an admin_* RPC');
});

test('admin_update_member upserts notes when the notes row is missing (matches ON CONFLICT DO UPDATE)', async () => {
  const fake = adminFake();
  const admin = fake.lib.createClient('https://x.supabase.co', 'key');
  await admin.auth.signInWithPassword({email: 'admin@elasal.test', password: 'admin password 123'});
  const id = fake.run('admin_add_member', {p: {name: 'يوسف علي', phone: '01004969332', package_type: 'p8',
    start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 8, price: 2800, paid: 2800}});
  // Remove the notes row to simulate a member that never had notes written.
  fake.db.member_notes = fake.db.member_notes.filter(n => n.member_id !== id);
  // This used to throw ("Cannot read properties of undefined"); it must upsert instead.
  assert.doesNotThrow(() => fake.run('admin_update_member', {p_member_id: id, p: {
    name: 'يوسف علي', phone: '01004969332', package_type: 'p8', start_date: '2026-01-01', end_date: '2026-02-01',
    total_sessions: 8, price: 2800, paid: 2800, notes: 'ملاحظة جديدة'}}));
  const note = fake.db.member_notes.find(n => n.member_id === id);
  assert.equal(note?.notes, 'ملاحظة جديدة', 'a missing notes row is created, not crashed');
});

test('admin_update_member updates existing notes without duplicating the row', async () => {
  const fake = adminFake();
  const admin = fake.lib.createClient('https://x.supabase.co', 'key');
  await admin.auth.signInWithPassword({email: 'admin@elasal.test', password: 'admin password 123'});
  const id = fake.run('admin_add_member', {p: {name: 'كريم', phone: '011', package_type: 'g1',
    start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 8, price: 1200, paid: 1200}});
  fake.run('admin_update_member', {p_member_id: id, p: {name: 'كريم', phone: '011', package_type: 'g1',
    start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 8, price: 1200, paid: 1200, notes: 'أول'}});
  fake.run('admin_update_member', {p_member_id: id, p: {name: 'كريم', phone: '011', package_type: 'g1',
    start_date: '2026-01-01', end_date: '2026-02-01', total_sessions: 8, price: 1200, paid: 1200, notes: 'ثاني'}});
  const notes = fake.db.member_notes.filter(n => n.member_id === id);
  assert.equal(notes.length, 1, 'updating twice keeps a single notes row');
  assert.equal(notes[0].notes, 'ثاني');
});

test('demo accounts are seeded with the documented credentials', () => {
  assert.deepEqual(DEMO_ACCOUNTS.admin, {email: 'admin@elasal.demo', password: 'Elasal@2026'});
  assert.deepEqual(DEMO_ACCOUNTS.member, {email: 'member@elasal.demo', password: 'Elasal@2026'});
});
