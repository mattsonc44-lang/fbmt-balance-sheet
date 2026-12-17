// netlify/lib/auth.js
// Shared caller authentication for the Netlify functions.
//
// Every function used to trust a shared `x-fbmt-secret` header, but that
// secret shipped to every browser in public/config.js, so it proved nothing.
// Callers now send their Supabase session token (`Authorization: Bearer <jwt>`).
// We ask Supabase Auth to verify it, then load the caller's profile with the
// service role to check that the account is active and has an allowed role.
//
// Env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and preferably
// SUPABASE_ANON_KEY (GoTrue uses the apikey header to pick the project).

export class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function env() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || serviceRole;
  if (!url || !serviceRole) {
    throw new AuthError(500, 'Server not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY)');
  }
  return { url, serviceRole, anon };
}

// Reads the Authorization header from either a v1 event (plain object
// headers) or a v2 Request (Headers instance).
export function getAuthHeader(headers) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get('authorization') || '';
  return headers.authorization || headers.Authorization || '';
}

// Verifies the bearer token and returns { user, profile }.
// `roles` (optional) restricts which profiles.role values may call.
// Throws AuthError on any failure. There is deliberately no fallback that
// trusts an unverified token.
export async function requireUser(authHeader, { roles } = {}) {
  const { url, serviceRole, anon } = env();
  if (!authHeader || !/^Bearer\s+\S+/i.test(authHeader)) {
    throw new AuthError(401, 'Sign in required');
  }

  let user = null;
  try {
    const r = await fetch(url + '/auth/v1/user', {
      headers: { Authorization: authHeader, apikey: anon },
    });
    if (r.ok) user = await r.json();
  } catch { /* treated as unauthenticated below */ }
  if (!user || !user.id) throw new AuthError(401, 'Session is invalid or expired. Please sign in again.');

  const pr = await fetch(
    url + '/rest/v1/profiles?id=eq.' + encodeURIComponent(user.id) + '&select=id,role,is_active,email,full_name&limit=1',
    { headers: { apikey: serviceRole, Authorization: 'Bearer ' + serviceRole } }
  );
  if (!pr.ok) throw new AuthError(500, 'Profile lookup failed');
  const rows = await pr.json();
  const profile = Array.isArray(rows) ? rows[0] : null;
  if (!profile) throw new AuthError(403, 'No profile for this account');
  if (profile.is_active === false) throw new AuthError(403, 'Account is disabled');
  if (roles && !roles.includes(profile.role)) throw new AuthError(403, 'Not permitted for this account');

  return { user, profile };
}

// Escapes text for safe interpolation into HTML (emails).
export function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Limits on what the browser may ask the Anthropic proxies for, so a
// signed-in user can't pick an expensive model or unbounded output.
export const ALLOWED_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5'];
export const MAX_OUTPUT_TOKENS = 8000;
export const MAX_WEB_SEARCHES = 25;

export function pickModel(requested, fallback) {
  return ALLOWED_MODELS.includes(requested) ? requested : fallback;
}

export function capTokens(requested, fallback) {
  const n = Number(requested);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), MAX_OUTPUT_TOKENS);
}

// Builds a Messages API body from a browser payload, keeping only the
// fields the app actually uses.
export function sanitizeMessagesBody(payload, defaultModel, defaultTokens) {
  const body = {
    model: pickModel(payload.model, defaultModel),
    max_tokens: capTokens(payload.max_tokens, defaultTokens),
    messages: Array.isArray(payload.messages) ? payload.messages : [],
  };
  if (payload.system) body.system = payload.system;
  if (typeof payload.temperature === 'number') body.temperature = payload.temperature;
  // Optional lower effort: less thinking, so more of max_tokens is left
  // for the answer (thinking tokens count against it).
  if (['low', 'medium', 'high'].includes(payload.effort)) body.output_config = { effort: payload.effort };
  return body;
}
