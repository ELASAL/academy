// Generates supabase/demo-data.sql: an importable SQL file that recreates the demo dataset
// (the same data the browser shows at admin.html?demo) inside a real Supabase project.
//
// Usage:  npm run export:demo   → writes supabase/demo-data.sql
// Import: open the file in the Supabase SQL Editor (after running supabase/schema.sql) and Run.
//
// It seeds the in-memory demo Supabase (demo-supabase.js → seedDemo) and serializes the resulting
// rows to INSERT statements that match the columns in supabase/schema.sql. Dates are baked in at
// generation time (the demo data is relative to "today"), so regenerate after a while for fresh dates.
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createFakeSupabase, seedDemo} from '../demo-supabase.js?v=7';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = fileURLToPath(new URL('../supabase/demo-data.sql', import.meta.url));

// --- SQL helpers ---------------------------------------------------------------
const q = v => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'object') return q(JSON.stringify(v));
  return `'${String(v).replace(/'/g, "''")}'`;
};
const insert = (table, columns, rows) =>
  rows.map(row => `insert into ${table} (${columns.join(', ')}) values (${columns.map(c => q(row[c])).join(', ')})` +
    ' on conflict do nothing;').join('\n');

const fake = createFakeSupabase();
seedDemo(fake);
const {db} = fake;

// auth.users: id, email, raw_user_meta_data, email_confirmed_at, created_at.
// Passwords are intentionally not exported — set them via the dashboard or `reset_password_for_email`.
const admin = db.users.find(u => u.email === 'admin@elasal.demo');
const adminId = admin?.id ?? null;
const usersSql = db.users.map(u =>
  `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at, created_at) values ` +
  `(${q(u.id)}, ${q(u.email)}, ${q(u.meta ?? {})}, ${q(u.confirmed ? new Date().toISOString() : null)}, ${q(new Date().toISOString())}) ` +
  'on conflict (id) do nothing;').join('\n');

// user_roles: admin + the member accounts the demo links.
const rolesSql = db.user_roles.map(r =>
  `insert into public.user_roles (user_id, role, created_at) values (${q(r.user_id)}, ${q(r.role)}, ${q(new Date().toISOString())}) ` +
  'on conflict (user_id) do update set role = excluded.role;').join('\n');

// settings (single row, id = 1).
const settings = db.settings[0] ?? {id: 1, admin_whatsapp: '', manager_photo: ''};
const settingsSql =
  `insert into public.settings (id, admin_whatsapp, manager_photo, updated_at, updated_by) values ` +
  `(${q(settings.id)}, ${q(settings.admin_whatsapp)}, ${q(settings.manager_photo ?? '')}, ${q(new Date().toISOString())}, ${q(adminId)}) ` +
  'on conflict (id) do update set admin_whatsapp = excluded.admin_whatsapp, manager_photo = excluded.manager_photo;';

const now = new Date().toISOString();
// members: validity_days / updated_at are generated/touched — omit them.
const membersSql = insert('public.members', ['id', 'name', 'phone', 'photo', 'user_id', 'created_at'],
  db.members.map(m => ({...m, created_at: m.created_at ?? now})));

const notesSql = insert('public.member_notes', ['member_id', 'notes', 'updated_at'],
  db.member_notes.map(n => ({...n, updated_at: n.updated_at ?? now})));

// subscriptions: validity_days / remaining are generated columns — omit them.
const subsSql = insert('public.subscriptions',
  ['id', 'member_id', 'package_type', 'start_date', 'end_date', 'total_sessions', 'remaining_sessions',
   'carried_sessions', 'price', 'debt_carried', 'paid', 'status', 'created_at', 'created_by'],
  db.subscriptions.map(s => ({...s, created_at: s.created_at ?? now, created_by: s.created_by ?? adminId})));

const paymentsSql = insert('public.payments',
  ['id', 'member_id', 'subscription_id', 'amount', 'kind', 'paid_on', 'created_at', 'created_by'],
  db.payments.map(p => ({...p, created_at: p.created_at ?? now, created_by: p.created_by ?? adminId})));

const attendanceSql = insert('public.attendance',
  ['id', 'member_id', 'subscription_id', 'attended_at', 'created_by'],
  db.attendance.map(a => ({...a, attended_at: a.attended_at ?? now, created_by: a.created_by ?? adminId})));

const expensesSql = insert('public.expenses',
  ['id', 'title', 'amount', 'spent_on', 'original_date', 'created_at', 'created_by'],
  db.expenses.map(e => ({...e, created_at: e.created_at ?? now, created_by: e.created_by ?? adminId})));

const auditSql = insert('public.audit_log', ['id', 'action', 'subject', 'at', 'actor'],
  db.audit_log.map(a => ({...a, actor: a.actor ?? adminId})));

// account_requests: the handle_new_user trigger creates pending rows on auth.users insert, so use
// on conflict do update to land the demo's final status (approved for linked members, pending for new).
const requestsSql = db.account_requests.map(r =>
  `insert into public.account_requests (user_id, email, name, phone, status, member_id, created_at, reviewed_at, reviewed_by) values ` +
  `(${q(r.user_id)}, ${q(r.email)}, ${q(r.name ?? '')}, ${q(r.phone ?? '')}, ${q(r.status)}, ${q(r.member_id)}, ${q(r.created_at)}, ${q(r.reviewed_at ?? null)}, ${q(r.reviewed_by ?? adminId)}) ` +
  'on conflict (user_id) do update set status = excluded.status, member_id = excluded.member_id, reviewed_at = excluded.reviewed_at;').join('\n');

const checkinsSql = insert('public.checkin_requests',
  ['id', 'member_id', 'requested_at', 'status', 'decided_at', 'decided_by', 'attendance_id', 'reason'],
  db.checkin_requests.map(c => ({...c, decided_by: c.decided_by ?? adminId})));

const siteContentSql = db.site_content.length
  ? insert('public.site_content', ['key', 'value', 'updated_at', 'updated_by'],
    db.site_content.map(s => ({...s, updated_at: new Date().toISOString(), updated_by: adminId})))
  : '-- No site content in the demo dataset (the public pages keep their built-in defaults).';

const header = `-- Elasal demo data — generated by scripts/export-demo-sql.mjs (npm run export:demo)
-- This recreates the sample dataset the browser shows at admin.html?demo inside a real Supabase
-- project. Run supabase/schema.sql first, then run this file in the Supabase SQL Editor.
--
-- Demo logins (passwords are NOT set here — create them via the dashboard or "reset password"):
--   admin   admin@elasal.demo   / Elasal@2026
--   member  member@elasal.demo  / Elasal@2026
--
-- Dates are relative to the generation date; regenerate (npm run export:demo) for fresh dates.

begin;

-- ${db.users.length} auth users, ${db.members.length} members, ${db.subscriptions.length} subscriptions,
-- ${db.payments.length} payments, ${db.attendance.length} attendance records, ${db.expenses.length} expenses.

${usersSql}

${rolesSql}

${settingsSql}

${membersSql}

${notesSql}

${subsSql}

${paymentsSql}

${attendanceSql}

${expensesSql}

${auditSql}

${requestsSql}

${checkinsSql}

${siteContentSql}

commit;
`;

await writeFile(out, header);
console.log('wrote', out);
console.log(`users=${db.users.length} members=${db.members.length} subs=${db.subscriptions.length} ` +
  `payments=${db.payments.length} attendance=${db.attendance.length} expenses=${db.expenses.length} ` +
  `requests=${db.account_requests.length} checkins=${db.checkin_requests.length} audit=${db.audit_log.length}`);
