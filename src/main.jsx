import React from 'react'
import ReactDOM from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'

// App updates: when a new version is deployed, it is downloaded in the
// background but NOT applied until the user clicks "Update" in the banner
// below, so an update can never reload the page while someone is editing.
// (Opening a new tab or reloading normally already gets the latest version.)
function showUpdateBanner(onUpdate) {
  if (document.getElementById('fbmt-update-banner')) return;
  const bar = document.createElement('div');
  bar.id = 'fbmt-update-banner';
  bar.setAttribute('role', 'status');
  bar.style.cssText = [
    'position:fixed', 'left:50%', 'bottom:16px', 'transform:translateX(-50%)',
    'z-index:2147483647', 'display:flex', 'align-items:center', 'gap:12px',
    'background:#6B0E1E', 'color:#fff', 'padding:10px 14px', 'border-radius:8px',
    'box-shadow:0 4px 16px rgba(0,0,0,.25)', 'font:14px system-ui,sans-serif',
    'max-width:calc(100vw - 32px)',
  ].join(';');

  const msg = document.createElement('span');
  msg.textContent = 'A new version is available. Save your work, then update.';

  const btn = (label, primary) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = primary
      ? 'background:#fff;color:#6B0E1E;border:0;border-radius:5px;padding:6px 12px;font-weight:700;cursor:pointer'
      : 'background:transparent;color:#fff;border:1px solid rgba(255,255,255,.5);border-radius:5px;padding:6px 10px;cursor:pointer';
    return b;
  };
  const update = btn('Update', true);
  update.onclick = () => { update.disabled = true; update.textContent = 'Updating…'; onUpdate(); };
  const later = btn('Later', false);
  later.onclick = () => bar.remove();

  bar.append(msg, update, later);
  document.body.appendChild(bar);
}


// Customer share links load only the customer forms; everyone else loads the
// lender app. Each is its own download, so a customer's phone never fetches
// the lender app and lenders never fetch the customer forms. The test is the
// same one the lender app used to make before showing a customer form.
const search = new URLSearchParams(window.location.search);
const isCustomerLink = !!(search.get('id') || search.get('bs') || search.get('budget'));

// The offline/update service worker is for lenders. On a customer link it
// would download the whole lender app in the background for nothing.
if (!isCustomerLink) {
  const updateSW = registerSW({
    onNeedRefresh() { showUpdateBanner(() => updateSW(true)); },
    onOfflineReady() {},
    // Long-open tabs: check for a new version every hour so the banner appears
    // without the user having to reload.
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => { registration.update().catch(() => {}); }, 60 * 60 * 1000);
    },
  })
}
const root = ReactDOM.createRoot(document.getElementById('root'));

// Two separate import() calls on purpose: written as one expression, the
// build preloads the lender app for customers too.
const loadRoot = isCustomerLink
  ? () => import('./CustomerForms.jsx')
  : () => import('./App.jsx');

loadRoot()
  .then(({ default: Root }) => {
    root.render(
      <React.StrictMode>
        <Root />
      </React.StrictMode>
    );
  })
  .catch((err) => {
    // Usually a dropped connection, or a tab left open across a new deploy.
    console.error('App failed to load:', err);
    const box = document.getElementById('root');
    box.innerHTML = '';
    const msg = document.createElement('div');
    msg.style.cssText = 'padding:40px 24px;font:16px system-ui,sans-serif;color:#374151;text-align:center';
    msg.textContent = 'The page could not finish loading. Check your internet connection and reload the page.';
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = 'Reload';
    again.style.cssText = 'margin-top:16px;background:#6B0E1E;color:#fff;border:0;border-radius:6px;padding:10px 20px;font-size:15px;cursor:pointer';
    again.onclick = () => window.location.reload();
    msg.append(document.createElement('br'), again);
    box.appendChild(msg);
  });
