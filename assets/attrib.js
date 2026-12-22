/* attrib.js v20261222 (was v20261220) - zero-cost attribution (utm passthrough + GoatCounter click events).
   - Stores incoming utm_* (and ref) params in localStorage for 7 days (first-party, no cookies, no personal data).
     Also remembers a Google Ads click id (gclid) for the same 7 days, so YouTube ad clicks stay classified after navigation.
   - Adds those params (or a default page tag) to links going to chromewebstore.google.com and buy.polar.sh checkout links.
   - Counts GoatCounter events: click-cws-install, click-polar-checkout (event=true).
   - v20261220: each Chrome Web Store install click ALSO fires a source-tagged event
       click-cws-install/youtube_ads | click-cws-install/reddit_ads | click-cws-install/reddit_organic | click-cws-install/organic
     classified from the active or stored utm_source / utm_medium / utm_campaign (and gclid):
       reddit_organic : utm_source=reddit AND (utm_campaign=b3_reddit OR utm_medium=organic)
       reddit_ads  : utm_campaign=cs20_reddit_ads OR utm_medium=paid_social OR any other utm_source=reddit
       youtube_ads : utm_source=youtube OR gclid present
       organic     : everything else
   - v20261220b: loads the Google Ads tag (gtag.js AW-17717235701) on every page that includes attrib.js
     and fires the Google Ads conversion 'ConvoShelf Store Install Click' (send_to AW-17717235701/EuYZCKymjtEdEPWfnoBC)
     once per click on a ConvoShelf install link (Chrome Web Store hjlbelfgmmhiimpcppljhlgeeiblakgj,
     Edge Add-ons fhgkokbjckplpncaocdibflmklkocnj, Firefox AMO addon/convoshelf). Fire-and-forget: never delays or blocks navigation.
     Links to the WA Folders / Typed & Kept listings are not counted. */
(function () {
  'use strict';
  var KEY = 'hb_utm', GKEY = 'hb_gclid', TTL = 6048e5, NAMES = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref'];
  var host = location.hostname.replace(/^www\./, '');
  var site = host.split('.')[0];
  var saved = {}, gclid = '';
  try {
    var q = new URLSearchParams(location.search), cur = {}, n = 0;
    NAMES.forEach(function (k) { var v = q.get(k); if (v) { cur[k] = v.slice(0, 120); n++; } });
    var g = q.get('gclid');
    if (n || g) { saved = cur; try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), p: cur })); } catch (e) {} }
    else { try { var j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.t && Date.now() - j.t < TTL) saved = j.p || {}; } catch (e) {} }
    if (g) { gclid = g.slice(0, 200); try { localStorage.setItem(GKEY, JSON.stringify({ t: Date.now(), g: gclid })); } catch (e) {} }
    else { try { var gj = JSON.parse(localStorage.getItem(GKEY) || 'null'); if (gj && gj.t && Date.now() - gj.t < TTL) gclid = gj.g || ''; } catch (e) {} }
  } catch (e) { return; }
  function slug() { var s = location.pathname.replace(/\/index\.html$/, '').replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase(); return (s || 'home').slice(0, 60); }
  function kind(u) {
    if (u.hostname === 'chromewebstore.google.com' || u.hostname === 'chrome.google.com') return 'cws';
    if (u.hostname === 'buy.polar.sh' || (u.hostname === 'polar.sh' && /^\/(checkout|buy)/.test(u.pathname))) return 'polar';
    /* v20261222: ConvoShelf Edge Add-ons and Firefox AMO install links get the same UTM passthrough as Chrome Web Store links */
    if (u.hostname.replace(/^www\./, '') === 'microsoftedge.microsoft.com' && u.pathname.indexOf('/fghgkokbjckplpncaocdibflmklkocnj') !== -1) return 'edge';
    if (u.hostname.replace(/^www\./, '') === 'addons.mozilla.org' && /\/addon\/convoshelf(\/|$)/.test(u.pathname)) return 'firefox';
    return '';
  }
  function tag(a) {
    var u; try { u = new URL(a.href, location.href); } catch (e) { return ''; }
    var k = kind(u); if (!k) return '';
    if (!u.searchParams.has('utm_source')) {
      var p = Object.keys(saved).length ? saved : { utm_source: site, utm_medium: 'site', utm_campaign: slug(), utm_content: k === 'polar' ? 'checkout' : 'install' };
      Object.keys(p).forEach(function (n) { if (!u.searchParams.has(n)) u.searchParams.set(n, p[n]); });
      a.href = u.toString();
    }
    return k;
  }
  function source() {
    var so = String(saved.utm_source || '').toLowerCase(), m = String(saved.utm_medium || '').toLowerCase(), c = String(saved.utm_campaign || '').toLowerCase();
    if (c === 'cs20_reddit_ads' || m === 'paid_social') return 'reddit_ads';
    if (so === 'reddit' && (c === 'b3_reddit' || m === 'organic')) return 'reddit_organic';
    if (so === 'reddit') return 'reddit_ads';
    if (so === 'youtube' || gclid) return 'youtube_ads';
    return 'organic';
  }
  function count(name) {
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: name, title: site + ' ' + name, event: true }); } catch (e) {}
  }
  /* Google Ads conversion tag (GB-181 H2) */
  var AW_ID = 'AW-17717235701', AW_SEND_TO = 'AW-17717235701/EuYZCKymjtEdEPWfnoBC';
  function loadAdsTag() {
    try {
      window.dataLayer = window.dataLayer || [];
      if (typeof window.gtag !== 'function') { window.gtag = function () { window.dataLayer.push(arguments); }; }
      window.gtag('js', new Date());
      window.gtag('config', AW_ID);
      if (!document.querySelector('script[src*="googletagmanager.com/gtag/js?id=' + AW_ID + '"]')) {
        var t = document.createElement('script'); t.async = true;
        t.src = 'https://www.googletagmanager.com/gtag/js?id=' + AW_ID;
        (document.head || document.documentElement).appendChild(t);
      }
    } catch (e) {}
  }
  function isStoreInstall(a) {
    var u; try { u = new URL(a.href, location.href); } catch (e) { return false; }
    var h = u.hostname.replace(/^www\./, ''), p = u.pathname;
    if (h === 'chromewebstore.google.com' || h === 'chrome.google.com') return p.indexOf('/hjlbelfgmmhiimpcppljhlgeeiblakgj') !== -1;
    if (h === 'microsoftedge.microsoft.com') return p.indexOf('/fghgkokbjckplpncaocdibflmklkocnj') !== -1;
    if (h === 'addons.mozilla.org') return /\/addon\/convoshelf(\/|$)/.test(p);
    return false;
  }
  function adsConversion(ev) {
    try {
      if (ev.type === 'auxclick' ? ev.button !== 1 : (ev.button !== undefined && ev.button !== 0)) return;
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a || !isStoreInstall(a)) return;
      if (typeof window.gtag === 'function') window.gtag('event', 'conversion', { send_to: AW_SEND_TO, transport_type: 'beacon' });
    } catch (e) {}
  }
  function all() { var l = document.querySelectorAll('a[href]'); for (var i = 0; i < l.length; i++) tag(l[i]); }
  function onEvt(ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null; if (!a) return;
    var k = tag(a);
    if (k && ev.type === 'click') {
      if (k === 'cws') { count('click-cws-install'); count('click-cws-install/' + source()); }
      else if (k === 'polar') count('click-polar-checkout');
      /* edge/firefox: UTM tagging only; GoatCounter click events stay as before (data-goatcounter-click attributes) */
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();
  /* v20261222: the privacy-first export viewer (/tools/chatgpt-json-viewer/) does not load the Google Ads tag.
     GoatCounter, UTM passthrough and install-click counting are unchanged there; every other page still loads the Ads tag. */
  var noAds = /^\/tools\/chatgpt-json-viewer(\/|$)/.test(location.pathname.replace(/\/index\.html$/, '/'));
  if (!noAds) loadAdsTag();
  document.addEventListener('click', adsConversion, true);
  document.addEventListener('auxclick', adsConversion, true);
  document.addEventListener('mousedown', onEvt, true);
  document.addEventListener('touchstart', onEvt, true);
  document.addEventListener('click', onEvt, true);
})();
