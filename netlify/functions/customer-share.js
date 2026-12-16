// netlify/functions/customer-share.js
// Server-side access to customer share links (balance sheet, budget, ag
// inspection). Customers aren't signed in, so they used to read and write the
// share tables directly with the public anon key, and the PIN was compared in
// the browser. That meant anyone with the public key could read every share,
// PIN included, and edit any of them. Now:
//
//   - the share tables are closed to the anon role (see
//     supabase/migrations/*_lock_down_customer_shares.sql),
//   - this function checks the PIN with the database function
//     verify_share_pin(), which also locks a share for 15 minutes after 5 wrong
//     PINs, and
//   - only then reads or writes the share with the service role, and only the
//     fields a customer is allowed to change.
//
// Actions (POST JSON):
//   { action: 'peek', type: 'balance_sheet', shareId }
//       → { sheetType: 'pfs' | 'ag' }   (which form to show; no PIN needed)
//   { action: 'open', type, shareId, pin }
//       → { state: 'open' | 'expired' | 'reviewed' | 'done', row? }
//   { action: 'save', type, shareId, pin, draft, submit? }
//       → { ok: true }
//
// Env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.

const TYPES = {
  balance_sheet: {
    table: 'balance_sheet_shares',
    fields: 'share_id,client_name,as_of_date,expires_at,status,lender_email,original_data,customer_draft,submitted_at',
    draftCol: 'customer_draft',
    submittedCol: 'submitted_at',
  },
  budget: {
    table: 'budget_shares',
    fields: 'share_id,client_name,as_of_date,expires_at,status,lender_email,original_data,customer_draft,submitted_at',
    draftCol: 'customer_draft',
    submittedCol: 'submitted_at',
  },
  inspection: {
    table: 'inspection_shares',
    fields: 'share_id,client_name,as_of_date,expires_at,lender_email,insp_data,response,responded_at',
    draftCol: 'response',
    submittedCol: 'responded_at',
  },
};

const SHARE_ID_RE = /^[A-Za-z0-9]{4,32}$/;
const MAX_DRAFT_BYTES = 4 * 1024 * 1024;

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

function db() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) throw Object.assign(new Error('Server not configured'), { status: 500 });
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  return {
    async getRow(cfg, shareId, fields) {
      const r = await fetch(`${url}/rest/v1/${cfg.table}?share_id=eq.${encodeURIComponent(shareId)}&select=${fields}&limit=1`, { headers });
      if (!r.ok) throw Object.assign(new Error('Share lookup failed'), { status: 502 });
      const rows = await r.json();
      return Array.isArray(rows) ? rows[0] || null : null;
    },
    async verifyPin(cfg, shareId, pin) {
      const r = await fetch(`${url}/rest/v1/rpc/verify_share_pin`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ p_table: cfg.table, p_share_id: shareId, p_pin: String(pin || '') }),
      });
      if (!r.ok) throw Object.assign(new Error('PIN check failed'), { status: 502 });
      return r.json(); // 'ok' | 'bad' | 'locked' | 'notfound'
    },
    async patch(cfg, shareId, patch) {
      const r = await fetch(`${url}/rest/v1/${cfg.table}?share_id=eq.${encodeURIComponent(shareId)}`, {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=minimal,count=exact' },
        body: JSON.stringify(patch),
      });
      if (!r.ok) throw Object.assign(new Error('Save failed'), { status: 502 });
      const m = /\/(\d+)\s*$/.exec(r.headers.get('content-range') || '');
      if (m && Number(m[1]) === 0) throw Object.assign(new Error('Share not found'), { status: 404 });
    },
  };
}

const isExpired = (row) => !!(row.expires_at && new Date(row.expires_at) < new Date());
// A share stops accepting changes once the lender has reviewed it (balance
// sheet / budget) or once the inspection response is in.
const isClosed = (type, row) => type === 'inspection' ? !!row.responded_at : row.status === 'reviewed';

async function requirePin(store, cfg, shareId, pin) {
  const result = await store.verifyPin(cfg, shareId, pin);
  if (result === 'ok') return;
  if (result === 'locked') throw Object.assign(new Error('Too many incorrect PINs. Please wait 15 minutes and try again.'), { status: 429 });
  if (result === 'notfound') throw Object.assign(new Error('Link not found.'), { status: 404 });
  throw Object.assign(new Error('Incorrect PIN. Please check your email.'), { status: 401 });
}

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });

  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return reply(400, { error: 'Invalid JSON body' }); }

  const { action, type, shareId, pin } = body;
  const cfg = TYPES[type];
  if (!cfg) return reply(400, { error: 'Unknown share type' });
  if (!SHARE_ID_RE.test(String(shareId || ''))) return reply(400, { error: 'Invalid link' });

  try {
    const store = db();

    if (action === 'peek') {
      if (type !== 'balance_sheet') return reply(400, { error: 'peek is only for balance sheet links' });
      const row = await store.getRow(cfg, shareId, 'orig_type:original_data->>sheetType,draft_type:customer_draft->>sheetType');
      if (!row) return reply(404, { error: 'Link not found or expired.' });
      const sheetType = row.draft_type || row.orig_type;
      return reply(200, { sheetType: sheetType === 'pfs' ? 'pfs' : 'ag' });
    }

    if (action === 'open') {
      const meta = await store.getRow(cfg, shareId, type === 'inspection' ? 'expires_at,responded_at' : 'expires_at,status');
      if (!meta) return reply(404, { error: 'Link not found or expired.' });
      if (isExpired(meta)) return reply(200, { state: 'expired' });
      await requirePin(store, cfg, shareId, pin);
      if (type === 'inspection' && meta.responded_at) return reply(200, { state: 'done' });
      if (type !== 'inspection' && meta.status === 'reviewed') return reply(200, { state: 'reviewed' });
      const row = await store.getRow(cfg, shareId, cfg.fields);
      return reply(200, { state: 'open', row });
    }

    if (action === 'save') {
      const draft = body.draft;
      if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return reply(400, { error: 'Nothing to save' });
      if (JSON.stringify(draft).length > MAX_DRAFT_BYTES) return reply(413, { error: 'Form is too large to save' });
      const meta = await store.getRow(cfg, shareId, type === 'inspection' ? 'expires_at,responded_at' : 'expires_at,status');
      if (!meta) return reply(404, { error: 'Link not found.' });
      await requirePin(store, cfg, shareId, pin);
      if (isExpired(meta)) return reply(410, { error: 'This link has expired. Please contact your lender for a new one.' });
      if (isClosed(type, meta)) return reply(409, { error: 'This form has already been completed and can no longer be changed.' });

      // Inspections are a single submit; balance sheets and budgets autosave
      // drafts and submit at the end. Timestamps come from the server clock.
      const submit = type === 'inspection' ? true : !!body.submit;
      const patch = { [cfg.draftCol]: draft };
      if (submit) {
        patch[cfg.submittedCol] = new Date().toISOString();
        if (type !== 'inspection') patch.status = 'submitted';
      }
      await store.patch(cfg, shareId, patch);
      return reply(200, { ok: true });
    }

    return reply(400, { error: 'Unknown action' });
  } catch (e) {
    return reply(e.status || 500, { error: e.status ? e.message : 'Server error' });
  }
};
