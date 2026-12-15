/* attrib.js v20261215 - zero-cost attribution (utm passthrough + GoatCounter click events).
   - Stores incoming utm_* (and ref) params in localStorage for 7 days (first-party, no cookies, no personal data).
   - Adds those params (or a default page tag) to links going to chromewebstore.google.com and buy.polar.sh checkout links.
   - Counts GoatCounter events: click-cws-install, click-polar-checkout (event=true). */
(function () {
  'use strict';
  var KEY = 'hb_utm', TTL = 6048e5, NAMES = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref'];
  var host = location.hostname.replace(/^www\./, '');
  var site = host.split('.')[0];
  var saved = {};
  try {
    var q = new URLSearchParams(location.search), cur = {}, n = 0;
    NAMES.forEach(function (k) { var v = q.get(k); if (v) { cur[k] = v.slice(0, 120); n++; } });
    if (n) { saved = cur; try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), p: cur })); } catch (e) {} }
    else { try { var j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.t && Date.now() - j.t < TTL) saved = j.p || {}; } catch (e) {} }
  } catch (e) { return; }
  function slug() { var s = location.pathname.replace(/\/index\.html$/, '').replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase(); return (s || 'home').slice(0, 60); }
  function kind(u) {
    if (u.hostname === 'chromewebstore.google.com' || u.hostname === 'chrome.google.com') return 'cws';
    if (u.hostname === 'buy.polar.sh' || (u.hostname === 'polar.sh' && /^\/(checkout|buy)/.test(u.pathname))) return 'polar';
    return '';
  }
  function tag(a) {
    var u; try { u = new URL(a.href, location.href); } catch (e) { return ''; }
    var k = kind(u); if (!k) return '';
    if (!u.searchParams.has('utm_source')) {
      var p = Object.keys(saved).length ? saved : { utm_source: site, utm_medium: 'site', utm_campaign: slug(), utm_content: k === 'cws' ? 'install' : 'checkout' };
      Object.keys(p).forEach(function (n) { if (!u.searchParams.has(n)) u.searchParams.set(n, p[n]); });
      a.href = u.toString();
    }
    return k;
  }
  function count(name) {
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: name, title: site + ' ' + name, event: true }); } catch (e) {}
  }
  function all() { var l = document.querySelectorAll('a[href]'); for (var i = 0; i < l.length; i++) tag(l[i]); }
  function onEvt(ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null; if (!a) return;
    var k = tag(a);
    if (k && ev.type === 'click') count(k === 'cws' ? 'click-cws-install' : 'click-polar-checkout');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();
  document.addEventListener('mousedown', onEvt, true);
  document.addEventListener('touchstart', onEvt, true);
  document.addEventListener('click', onEvt, true);
})();
