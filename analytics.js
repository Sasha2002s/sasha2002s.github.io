(() => {
  'use strict';
  if (location.origin !== 'https://sasha2002s.github.io' || navigator.globalPrivacyControl || navigator.doNotTrack === '1' || navigator.webdriver === true) return;
  // Explicit test-only flag, persisted only for the current browser tab/session.
  try {
    const params = new URL(location.href).searchParams;
    if (params.get('analytics') === 'off') { try { sessionStorage.setItem('sasha.analytics.test','1'); } catch {} return; }
    if (sessionStorage.getItem('sasha.analytics.test') === '1') return;
  } catch {}
  const endpoint = document.currentScript?.dataset.endpoint;
  if (!endpoint || !endpoint.startsWith('https://')) return;
  let consent = '';
  try {
    if (localStorage.getItem('sasha.analytics.disabled') === '1') return;
    const saved = localStorage.getItem('sasha.analytics.consent') || '';
    if (/^\d{13}\.[0-9a-f]{32}$/i.test(saved) && Number(saved.split('.')[0]) <= Date.now() && Number(saved.split('.')[0]) > Date.now() - 30 * 86400000) consent = saved;
    else if (saved) localStorage.removeItem('sasha.analytics.consent');
  } catch { /* Private or restricted storage: use daily anonymous estimates only. */ }
  const referrer = (() => { try { return new URL(document.referrer).origin; } catch { return ''; } })();
  const campaign = {};
  try {
    const params = new URL(location.href).searchParams;
    for (const key of ['source','medium','campaign']) {
      const tag = params.get('utm_' + key);
      if (tag && /^[a-z0-9_-]{1,48}$/i.test(tag)) campaign[key] = tag.toLowerCase();
    }
  } catch {}
  function send(type, target, seconds) {
    const payload = JSON.stringify({ type, path: location.pathname, referrer, language: (navigator.language || '').split('-')[0], ...(target ? { target } : {}), ...(seconds ? { seconds } : {}), ...(type === 'pageview' && campaign.source ? { campaign } : {}), ...(type === 'pageview' && consent ? { consent } : {}) });
    fetch(endpoint, { method: 'POST', body: payload, headers: { 'Content-Type': 'text/plain' }, credentials: 'omit', keepalive: true, referrerPolicy: 'no-referrer' }).catch(() => {});
  }
  let counted = false, started = null, measuredSeconds = 0;
  function flush() {
    if (started === null) return;
    const now = Date.now(), seconds = Math.min(30, 300 - measuredSeconds, Math.floor((now - started) / 1000));
    if (seconds > 0) { send('engagement', null, seconds); measuredSeconds += seconds; started = now; }
  }
  function pageview() {
    if (document.visibilityState !== 'visible') { flush(); started = null; return; }
    if (!counted) { counted = true; send('pageview'); }
    if (started === null) started = Date.now();
  }
  pageview();
  document.addEventListener('visibilitychange', pageview);
  window.addEventListener('pagehide', () => { flush(); started = null; });
  window.addEventListener('pageshow', event => { if (event.persisted) { counted = false; started = null; measuredSeconds = 0; pageview(); } });
  if (typeof setInterval === 'function') setInterval(() => { if (document.visibilityState === 'visible') flush(); }, 15000);
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link || !event.isTrusted) return;
    let url;
    try { url = new URL(link.href); } catch { return; }
    const motionBridge = /^\/MotionBridge(?:\/|$)/.test(location.pathname);
    if (motionBridge && url.protocol === 'altstore-classic:') { send('conversion','Add to AltStore'); return; }
    if (!['https:', 'http:'].includes(url.protocol)) return;
    if (motionBridge && url.hostname === 'github.com' && /^\/Sasha2002s\/MotionBridge-Release(?:\/releases(?:\/.*)?)?\/?$/i.test(url.pathname) && !link.classList?.contains('release-version')) { send('conversion','MotionBridge download'); return; }
    if (link.hasAttribute('download') || /\.(pdf|zip|blend)$/i.test(url.pathname)) send('download', url.origin + url.pathname);
    else if (url.origin !== location.origin) send('outbound', url.origin);
  });
})();
