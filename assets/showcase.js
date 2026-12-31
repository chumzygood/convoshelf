(() => {
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const press = (options, selected) => options.forEach(option =>
    option.setAttribute('aria-pressed', String(option === selected)));

  const browser = /Firefox\//.test(navigator.userAgent) ? 'Firefox'
    : /Edg\//.test(navigator.userAgent) ? 'Edge' : 'Chrome';
  const store = document.querySelector('[data-store="' + browser + '"]');
  all('[data-install]').forEach(link => {
    link.href = store.href;
    link.textContent = 'Add to ' + browser;
    if (browser !== 'Chrome') link.dataset.goatcounterClick = store.dataset.goatcounterClick;
  });
  const menu = document.querySelector('.menu');
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) menu.open = false;
  });

  // Category titles supply the controls. Adding another article needs no JS change.
  const filters = document.querySelector('.filters');
  if (filters) {
    const articles = all('[data-category]');
    const buttons = articles.map(article => {
      const button = document.createElement('button');
      button.append(...article.querySelector('h3').cloneNode(true).childNodes);
      button.setAttribute('aria-controls', article.id);
      button.addEventListener('click', () => {
        show(article);
        history.replaceState(null, '', '#' + article.id);
      });
      filters.append(button);
      return button;
    });
    function show(active) {
      articles.forEach(article => article.hidden = article !== active);
      press(buttons, buttons[articles.indexOf(active)]);
    }
    function followAnchor() {
      const target = document.getElementById(location.hash.slice(1))?.closest('[data-category]');
      show(target || articles[0]);
      if (target) target.scrollIntoView();
    }
    followAnchor();
    window.addEventListener('hashchange', followAnchor);
    filters.parentElement.classList.add('interactive');
  }

  const library = document.querySelector('.library');
  if (library) {
    const folders = all('.tree button');
    const chats = all('.sample');
    const search = library.querySelector('input');
    let selected = folders[0];
    function filter() {
      const term = search.value.trim().toLowerCase();
      chats.forEach(chat => {
        const inFolder = selected === folders[0] || selected === folders[2] ||
          selected.textContent === chat.dataset.folder ||
          (selected === folders[1] && chat.querySelector('[aria-pressed=true]'));
        chat.hidden = !inFolder || !chat.textContent.toLowerCase().includes(term);
      });
      library.querySelector('[role=status]').hidden = chats.some(chat => !chat.hidden);
    }
    folders.forEach(folder => folder.addEventListener('click', () => {
      selected = folder;
      press(folders, folder);
      filter();
    }));
    all('.sample button').forEach(button => button.addEventListener('click', () => {
      button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
      filter();
    }));
    search.addEventListener('input', filter);
  }

  // A narrated replacement can be dropped in at the existing MP4 path or mapped
  // here by slot. Use a matching VTT for new narration, never the old timings.
  const replacements = {};
  const demos =
{
  "overview": [
    "Product tour",
    "File a chat, search the library and export a copy."
  ],
  "handoff": [
    "Cross-AI Handoff",
    "Build a context pack to review in another AI."
  ],
  "roundtable": [
    "Multi-AI Roundtable",
    "Compare perspectives in your signed-in tabs."
  ],
  "search": [
    "Local search",
    "Find a phrase in your saved conversations."
  ],
  "prompts": [
    "Prompt library",
    "Insert a saved prompt and review the draft."
  ],
  "folders": [
    "Folders",
    "Keep related chats together across AI sites."
  ],
  "export": [
    "Export",
    "Take a copy of a conversation."
  ]
};
  const video = document.querySelector('video[data-video-slot]');
  if (!video) return;
  const choices = all('.playlist button');
  // The posters include text along the bottom, underneath native controls.
  // Keep the HTML controls as the fallback when JavaScript is unavailable.
  const play = document.createElement('button');
  play.className = 'demo-play';
  play.type = 'button';
  video.before(play);
  function showPlayButton() {
    video.controls = false;
    play.setAttribute('aria-label', 'Play ' + video.getAttribute('aria-label'));
    play.hidden = false;
  }
  showPlayButton();
  play.addEventListener('click', () => {
    video.play().catch(error => {
      if (error.name !== 'AbortError') showControls();
    });
  });
  function showControls() {
    video.controls = true;
    if (document.activeElement === play) video.focus();
    play.hidden = true;
  }
  video.addEventListener('playing', showControls);
  function checkOpeningFrame() {
    if (video.paused && video.currentTime < 1) showPlayButton();
  }
  video.addEventListener('pause', checkOpeningFrame);
  video.addEventListener('seeked', checkOpeningFrame);

  function load(button) {
    const slot = button.dataset.videoSlot;
    const [name, caption] = demos[slot];
    const base = {overview: '/demo', roundtable: '/assets/video/roundtable-demo-loop'}[slot]
      || '/features/media/' + slot;
    const feature = base.startsWith('/features/');
    const replacement = replacements[slot];
    video.pause();
    video.replaceChildren();
    video.poster = replacement?.poster || base.replace('-loop', '') + (feature ? '' : '-poster') + '.jpg';
    function source(src, type) {
      video.append(Object.assign(document.createElement('source'), {src, type}));
    }
    source(replacement?.src || base + '.mp4', 'video/mp4');
    if (!replacement) source('/assets/video/' + base.split('/').pop() + '.webm', 'video/webm');
    const track = replacement ? replacement.track : feature && base + '.vtt';
    if (track) video.append(Object.assign(document.createElement('track'),
      {src: track, kind: 'captions', srclang: 'en', label: 'English'}));
    video.dataset.videoSlot = slot;
    video.setAttribute('aria-label', name);
    video.nextElementSibling.textContent = caption;
    press(choices, button);
    showPlayButton();
    video.load();
  }
  choices.forEach(button => button.addEventListener('click', () => load(button)));
})();
