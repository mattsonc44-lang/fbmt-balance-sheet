# FBMT Agricultural Balance Sheet — Complete Setup Guide

## Overview

This app uses **Supabase** as its database — free hosted PostgreSQL.
Data is stored in the cloud so any device accesses the same client records,
year-over-year comparisons work across devices, and data is never lost.

---

## Part 1 — Set Up Supabase (One Time, ~10 min)

1. Go to **https://app.supabase.com** → create free account → New Project
   - Name: fbmt-balance-sheet
   - Region: US West (Oregon)

2. **SQL Editor** → New Query → paste contents of `supabase-schema.sql` → Run

3. **Settings → API** → copy:
   - **Project URL** (looks like `https://abcdefgh.supabase.co`)
   - **anon public** key (starts with `eyJ...`)

4. Open `public/config.js` and fill in your values:
   ```js
   window.SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
   window.SUPABASE_ANON_KEY = 'eyJ...your anon key...';
   ```

---

## Part 2 — Build and Deploy

```bash
npm install
npm run build
```

**Netlify (free):** Drag the `dist/` folder to https://app.netlify.com
You get a live URL immediately. Add a custom domain in Netlify settings.

**netlify.toml** is already configured — just connect your GitHub repo
for automatic deploys on every push.

### Netlify environment variables

Set these in Netlify → Site settings → Environment variables:

| Variable | Used by |
|---|---|
| `SUPABASE_URL` | all functions |
| `SUPABASE_SERVICE_ROLE_KEY` | all functions (server-only — never put it in `public/`) |
| `SUPABASE_ANON_KEY` | all functions (verifying sign-in tokens) |
| `ANTHROPIC_API_KEY` | analyze, analyze-stream, analyze-search, Extract-pdf |
| `RESEND_API_KEY` | notify-submission, renewal-reminder |
| `NOTIFY_EMAIL` | fallback recipient when a share has no lender email |

The functions authenticate callers with their Supabase sign-in token
(`Authorization: Bearer …`), not a shared secret. `admin-user` additionally
requires an admin profile. `FBMT_FUNCTION_SECRET` is no longer used and can be
deleted from Netlify.

---

## Part 3 — Add to Phone Home Screen

**iPhone/iPad:** Safari → Share → Add to Home Screen
**Android:** Chrome → three-dot menu → Install App

Opens full-screen like a native app. Works offline after first load.

---

## Database Notes

- The project is on the Supabase **Pro** plan.
- Each lender sees their own sheets; admins and CAs see more through their access rules.

## Backups and restoring data

There are two layers:

1. **Supabase daily backups (Pro plan, last 7 days).** In the Supabase dashboard, open **Database → Backups**. A restore rolls back the *whole* database for everyone, and the app is down while it runs. Use it only for a disaster, not to recover one sheet.
2. **History tables in the database** (`supabase/migrations/20261221000001_sheet_history_and_deleted_rows.sql`). Use these to bring back a single sheet or record without affecting anyone else.
   - `balance_sheet_history`: the version of a balance sheet from before it was changed (at most one copy per sheet every 10 minutes) and before it was deleted (always).
   - `deleted_rows`: a full copy of any row deleted from credit memos, client notes and interactions, customer shares (balance sheet, budget, inspection), and CA shares, edits and access.
   - The app can't read either table. Run the queries below in the Supabase **SQL Editor**.

Find the saved versions of a client's sheets:

```sql
select id, client_name, as_of_date, op, changed_at, saved_at
from balance_sheet_history
where client_name ilike '%big sage%'
order by changed_at desc;
```

Put one version back. This updates the sheet if it still exists, or re-creates it if it was deleted. Replace `123` with the `id` from the query above:

```sql
with h as (select * from balance_sheet_history where id = 123)
insert into balance_sheets (id, user_id, client_name, as_of_date, data, saved_at)
select sheet_id, user_id, client_name, as_of_date, data, now() from h
on conflict (id) do update
  set client_name = excluded.client_name, as_of_date = excluded.as_of_date,
      data = excluded.data, saved_at = excluded.saved_at;
```

Restoring is itself a change, so the version it replaces is saved to history first; a restore can be undone the same way.

Only one sheet can exist per client name and as-of date. If a newer sheet now uses the same name and date as the deleted one, the restore fails with a duplicate-key error. In that case, change the date or name of one of them first; to change the restored copy, edit `as_of_date` in the `select`.

Find something deleted from another table:

```sql
select id, table_name, deleted_at, row_data
from deleted_rows
where table_name = 'credit_memos'
order by deleted_at desc;
```

To put a deleted row back (use the `id` from that query):

```sql
insert into credit_memos
select * from jsonb_populate_record(null::credit_memos, (select row_data from deleted_rows where id = 123));
```

---

## Files in This Package

```
fbmt-app/
├── src/
│   ├── App.jsx           The complete balance sheet application
│   └── main.jsx          Entry point with PWA registration
├── public/
│   ├── config.js         YOUR SUPABASE CREDENTIALS GO HERE
│   └── icons/            App icons (rebuild with scripts/make-icons.py)
├── supabase-schema.sql   Run this in Supabase SQL Editor first
├── index.html            PWA-ready HTML
├── vite.config.js        Build config with PWA plugin
├── package.json          Dependencies
├── netlify.toml          Netlify deploy config
├── scripts/make-icons.py Builds the icons from public/fbmt-login-logo.jpg
└── README.md             This file
```
"# fbmt-balance-sheet" 
