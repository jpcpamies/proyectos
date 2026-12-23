// Proyectos web app · core: native bridge, saved settings and small helpers.
// Everything hangs from the global `PR`.
(function () {
  const PR = (window.PR = {});

  // ---------- helpers ----------

  /** Tiny element builder: h('div.row', {onclick}, child, …). */
  PR.h = function h(spec, props, ...kids) {
    const [tag, ...classes] = spec.split('.');
    const el = document.createElement(tag || 'div');
    if (classes.length) el.className = classes.join(' ');
    // A number or a text in the place of the properties is the first child (0 included).
    if (props !== null && props !== undefined && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
      kids.unshift(props);
      props = null;
    }
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className += ' ' + v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = (kid) => {
      if (kid === null || kid === undefined || kid === false) return;
      if (Array.isArray(kid)) kid.forEach(add);
      else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    };
    kids.forEach(add);
    return el;
  };
  const h = PR.h;

  PR.clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  PR.uid = () => Math.random().toString(36).slice(2, 10);

  /** Lowercase, no accents: how text is compared when filtering. */
  PR.norm = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  PR.debounce = (fn, ms) => {
    let t;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
  };

  /** «tienda-de-plantas» → «Tienda de plantas». */
  PR.humanize = (slug) => {
    const s = String(slug || '').replace(/[-_]+/g, ' ').trim();
    return s ? s[0].toUpperCase() + s.slice(1) : '';
  };

  PR.plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  // ---------- dates ----------

  PR.zone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch (e) {
      return undefined;
    }
  })();

  PR.fmt = (iso, opts, zone) => {
    try {
      return new Intl.DateTimeFormat('es-ES', Object.assign({ timeZone: zone || undefined }, opts)).format(new Date(iso));
    } catch (e) {
      return '';
    }
  };
  PR.dayKey = (iso, zone) => PR.fmt(iso, { year: 'numeric', month: '2-digit', day: '2-digit' }, zone);

  /** «hace 3 h», «ayer», «hace 4 días». Empty when there is no date. */
  PR.ago = (iso) => {
    const m = (Date.now() - new Date(iso)) / 6e4;
    if (!iso || isNaN(m)) return '';
    if (m < 1) return 'ahora';
    if (m < 60) return `hace ${Math.round(m)} min`;
    const hours = m / 60;
    if (hours < 24) return `hace ${Math.round(hours)} h`;
    const d = Math.round(hours / 24);
    return d === 1 ? 'ayer' : `hace ${d} días`;
  };

  /** «Datos de las 17:17 (hace 2 h)» or «Datos del 19 dic, 17:17 (hace 4 días)». */
  PR.stamp = (iso, zone) => {
    if (!iso) return '';
    const same = PR.dayKey(iso, zone) === PR.dayKey(new Date().toISOString(), zone);
    const hour = PR.fmt(iso, { hour: '2-digit', minute: '2-digit' }, zone);
    const when = same ? 'de las ' + hour : 'del ' + PR.fmt(iso, { day: 'numeric', month: 'short' }, zone).replace('.', '') + ', ' + hour;
    return `Datos ${when} (${PR.ago(iso)})`;
  };

  // ---------- icons ----------

  /** Inline SVG icons (stroke, 20 px grid). */
  const ICONS = {
    search: '<circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.6 3.6"/>',
    plus: '<path d="M10 4v12M4 10h12"/>',
    minus: '<path d="M4 10h12"/>',
    fit: '<path d="M3.5 7.5v-4h4M16.5 7.5v-4h-4M3.5 12.5v4h4M16.5 12.5v4h-4"/>',
    dots: '<circle cx="4.5" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="10" r="1.2" fill="currentColor" stroke="none"/>',
    folder: '<path d="M2.8 6.2c0-.9.7-1.6 1.6-1.6h3.1l1.6 1.8h6.5c.9 0 1.6.7 1.6 1.6v6c0 .9-.7 1.6-1.6 1.6H4.4c-.9 0-1.6-.7-1.6-1.6z"/>',
    check: '<path d="m4.5 10.5 3.6 3.6 7.4-8"/>',
    chevron: '<path d="m7.5 5 5 5-5 5"/>',
    back: '<path d="M16 10H4.5M9 5 4 10l5 5"/>',
    close: '<path d="m5 5 10 10M15 5 5 15"/>',
    gear: '<circle cx="10" cy="10" r="2.4"/><path d="M10 2.6v2M10 15.4v2M2.6 10h2M15.4 10h2M4.8 4.8l1.4 1.4M13.8 13.8l1.4 1.4M4.8 15.2l1.4-1.4M13.8 6.2l1.4-1.4"/>',
    refresh: '<path d="M16 10a6 6 0 0 1-10.4 4.1M4 10a6 6 0 0 1 10.4-4.1"/><path d="M14.6 2.8v3.4h-3.4M5.4 17.2v-3.4h3.4"/>',
    external: '<path d="M8 5H5.5c-.8 0-1.5.7-1.5 1.5v8c0 .8.7 1.5 1.5 1.5h8c.8 0 1.5-.7 1.5-1.5V12M11 4h5v5M16 4l-7 7"/>',
    copy: '<rect x="7" y="7" width="9.5" height="9.5" rx="2"/><path d="M4.5 13V5.5c0-.6.4-1 1-1H13"/>',
    spark: '<path d="M10 3.2 11.5 8l4.8 1.5-4.8 1.5L10 15.8 8.5 11 3.7 9.5 8.5 8z"/>',
    warn: '<path d="M10 3.5 17.2 16H2.8z"/><path d="M10 8.4v3.6M10 14.1v.2"/>',
    doc: '<path d="M5.5 2.8h6l3.5 3.5v9.9c0 .6-.4 1-1 1h-8.5c-.6 0-1-.4-1-1V3.8c0-.6.4-1 1-1z"/><path d="M11.3 2.9v3.6h3.6"/>',
    arrowUp: '<path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9"/>',
    arrowDown: '<path d="M10 4.5v11M5.5 11 10 15.5 14.5 11"/>',
    sidebar: '<rect x="2.8" y="4" width="14.4" height="12" rx="2.6"/><path d="M7.6 4.2v11.6"/>',
    grid: '<rect x="3.2" y="3.2" width="5.6" height="5.6" rx="1.4"/><rect x="11.2" y="3.2" width="5.6" height="5.6" rx="1.4"/><rect x="3.2" y="11.2" width="5.6" height="5.6" rx="1.4"/><rect x="11.2" y="11.2" width="5.6" height="5.6" rx="1.4"/>',
    pencil: '<path d="m4 16 .8-3.4 8.8-8.8a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2l-8.8 8.8z"/>',
    branch: '<circle cx="6" cy="5" r="1.8"/><circle cx="6" cy="15" r="1.8"/><circle cx="14" cy="7.5" r="1.8"/><path d="M6 6.8v6.4M14 9.3c0 2.6-2.6 3-5 3.4"/>',
    diagram: '<rect x="3" y="3.5" width="5.5" height="4.5" rx="1.2"/><rect x="11.5" y="12" width="5.5" height="4.5" rx="1.2"/><path d="M5.8 8v3.2c0 .9.7 1.6 1.6 1.6h4"/>',
    chart: '<path d="M4.5 16v-5.5M10 16V4.5M15.5 16V8"/>',
    // The four states of a project's work.
    bell: '<path d="M5.2 14.2V9.3a4.8 4.8 0 0 1 9.6 0v4.9l1.4 1.4H3.8z"/><path d="M8.4 16.6a1.7 1.7 0 0 0 3.2 0"/>',
    eye: '<path d="M2.6 10S5.4 4.9 10 4.9 17.4 10 17.4 10 14.6 15.1 10 15.1 2.6 10 2.6 10z"/><circle cx="10" cy="10" r="2.3"/>',
    run: '<path d="M10 3.2v2.6M10 14.2v2.6M3.2 10h2.6M14.2 10h2.6M5.2 5.2 7 7M13 13l1.8 1.8M5.2 14.8 7 13M13 7l1.8-1.8"/>',
    done: '<circle cx="10" cy="10" r="7"/><path d="m6.8 10.3 2.2 2.2 4.3-4.7"/>',
  };
  PR.icon = (name, size = 18) =>
    h('span.ic', {
      html: `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`,
    });

  /** The mark of the app: a small rocket in the lilac → blue of the icon. */
  PR.rocket = (size = 24) =>
    h('span.ic', {
      html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none">
        <defs><linearGradient id="rk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C3A8FF"/><stop offset=".5" stop-color="#6F86F9"/><stop offset="1" stop-color="#3328F4"/></linearGradient></defs>
        <path d="M20.6 3.4c-4.300-.5-8 1-10.700 4.400l-3.300.5c-.5.1-.9.4-1.100.8L4.100 12l3.500.4 4 4 .4 3.500 2.900-1.400c.4-.2.7-.6.8-1.100l.5-3.300c3.400-2.700 4.900-6.400 4.400-10.700z" fill="url(#rk)"/>
        <circle cx="14.700" cy="9.300" r="1.900" fill="#F4F6FF"/>
        <path d="M6.800 15.200c-1.500.5-2.400 1.900-2.800 4.800 2.900-.4 4.300-1.300 4.800-2.800z" fill="#C3A8FF"/>
      </svg>`,
    });

  /** A path as people write it: «~/Documents/GitHub/app» instead of the full route to the home folder. */
  PR.shortPath = (p) => (PR.info && PR.info.home && String(p).startsWith(PR.info.home + '/') ? '~' + String(p).slice(PR.info.home.length) : p);

  /** Only addresses the app may open: web pages, and Claude's own. */
  PR.safeUrl = (u) => (/^(https:\/\/|claude:\/\/)/.test(u || '') ? u : '');

  // ---------- native bridge ----------

  const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.native;
  const listeners = {};
  PR.native = {
    available: !!handler,
    /** Ask the shell for something. Rejects with a Spanish message when it fails. */
    async call(cmd, args) {
      if (handler) return handler.postMessage(Object.assign({ cmd }, args || {}));
      if (PR.mock) return PR.mock.call(cmd, args || {});
      throw new Error('Sin conexión con la app.');
    },
    on(type, fn) {
      (listeners[type] = listeners[type] || []).push(fn);
      return () => (listeners[type] = listeners[type].filter((f) => f !== fn));
    },
    emit(message) {
      (listeners[message.type] || []).slice().forEach((fn) => fn(message));
    },
  };
  window.PRNative = PR.native;

  // ---------- saved settings ----------

  PR.DEFAULTS = {
    projects: [], // {id, name, folder, repo?, added}
    model: 'claude-sonnet-5-6',
    sideHidden: false,
    threadsIn: 'browser', // 'browser' | 'app': where the links to Claude's threads open
    homeMode: 'cards', // 'cards' | 'diagrams'
    tabs: {}, // project id → 'doc' | 'dia'
    diagram: {}, // project id (or 'all') → the diagram last looked at
    last: null, // the project that was open
  };
  PR.state = JSON.parse(JSON.stringify(PR.DEFAULTS));

  PR.loadState = async () => {
    try {
      const raw = await PR.native.call('state.load');
      if (raw) {
        const saved = JSON.parse(raw);
        PR.state = Object.assign({}, JSON.parse(JSON.stringify(PR.DEFAULTS)), saved);
        if (!Array.isArray(PR.state.projects)) PR.state.projects = [];
      }
    } catch (e) {
      console.warn('settings', e);
    }
    loaded = true;
  };
  // Nothing is written until the saved settings have been read: an early save would wipe the list of projects.
  let loaded = false;
  PR.saveState = () => (loaded ? PR.native.call('state.save', { json: JSON.stringify(PR.state, null, 2) }).catch((e) => PR.toast('No se han podido guardar los ajustes: ' + e.message)) : Promise.resolve(false));

  // ---------- overlays: toast, menu, dialog ----------

  const overlays = () => document.getElementById('overlays');

  PR.toast = (text, ms = 3200) => {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const el = h('div.toast', text);
    overlays().append(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 320);
    }, ms);
  };

  /** Pop-up menu next to `anchor`. items: {label, icon, onclick, danger, disabled, hint} | 'sep' | {header}. */
  PR.menu = (anchor, items) => {
    const close = () => {
      shield.remove();
      menu.remove();
    };
    const shield = h('div.menu-shield', { onmousedown: close });
    const menu = h(
      'div.menu',
      items.filter(Boolean).map((it) => {
        if (it === 'sep') return h('div.menu-sep');
        if (it.header) return h('div.menu-header', it.header);
        return h(
          'div.menu-item',
          {
            class: (it.danger ? 'danger ' : '') + (it.disabled ? 'disabled' : ''),
            onclick: () => {
              if (it.disabled) return;
              close();
              it.onclick && it.onclick();
            },
          },
          it.icon ? PR.icon(it.icon, 16) : null,
          h('span.menu-label', it.label),
          it.hint ? h('span.menu-hint', it.hint) : null,
        );
      }),
    );
    overlays().append(shield, menu);
    const r = anchor.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    let x = r.right - m.width;
    let y = r.bottom + 6;
    if (x < 8) x = 8;
    if (y + m.height > innerHeight - 8) y = Math.max(8, r.top - m.height - 6);
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
    return close;
  };

  /** Modal dialog. Returns a function that closes it. */
  PR.dialog = (content, opts = {}) => {
    const close = () => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      opts.onclose && opts.onclose();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    const backdrop = h('div.backdrop', { onmousedown: (e) => e.target === backdrop && !opts.sticky && close() }, content);
    overlays().append(backdrop);
    document.addEventListener('keydown', onKey, true);
    return close;
  };

  PR.confirm = (title, text, okLabel = 'Aceptar') =>
    new Promise((resolve) => {
      let close;
      const done = (v) => {
        close();
        resolve(v);
      };
      close = PR.dialog(
        h(
          'div.dialog',
          h('h3', title),
          h('p.dialog-text', text),
          h('div.dialog-actions', h('button.btn.ghost', { onclick: () => done(false) }, 'Cancelar'), h('button.btn.primary', { onclick: () => done(true) }, okLabel)),
        ),
        { sticky: true },
      );
    });

  /** Asks for one line of text. Resolves with it, or null when cancelled. */
  PR.prompt = (title, value, okLabel = 'Guardar') =>
    new Promise((resolve) => {
      let close;
      const done = (v) => {
        close();
        resolve(v);
      };
      const field = h('input.field', { value: value || '', onkeydown: (e) => e.key === 'Enter' && field.value.trim() && done(field.value.trim()) });
      close = PR.dialog(
        h('div.dialog', h('h3', title), field, h('div.dialog-actions', h('button.btn.ghost', { onclick: () => done(null) }, 'Cancelar'), h('button.btn.primary', { onclick: () => field.value.trim() && done(field.value.trim()) }, okLabel))),
        { sticky: true },
      );
      field.focus();
      field.select();
    });
})();
