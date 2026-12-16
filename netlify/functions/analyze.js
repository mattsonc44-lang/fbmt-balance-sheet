import https from 'https';
import { requireUser, getAuthHeader, AuthError, sanitizeMessagesBody } from '../lib/auth.js';

function callAnthropic(apiKey, body) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(body);
    const options = {
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      }
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: { error: data } });
        }
      });
    });
    req.on('error', reject);
    req.write(postData);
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

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  // ── Auth check: caller must be a signed-in, active user ─────────────────
  try {
    await requireUser(getAuthHeader(event.headers));
  } catch (e) {
    const status = e instanceof AuthError ? e.status : 500;
    return { statusCode: status, headers, body: JSON.stringify({ error: e.message }) };
  }

  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'ANTHROPIC_API_KEY not set' })
    };
  }

  try {
    const payload = JSON.parse(event.body || '{}');
    const body = sanitizeMessagesBody(payload, 'claude-sonnet-5-5', 2000);
    const result = await callAnthropic(ANTHROPIC_API_KEY, body);
    return { statusCode: result.status, headers, body: JSON.stringify(result.body) };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message })
    };
  }
};
