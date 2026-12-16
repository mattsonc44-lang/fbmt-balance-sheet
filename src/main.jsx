import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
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

const updateSW = registerSW({
  onNeedRefresh() { showUpdateBanner(() => updateSW(true)); },
  onOfflineReady() {},
  // Long-open tabs: check for a new version every hour so the banner appears
  // without the user having to reload.
  onRegisteredSW(_url, registration) {
    if (registration) setInterval(() => { registration.update().catch(() => {}); }, 60 * 60 * 1000);
  },
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
