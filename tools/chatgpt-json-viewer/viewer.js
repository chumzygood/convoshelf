/* ConvoShelf conversations.json viewer. Everything runs in this browser tab.
   No upload, no network request with file contents, no login. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var state = { convs: [], current: -1, query: '', source: '' };

  /* ---------- ZIP reading (stored + deflate), local only ---------- */
  function u16(v, o) { return v.getUint16(o, true); }
  function u32(v, o) { return v.getUint32(o, true); }
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot unpack ZIP files. Unzip the export and open conversations.json instead.');
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function readZip(buf) {
    var v = new DataView(buf), bytes = new Uint8Array(buf), n = bytes.length;
    var eocd = -1;
    for (var i = n - 22; i >= Math.max(0, n - 65557); i--) { if (u32(v, i) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('This ZIP file could not be read (no end record).');
    var count = u16(v, eocd + 10), cd = u32(v, eocd + 16);
    if (count === 0xffff || cd === 0xffffffff) throw new Error('ZIP64 archives are not supported. Unzip the export and open conversations.json instead.');
    var entries = [], p = cd, dec = new TextDecoder();
    for (var k = 0; k < count; k++) {
      if (u32(v, p) !== 0x02014b50) break;
      var method = u16(v, p + 10), flags = u16(v, p + 8), csize = u32(v, p + 20), usize = u32(v, p + 24);
      var nl = u16(v, p + 28), xl = u16(v, p + 30), cl = u16(v, p + 32), lho = u32(v, p + 42);
      var name = dec.decode(bytes.subarray(p + 46, p + 46 + nl));
      entries.push({ name: name, method: method, flags: flags, csize: csize, usize: usize, lho: lho });
      p += 46 + nl + xl + cl;
    }
    var wanted = entries.filter(function (e) {
      var base = e.name.split('/').pop().toLowerCase();
      return /\.json$/.test(base) && !/(^|\/)__macosx\//i.test(e.name) &&
        (/^conversations/.test(base) || /^(chat|claude)/.test(base));
    });
    if (!wanted.length) {
      var names = entries.map(function (e) { return e.name; }).filter(function (x) { return !/\/$/.test(x); }).slice(0, 12);
      throw new Error('No conversations JSON file was found in this ZIP. Files inside: ' + (names.join(', ') || 'none') + '.');
    }
    var out = [];
    for (var w = 0; w < wanted.length; w++) {
      var e = wanted[w];
      if (e.flags & 1) throw new Error('This ZIP is password-protected.');
      var lh = e.lho;
      if (u32(v, lh) !== 0x04034b50) throw new Error('Damaged ZIP entry: ' + e.name);
      var start = lh + 30 + u16(v, lh + 26) + u16(v, lh + 28);
      var data = bytes.subarray(start, start + e.csize);
      var raw;
      if (e.method === 0) raw = data;
      else if (e.method === 8) raw = await inflateRaw(data);
      else throw new Error('Unsupported ZIP compression in ' + e.name + '. Unzip it and open the JSON file instead.');
      out.push({ name: e.name, text: dec.decode(raw) });
    }
    return out;
  }

  /* ---------- Normalizing ChatGPT and Claude exports ---------- */
  function toDate(x) {
    if (x == null || x === '') return null;
    var d;
    if (typeof x === 'number') d = new Date(x > 1e12 ? x : x * 1000);
    else d = new Date(x);
    return isNaN(d.getTime()) ? null : d;
  }
  function fmtDate(d) {
    if (!d) return '';
    try { return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return d.toISOString(); }
  }
  function partText(part) {
    if (part == null) return '';
    if (typeof part === 'string') return part;
    if (typeof part !== 'object') return String(part);
    if (part.content_type === 'image_asset_pointer' || part.asset_pointer) return '[image' + (part.asset_pointer ? ': ' + String(part.asset_pointer).split('/').pop() : '') + ']';
    if (typeof part.text === 'string') return part.text;
    if (part.content_type === 'audio_transcription' && part.text) return part.text;
    return '';
  }
  function chatgptMessages(c) {
    var map = c.mapping || {}, chain = [], seen = {}, id = c.current_node;
    if (id && map[id]) {
      while (id && map[id] && !seen[id]) { seen[id] = 1; chain.push(map[id]); id = map[id].parent; }
      chain.reverse();
    } else {
      chain = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
        var ta = a.message && a.message.create_time || 0, tb = b.message && b.message.create_time || 0; return ta - tb;
      });
    }
    var msgs = [];
    chain.forEach(function (node) {
      var m = node && node.message; if (!m) return;
      var role = (m.author && m.author.role) || 'unknown';
      var meta = m.metadata || {};
      if (meta.is_visually_hidden_from_conversation) return;
      var ct = m.content || {}, text = '';
      if (Array.isArray(ct.parts)) text = ct.parts.map(partText).filter(Boolean).join('\n');
      else if (typeof ct.text === 'string') text = ct.text;
      else if (typeof ct.result === 'string') text = ct.result;
      if (ct.content_type === 'thoughts' && Array.isArray(ct.thoughts)) text = ct.thoughts.map(function (t) { return t.content || t.summary || ''; }).filter(Boolean).join('\n');
      if (!text && ct.content_type === 'user_editable_context') return;
      if (!text.trim()) return;
      if (role === 'system' && !text.trim()) return;
      msgs.push({ role: role, text: text, time: toDate(m.create_time), model: meta.model_slug || '' });
    });
    return msgs;
  }
  function claudeText(m) {
    if (typeof m.text === 'string' && m.text.trim()) return m.text;
    if (Array.isArray(m.content)) {
      return m.content.map(function (b) {
        if (!b) return '';
        if (typeof b === 'string') return b;
        if (b.type === 'text') return b.text || '';
        if (b.type === 'thinking') return b.thinking ? '[thinking] ' + b.thinking : '';
        if (b.type === 'tool_use') return '[tool use: ' + (b.name || 'tool') + ']';
        if (b.type === 'tool_result') {
          if (typeof b.content === 'string') return b.content;
          if (Array.isArray(b.content)) return b.content.map(function (x) { return x && x.text || ''; }).filter(Boolean).join('\n');
          return '';
        }
        return b.text || '';
      }).filter(Boolean).join('\n\n');
    }
    return typeof m.text === 'string' ? m.text : '';
  }
  function claudeMessages(c) {
    return (c.chat_messages || []).map(function (m) {
      var sender = m.sender || m.role || 'unknown';
      var role = sender === 'human' ? 'user' : sender;
      var text = claudeText(m);
      var att = [].concat(m.attachments || [], m.files || []).map(function (a) { return a && (a.file_name || a.name); }).filter(Boolean);
      if (att.length) text += (text ? '\n\n' : '') + att.map(function (n) { return '[attachment: ' + n + ']'; }).join('\n');
      return { role: role, text: text, time: toDate(m.created_at), model: '' };
    }).filter(function (m) { return m.text && m.text.trim(); });
  }
  function normalize(list, fileLabel) {
    var out = [];
    list.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var conv = null;
      if (c.mapping && typeof c.mapping === 'object') {
        conv = { source: 'ChatGPT', title: c.title || 'Untitled chat', created: toDate(c.create_time), updated: toDate(c.update_time), messages: chatgptMessages(c) };
      } else if (Array.isArray(c.chat_messages)) {
        conv = { source: 'Claude', title: c.name || c.title || 'Untitled chat', created: toDate(c.created_at), updated: toDate(c.updated_at), messages: claudeMessages(c) };
      } else if (Array.isArray(c.messages)) {
        conv = { source: c.chat_messages ? 'Claude' : 'Export', title: c.title || c.name || 'Untitled chat', created: toDate(c.create_time || c.created_at), updated: toDate(c.update_time || c.updated_at),
          messages: c.messages.map(function (m) { return { role: m.role || m.sender || 'unknown', text: typeof m.content === 'string' ? m.content : claudeText(m), time: toDate(m.create_time || m.created_at), model: '' }; }).filter(function (m) { return m.text; }) };
      }
      if (conv) { conv.file = fileLabel || ''; conv.search = (conv.title + '\n' + conv.messages.map(function (m) { return m.text; }).join('\n')).toLowerCase(); out.push(conv); }
    });
    return out;
  }
  function extractList(obj) {
    if (Array.isArray(obj)) return obj;
    if (obj && typeof obj === 'object') {
      var keys = ['conversations', 'chats', 'items', 'data'];
      for (var i = 0; i < keys.length; i++) if (Array.isArray(obj[keys[i]])) return obj[keys[i]];
      if (obj.mapping || obj.chat_messages) return [obj];
    }
    return null;
  }
  async function parseFiles(files) {
    var convs = [], notes = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i], buf = await f.arrayBuffer(), head = new Uint8Array(buf.slice(0, 4));
      if (head[0] === 0x50 && head[1] === 0x4b) {
        var inner = await readZip(buf);
        inner.forEach(function (x) {
          var list = extractList(JSON.parse(x.text));
          if (!list) { notes.push(x.name + ': not a conversation list'); return; }
          convs = convs.concat(normalize(list, f.name + ' / ' + x.name));
        });
      } else {
        var text = new TextDecoder().decode(buf).replace(/^\uFEFF/, '');
        var obj;
        try { obj = JSON.parse(text); } catch (e) { throw new Error(f.name + ' is not valid JSON.'); }
        var list2 = extractList(obj);
        if (!list2) throw new Error(f.name + ' does not look like a ChatGPT or Claude conversations export.');
        convs = convs.concat(normalize(list2, f.name));
      }
    }
    if (!convs.length) throw new Error('No conversations were found in ' + (files.length > 1 ? 'these files.' : 'this file.'));
    convs.sort(function (a, b) { return (b.updated || b.created || 0) - (a.updated || a.created || 0); });
    return { convs: convs, notes: notes };
  }

  /* ---------- Markdown ---------- */
  function roleName(r) { return r === 'user' ? 'You' : r === 'assistant' ? 'Assistant' : r === 'system' ? 'System' : r === 'tool' ? 'Tool' : r.charAt(0).toUpperCase() + r.slice(1); }
  function convMarkdown(c) {
    var lines = ['# ' + c.title, ''];
    lines.push('- Source: ' + c.source + ' export');
    if (c.created) lines.push('- Created: ' + c.created.toISOString());
    if (c.updated) lines.push('- Updated: ' + c.updated.toISOString());
    lines.push('- Messages: ' + c.messages.length, '');
    c.messages.forEach(function (m) {
      lines.push('## ' + roleName(m.role) + (m.time ? ' · ' + m.time.toISOString() : ''), '', m.text.trim(), '');
    });
    return lines.join('\n');
  }
  function safeName(s) { return (s || 'conversation').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'conversation'; }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    count('tool-json-viewer-export');
  }

  /* ---------- UI ---------- */
  function count(name) { try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: name, title: 'ConvoShelf ' + name, event: true }); } catch (e) {} }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function setStatus(msg, kind) { var s = $('jv-status'); s.textContent = msg || ''; s.className = 'jv-status' + (kind ? ' ' + kind : ''); s.hidden = !msg; }

  function highlight(container, text, q) {
    container.textContent = '';
    if (!q) { container.textContent = text; return 0; }
    var low = text.toLowerCase(), i = 0, n = 0, j;
    while ((j = low.indexOf(q, i)) !== -1) {
      if (j > i) container.appendChild(document.createTextNode(text.slice(i, j)));
      var mk = el('mark', null, text.slice(j, j + q.length)); container.appendChild(mk);
      i = j + q.length; n++;
      if (n > 5000) break;
    }
    if (i < text.length) container.appendChild(document.createTextNode(text.slice(i)));
    return n;
  }
  function snippet(c, q) {
    if (!q) { var first = c.messages.find(function (m) { return m.role === 'user'; }) || c.messages[0]; return first ? first.text.slice(0, 140) : ''; }
    for (var i = 0; i < c.messages.length; i++) {
      var t = c.messages[i].text, j = t.toLowerCase().indexOf(q);
      if (j !== -1) return (j > 50 ? '…' : '') + t.slice(Math.max(0, j - 50), j + 90);
    }
    return '';
  }
  function renderList() {
    var list = $('jv-list'), q = state.query;
    list.textContent = '';
    var shown = 0;
    state.convs.forEach(function (c, idx) {
      if (q && c.search.indexOf(q) === -1) return;
      shown++;
      var li = el('li');
      var b = el('button', 'jv-item' + (idx === state.current ? ' active' : ''));
      b.type = 'button'; b.setAttribute('data-idx', idx);
      if (idx === state.current) b.setAttribute('aria-current', 'true');
      var t = el('span', 'jv-item-title'); highlight(t, c.title, q);
      var meta = el('span', 'jv-item-meta', c.source + ' · ' + c.messages.length + ' message' + (c.messages.length === 1 ? '' : 's') + ((c.updated || c.created) ? ' · ' + fmtDate(c.updated || c.created) : ''));
      var sn = el('span', 'jv-item-snippet'); highlight(sn, snippet(c, q), q);
      b.appendChild(t); b.appendChild(meta); b.appendChild(sn);
      b.addEventListener('click', function () { openConv(idx); });
      li.appendChild(b); list.appendChild(li);
    });
    $('jv-count').textContent = shown + ' of ' + state.convs.length + ' conversation' + (state.convs.length === 1 ? '' : 's') + (q ? ' match' : '');
    if (!shown) list.appendChild(el('li', 'jv-empty', 'No conversations match this search.'));
  }
  function openConv(idx) {
    state.current = idx;
    var c = state.convs[idx], q = state.query;
    var pane = $('jv-thread'); pane.textContent = '';
    var h = el('h2', 'jv-thread-title'); highlight(h, c.title, q); pane.appendChild(h);
    pane.appendChild(el('p', 'jv-thread-meta muted', c.source + ' export' + (c.created ? ' · Created ' + fmtDate(c.created) : '') + (c.updated ? ' · Updated ' + fmtDate(c.updated) : '') + ' · ' + c.messages.length + ' messages'));
    var bar = el('div', 'jv-actions');
    var dl = el('button', 'button', 'Download this chat as Markdown'); dl.type = 'button';
    dl.addEventListener('click', function () { download(safeName(c.title) + '.md', convMarkdown(c)); });
    var cp = el('button', 'jv-secondary', 'Copy as Markdown'); cp.type = 'button';
    cp.addEventListener('click', function () {
      var md = convMarkdown(c);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(md).then(function () { cp.textContent = 'Copied'; setTimeout(function () { cp.textContent = 'Copy as Markdown'; }, 1500); }, function () { cp.textContent = 'Copy failed'; });
    });
    bar.appendChild(dl); bar.appendChild(cp); pane.appendChild(bar);
    var firstMark = null;
    c.messages.forEach(function (m) {
      var art = el('article', 'jv-msg jv-role-' + (m.role === 'user' || m.role === 'assistant' ? m.role : 'other'));
      var hd = el('header', 'jv-msg-head');
      hd.appendChild(el('strong', null, roleName(m.role)));
      if (m.time) { var tm = el('time', 'muted', fmtDate(m.time)); tm.dateTime = m.time.toISOString(); hd.appendChild(tm); }
      art.appendChild(hd);
      var body = el('div', 'jv-msg-body');
      var n = highlight(body, m.text, q);
      if (n && !firstMark) firstMark = body.querySelector('mark');
      art.appendChild(body); pane.appendChild(art);
    });
    renderList();
    $('jv-app').classList.add('has-open');
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    if (firstMark && firstMark.scrollIntoView) firstMark.scrollIntoView({ block: 'center' });
    else if (window.innerWidth < 800) { var bk = $('jv-back'); (bk && bk.offsetParent !== null ? bk : pane).scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); }
  }
  function showApp(result, label) {
    state.convs = result.convs; state.current = -1; state.query = '';
    $('jv-search').value = '';
    $('jv-app').hidden = false; $('jv-cta').hidden = false;
    $('jv-thread').textContent = '';
    $('jv-thread').appendChild(el('p', 'jv-placeholder muted', 'Choose a conversation on the left to read it.'));
    $('jv-app').classList.remove('has-open');
    var srcs = {}; state.convs.forEach(function (c) { srcs[c.source] = (srcs[c.source] || 0) + 1; });
    var msgs = state.convs.reduce(function (a, c) { return a + c.messages.length; }, 0);
    $('jv-summary').textContent = label + ': ' + state.convs.length + ' conversations, ' + msgs + ' messages (' + Object.keys(srcs).map(function (k) { return srcs[k] + ' ' + k; }).join(', ') + ').';
    renderList();
    setStatus(result.notes.length ? result.notes.join(' ') : '', 'warn');
    count('tool-json-viewer-loaded');
    $('jv-app').scrollIntoView({ block: 'start' });
  }
  async function handleFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    setStatus('Reading ' + files.map(function (f) { return f.name; }).join(', ') + ' on this device…');
    try {
      var result = await parseFiles(files);
      showApp(result, files.map(function (f) { return f.name; }).join(', '));
    } catch (e) {
      setStatus((e && e.message) || 'This file could not be read.', 'error');
      count('json-viewer-error');
    }
  }
  function init() {
    var drop = $('jv-drop'), input = $('jv-file');
    input.addEventListener('change', function () { handleFiles(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { if (e.dataTransfer) handleFiles(e.dataTransfer.files); });
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) { e.preventDefault(); });
    var t;
    $('jv-search').addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { state.query = $('jv-search').value.trim().toLowerCase(); renderList(); if (state.query) count('json-viewer-search'); }, 120); });
    $('jv-export-all').addEventListener('click', function () {
      var q = state.query;
      var cs = state.convs.filter(function (c) { return !q || c.search.indexOf(q) !== -1; });
      var md = cs.map(convMarkdown).join('\n\n---\n\n');
      download((q ? 'conversations-matching-' + safeName(q) : 'conversations') + '.md', md);
    });
    $('jv-back').addEventListener('click', function () {
      $('jv-app').classList.remove('has-open');
      var b = $('jv-list').querySelector('.jv-item[data-idx="' + state.current + '"]');
      if (b) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' }); }
    });
    $('jv-reset').addEventListener('click', function () { state.convs = []; state.current = -1; $('jv-app').hidden = true; $('jv-cta').hidden = true; setStatus(''); window.scrollTo(0, 0); });
    window.__jvTest = { parseFiles: parseFiles, convMarkdown: convMarkdown, readZip: readZip };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
