// netlify/functions/notify-submission.js
// Emails the lender (via Resend) when a customer submits a shared form.
//
// Customers aren't signed in, so this endpoint can't require a session.
// Instead it trusts nothing in the request except `type` and `shareId`: it
// looks the share up with the service role, takes the recipient and client
// name from that row, and only sends if the share was actually submitted in
// the last few minutes. That stops it being used to send bank-branded email
// to arbitrary addresses or with arbitrary content.
//
// Env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY,
//   NOTIFY_EMAIL (fallback recipient when a share row has no lender_email),
//   URL (set by Netlify).
//
// ESM — the repo's package.json declares "type": "module".

import { escapeHtml } from '../lib/auth.js';

const FROM_EMAIL = 'notifications@agrilogixsolutions.com';
// How long after the submission is recorded the notification may be sent.
// submitted_at is written by the customer's browser, so allow for a device
// clock that is somewhat off.
const SUBMIT_WINDOW_MS = 2 * 60 * 60 * 1000;

// type → where the share lives and which column records the submission.
const SHARE_TABLES = {
  balance_sheet: { table: 'balance_sheet_shares', submittedCol: 'submitted_at', label: 'Balance Sheet' },
  budget:        { table: 'budget_shares',        submittedCol: 'submitted_at', label: 'Budget' },
  inspection:    { table: 'inspection_shares',    submittedCol: 'responded_at', label: 'Ag Inspection' },
};

const SHARE_ID_RE = /^[A-Za-z0-9]{4,32}$/;

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method Not Allowed' });

  const SUPABASE_URL   = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const SERVICE_ROLE   = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  const APP_URL        = process.env.URL || '';
  if (!SUPABASE_URL || !SERVICE_ROLE) return reply(500, { error: 'Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' });
  if (!RESEND_API_KEY) return reply(500, { error: 'RESEND_API_KEY not set in Netlify environment variables' });

  let type, shareId;
  try { ({ type, shareId } = JSON.parse(event.body || '{}')); }
  catch { return reply(400, { error: 'Invalid JSON body' }); }

  const cfg = SHARE_TABLES[type];
  if (!cfg) return reply(400, { error: 'Unknown submission type' });
  if (!SHARE_ID_RE.test(String(shareId || ''))) return reply(400, { error: 'Invalid shareId' });

  try {
    const r = await fetch(
      `${SUPABASE_URL}/rest/v1/${cfg.table}?share_id=eq.${encodeURIComponent(shareId)}`
        + `&select=client_name,lender_email,${cfg.submittedCol}&limit=1`,
      { headers: { apikey: SERVICE_ROLE, Authorization: 'Bearer ' + SERVICE_ROLE } }
    );
    if (!r.ok) return reply(500, { error: 'Share lookup failed' });
    const rows = await r.json();
    const share = Array.isArray(rows) ? rows[0] : null;
    if (!share) return reply(404, { error: 'Share not found' });

    const submittedAt = share[cfg.submittedCol] ? new Date(share[cfg.submittedCol]) : null;
    if (!submittedAt || isNaN(submittedAt) || Math.abs(Date.now() - submittedAt.getTime()) > SUBMIT_WINDOW_MS) {
      return reply(409, { error: 'Share has not been submitted recently' });
    }

    const to = share.lender_email || process.env.NOTIFY_EMAIL;
    if (!to) return reply(200, { ok: true, skipped: 'no lender email on file' });

    const clientName = share.client_name || 'A customer';
    const subject = `📬 ${clientName} submitted their ${cfg.label}`;
    const submittedStr = submittedAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Denver' });

    const detailRows = [
      { l: 'Client',    v: share.client_name || '—' },
      { l: 'Type',      v: cfg.label },
      { l: 'Submitted', v: submittedStr },
      { l: 'Share ID',  v: shareId, mono: true },
    ];

    const html = `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"/></head>
      <body style="margin:0;padding:0;background:#f9f5f5;font-family:'Segoe UI',Arial,sans-serif;">
        <div style="max-width:520px;margin:32px auto;background:white;border-radius:10px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.1);">
          <div style="background:#6B0E1E;padding:24px;text-align:center;">
            <div style="color:white;font-size:22px;font-weight:700;letter-spacing:.5px;">First Bank of Montana</div>
            <div style="color:rgba(255,255,255,.7);font-size:12px;margin-top:4px;letter-spacing:2px;text-transform:uppercase;">Agricultural Financial Tools</div>
          </div>
          <div style="padding:28px 32px;">
            <div style="font-size:32px;text-align:center;margin-bottom:12px;">📬</div>
            <h2 style="margin:0 0 16px;color:#1a1a1a;font-size:20px;text-align:center;">Customer Submission Received</h2>
            <p style="color:#555;font-size:15px;line-height:1.6;margin:0 0 20px;">
              <strong>${escapeHtml(clientName)}</strong> has submitted their <strong>${escapeHtml(cfg.label)}</strong> and it is ready for your review.
            </p>
            <div style="background:#f5e8ea;border-radius:8px;padding:16px;margin-bottom:24px;">
              <table style="width:100%;border-collapse:collapse;font-size:13px;">
                ${detailRows.map(row => `
                  <tr><td style="color:#888;padding:4px 0;">${escapeHtml(row.l)}</td><td style="font-weight:600;color:#1a1a1a;text-align:right;${row.mono ? 'font-family:monospace;font-size:12px;' : ''}">${escapeHtml(row.v)}</td></tr>
                `).join('')}
              </table>
            </div>
            ${APP_URL ? `
            <div style="text-align:center;">
              <a href="${escapeHtml(APP_URL)}" style="display:inline-block;background:#6B0E1E;color:white;padding:13px 32px;border-radius:7px;text-decoration:none;font-weight:700;font-size:15px;">
                Open App to Review →
              </a>
            </div>` : ''}
          </div>
          <div style="padding:16px 32px;background:#f9f5f5;text-align:center;font-size:11px;color:#aaa;">
            First Bank of Montana · Agricultural Financial Tools · Chester, MT
          </div>
        </div>
      </body>
      </html>
    `;

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `First Bank of Montana <${FROM_EMAIL}>`, to: [to], subject, html }),
    });
    if (!resp.ok) return reply(502, { error: 'Email send failed' });

    return reply(200, { ok: true });
  } catch (e) {
    return reply(500, { error: e.message });
  }
};
