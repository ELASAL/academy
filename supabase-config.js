// Public Supabase connection settings for the browser.
// The publishable key is designed to be public: every table is protected by Row Level Security
// (see supabase/schema.sql), so this key alone cannot read or change any data.
// Never put the secret / service_role key in this repository.
export const SUPABASE_URL = 'https://giggyhdcpdgvsgayaqho.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_7Uo-FI8COtaJ7h-RQ_5uew_2-QZZFA0';

// Public academy WhatsApp digits — single source of truth for the runtime modules.
// Keep in sync with src/site-data.mjs (PHONE.wa / ACADEMY_WHATSAPP) and the generated HTML links.
export const ACADEMY_WHATSAPP = '201004969332';
