import https from 'https';
import { requireUser, getAuthHeader, AuthError } from '../lib/auth.js';

const ROLES = ['lender', 'ca', 'admin'];
// Profile fields an admin may change through update_profile.
const UPDATABLE_FIELDS = ['full_name', 'email', 'role', 'is_active', 'features'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isOk = (r) => r && r.status >= 200 && r.status < 300;
const errMsg = (r, fallback) => (r && r.body && (r.body.msg || r.body.message || r.body.error_description || r.body.error)) || fallback;

function supaRequest(path, method, body, serviceKey) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : '';
    const options = {
      hostname: new URL(process.env.SUPABASE_URL).hostname,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        'apikey': serviceKey,
        'Authorization': 'Bearer ' + serviceKey,
        ...(postData && { 'Content-Length': Buffer.byteLength(postData) })
      }
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

export const handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  // Only signed-in, active admins may manage users.
  try {
    await requireUser(getAuthHeader(event.headers), { roles: ['admin'] });
  } catch (e) {
    const status = e instanceof AuthError ? e.status : 500;
    return { statusCode: status, headers, body: JSON.stringify({ error: e.message }) };
  }
  const bad = (message) => ({ statusCode: 400, headers, body: JSON.stringify({ error: message }) });

  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SERVICE_KEY) return { statusCode: 500, headers, body: JSON.stringify({ error: 'Service key not configured' }) };

  try {
    const { action, ...params } = JSON.parse(event.body || '{}');

    if ((action === 'reset_password' || action === 'update_profile') && !UUID_RE.test(String(params.userId || ''))) {
      return bad('Invalid userId');
    }

    if (action === 'create_user') {
      if (!ROLES.includes(params.role)) return bad('Invalid role');
      if (!params.email || !params.password) return bad('Email and password are required');
      // Create auth user
      const authResult = await supaRequest('/auth/v1/admin/users', 'POST', {
        email: params.email,
        password: params.password,
        email_confirm: true
      }, SERVICE_KEY);
      if (authResult.status !== 200 && authResult.status !== 201) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: authResult.body?.msg || authResult.body?.message || 'Failed to create user' }) };
      }
      const userId = authResult.body.id;
      // Insert profile
      const profResult = await supaRequest('/rest/v1/profiles', 'POST', {
        id: userId,
        full_name: params.fullName,
        email: params.email,
        role: params.role,
        bank_name: 'First Bank of Montana',
        is_active: true,
        force_password_change: true
      }, SERVICE_KEY);
      // A profiles-insert trigger may already have created the row (409); the
      // client then patches it. Any other failure is reported.
      if (!isOk(profResult) && profResult.status !== 409) {
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'User created, but profile insert failed: ' + errMsg(profResult, profResult.status) }) };
      }
      return { statusCode: 200, headers, body: JSON.stringify({ success: true, userId }) };
    }

    if (action === 'reset_password') {
      if (!params.password) return bad('Password is required');
      const pw = await supaRequest(`/auth/v1/admin/users/${params.userId}`, 'PUT', {
        password: params.password
      }, SERVICE_KEY);
      if (!isOk(pw)) return { statusCode: 400, headers, body: JSON.stringify({ error: errMsg(pw, 'Password reset failed') }) };
      await supaRequest(`/rest/v1/profiles?id=eq.${params.userId}`, 'PATCH', {
        force_password_change: true
      }, SERVICE_KEY);
      return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
    }

    if (action === 'update_profile') {
      const updates = {};
      for (const k of UPDATABLE_FIELDS) {
        if (params.updates && Object.prototype.hasOwnProperty.call(params.updates, k)) updates[k] = params.updates[k];
      }
      if (!Object.keys(updates).length) return bad('No updatable fields supplied');
      if ('role' in updates && !ROLES.includes(updates.role)) return bad('Invalid role');
      const up = await supaRequest(`/rest/v1/profiles?id=eq.${params.userId}`, 'PATCH', updates, SERVICE_KEY);
      if (!isOk(up)) return { statusCode: 400, headers, body: JSON.stringify({ error: errMsg(up, 'Profile update failed') }) };
      return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
    }

    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Unknown action' }) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
