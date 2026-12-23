// Proyectos web app · diagrams.
// The data of a project (or of all of them) drawn with Mermaid, in several ways at once.
// The views are grouped by the question each one answers, not by the name of the diagram.
// Every drawing sits on a board that can be dragged and zoomed. Mermaid ships inside the
// app (vendor/mermaid.min.js, version pinned): nothing is loaded from the internet.
(function () {
  const PR = window.PR;
  const h = PR.h;

  const diagrams = (PR.diagrams = {});

  // ---------- text that is safe inside Mermaid code ----------

  /** Mermaid reads brackets, colons, quotes and the like as syntax: they leave the labels. */
  const L = (s) => String(s ?? '').replace(/[\[\]\(\)\{\}:;#"`<>|,%&\\]/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = (s, n) => {
    s = L(s);
    return s.length > n ? s.slice(0, n - 1).trim() + '…' : s || '·';
  };
  /** A date as Gantt wants it, in the project's own time zone. */
  const local = (date, zone) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(date));
    const g = (t) => parts.find((x) => x.type === t).value;
    return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
  };
  /** Short, distinct names for the axis of a chart: the first word of each, or its number. */
  const short = (items) => {
    for (const a of [items.map((x) => L(x[0]).split(' ')[0].slice(0, 12)), items.map((x) => cut(x[0], 14))]) {
      if (new Set(a).size === a.length && a.every((x) => x)) return a;
    }
    return items.map((x, i) => String(i + 1));
  };

  // ---------- the views of one project ----------

  const QUESTIONS = { wait: '¿Qué me espera?', when: '¿Cuándo y cuánto lleva?', left: '¿Cuánto falta?', how: '¿Cómo se relaciona todo?', own: 'Del proyecto' };

  function projectViews(D) {
    const S = PR.STATES;
    const live = (k) => PR.live(D, k);
    const measured = D.plan ? D.plan.items.filter((x) => x[1] !== null) : [];
    const withTasks = D.plan ? D.plan.items.filter((x) => x[3].length) : [];
    const views = [
      {
        k: 'kanban', q: 'wait', t: 'Tablero por estado', i: `Lo abierto como tarjetas, en una columna por estado.`,
        f() {
          let n = 0;
          if (!S.some((s) => live(s.k).length)) return null;
          const R = D.registro.slice(-3);
          return 'kanban\n' + S.map((s) => `  c${s.k}[${s.c} · ${live(s.k).length}]\n` + live(s.k).map((x) => `    k${n++}[${cut(x.titulo, 46)}]`).join('\n')).join('\n') + (R.length ? `\n  cres[Últimos resueltos]\n` + R.map(([t]) => `    k${n++}[${cut(t, 46)}]`).join('\n') : '');
        },
      },
      {
        k: 'gantt', q: 'when', t: 'Gantt', i: `Cuánto tiempo lleva abierto cada asunto: desde que se creó hasta ahora, o hasta que se terminó.`,
        f() {
          const now = new Date();
          const T = S.map((s) => {
            const X = live(s.k).filter((x) => x.creado);
            if (!X.length) return '';
            return `  section ${s.c}\n` + X.map((x, i) => {
              const a = new Date(x.creado);
              let b = s.k === 'porCerrar' && x.desde ? new Date(x.desde) : now;
              if (!(b - a >= 36e5)) b = new Date(a.getTime() + 36e5);
              const tag = s.k === 'atencion' ? 'crit, ' : s.k === 'enMarcha' ? 'active, ' : s.k === 'porCerrar' ? 'done, ' : '';
              return `  ${cut(x.titulo, 42)} :${tag}${s.k}${i}, ${local(a, D.zona)}, ${local(b, D.zona)}`;
            }).join('\n');
          }).filter(Boolean);
          return T.length ? 'gantt\n  dateFormat YYYY-MM-DD HH:mm\n  axisFormat %d-%m\n  todayMarker off\n' + T.join('\n') : null;
        },
      },
      {
        k: 'timeline', q: 'when', t: 'Cronología', i: 'Lo que se movió cada día: lo terminado y lo que tuvo actividad.',
        f() {
          const R = [...D.registro.map(([t, d]) => ({ t, d })), ...S.flatMap((s) => live(s.k).map((x) => ({ t: x.titulo, d: x.desde })))].filter((r) => r.d && !isNaN(new Date(r.d)));
          if (!R.length) return null;
          const by = {};
          R.forEach((r) => {
            const key = PR.dayKey(r.d, D.zona);
            (by[key] = by[key] || { d: r.d, L: [] }).L.push(r.t);
          });
          return 'timeline\n' + Object.values(by).sort((a, b) => new Date(a.d) - new Date(b.d)).slice(-7).map((v) => `  ${PR.fmt(v.d, { day: 'numeric', month: 'short' }, D.zona).replace('.', '')} : ${v.L.slice(0, 4).map((t) => cut(t, 30)).join(' : ')}${v.L.length > 4 ? ` : y ${v.L.length - 4} más` : ''}`).join('\n');
        },
      },
      {
        k: 'xy', q: 'left', t: 'Plan en barras', i: 'Avance de cada pieza del plan, de 0 a 100. Lo que no está medido no sale.',
        f() {
          if (!measured.length) return null;
          const lb = short(measured);
          return `xychart-beta\n  title "${L(D.plan.titulo || 'Plan')}"\n  x-axis [${lb.map((x) => `"${x}"`).join(', ')}]\n  y-axis "Avance %" 0 --> 100\n  bar [${measured.map((x) => x[1]).join(', ')}]`;
        },
      },
      {
        k: 'radar', q: 'left', t: 'Radar', i: 'El mismo avance como una telaraña: cuanto más llena, más cerca del final.',
        f() {
          if (measured.length < 3) return null;
          const lb = short(measured);
          return `radar-beta\n  axis ${lb.map((x, i) => `a${i}["${x}"]`).join(', ')}\n  curve av["Avance"]{${measured.map((x) => x[1]).join(', ')}}\n  max 100\n  min 0\n  showLegend false`;
        },
      },
      {
        k: 'treemap', q: 'left', t: 'Dónde está el trabajo', i: 'Cada fase ocupa lo que pesan sus tareas, partidas en hechas y pendientes: de un vistazo, dónde queda más por hacer.',
        f() {
          if (!withTasks.length) return null;
          return 'treemap-beta\n' + withTasks.map((x) => {
            const done = x[3].filter((t) => t[1]).length, todo = x[3].length - done;
            return `"${cut(x[0], 34)}"\n` + (todo ? `    "Pendientes": ${todo}\n` : '') + (done ? `    "Hechas": ${done}\n` : '');
          }).join('');
        },
      },
      {
        k: 'pie', q: 'left', t: 'Reparto por estado', i: 'Cuánto hay en cada estado ahora mismo.',
        f() {
          const X = S.filter((s) => live(s.k).length);
          return X.length ? 'pie showData\n' + X.map((s) => `  "${s.c}" : ${live(s.k).length}`).join('\n') : null;
        },
      },
      {
        k: 'mindmap', q: 'how', t: 'Mapa mental', i: 'El proyecto de un vistazo: cada estado y lo que tiene dentro.',
        f() {
          const X = S.filter((s) => live(s.k).length);
          if (!X.length) return null;
          return `mindmap\n  root((${cut(D.proyecto || 'Proyecto', 24)}))\n` + X.map((s) => `    ${s.c} · ${live(s.k).length}\n` + live(s.k).slice(0, 6).map((x) => `      ${cut(x.titulo, 30)}`).join('\n')).join('\n');
        },
      },
      {
        k: 'flow', q: 'how', t: 'Flujo', i: `Por dónde pasa cada asunto, con cuántos hay en cada paso.`,
        f() {
          const n = (k) => live(k).length;
          if (!S.some((s) => n(s.k))) return null;
          const end = D.resueltos === undefined || D.resueltos === null ? 'Cerrado' : `Resueltos · ${Number(D.resueltos) || 0}`;
          return `flowchart TD\n  A(["Nuevo"]) --> B["En marcha · ${n('enMarcha')}"]\n  B --> C{"¿Te necesita?"}\n  C -->|sí| E["Te espera · ${n('atencion')}"]\n  E -->|respondes| B\n  C -->|no| F["Por revisar · ${n('revisar')}"]\n  F -->|validas| G["Hecho, sin cerrar · ${n('porCerrar')}"]\n  G -->|cierras| H(["${end}"])\n  classDef wait fill:#fff3d1,stroke:#e0a100,stroke-width:2px\n  classDef run fill:#e3e8ff,stroke:#4a4ff6,stroke-width:2px\n  classDef rev fill:#efecff,stroke:#6d5cf6,stroke-width:2px\n  classDef done fill:#f1f1f1,stroke:#a1a1a6,stroke-width:2px\n  class E wait\n  class B run\n  class F rev\n  class G,H done`;
        },
      },
    ];
    const own = D.diagramas.map((x, i) => ({ k: 'x' + i, q: 'own', t: String(x.titulo || 'Diagrama ' + (i + 1)), i: String(x.info || ''), code: String(x.codigo) }));
    return [...views.map((v) => Object.assign(v, { code: v.f() })).filter((v) => v.code), ...own];
  }

  // ---------- the views of all the projects at once ----------

  function allViews() {
    const P = PR.state.projects.map((p) => ({ p, d: PR.entry(p.id).d })).filter((x) => x.d);
    const measured = P.filter((x) => x.d.plan && x.d.plan.media !== null);
    const views = [
      {
        k: 'kanban', q: 'wait', t: 'Qué me espera en cada proyecto', i: 'Una columna por proyecto, con lo que espera una respuesta tuya.',
        f() {
          const X = P.filter((x) => PR.count(x.d, 'atencion'));
          if (!X.length) return null;
          let n = 0;
          return 'kanban\n' + X.map((x, i) => `  p${i}[${cut(x.p.name, 28)} · ${PR.count(x.d, 'atencion')}]\n` + PR.live(x.d, 'atencion').slice(0, 8).map((it) => `    k${n++}[${cut(it.titulo, 46)}]`).join('\n')).join('\n');
        },
      },
      {
        k: 'gantt', q: 'when', t: 'Gantt de lo abierto', i: 'Cuánto tiempo lleva esperándote cada asunto, proyecto a proyecto. Solo salen los que tienen fecha.',
        f() {
          const now = new Date();
          const T = P.map((x, j) => {
            const X = PR.live(x.d, 'atencion').filter((it) => it.creado && !isNaN(new Date(it.creado)));
            if (!X.length) return '';
            return `  section ${cut(x.p.name, 24)}\n` + X.slice(0, 8).map((it, i) => {
              const a = new Date(it.creado);
              const b = now - a >= 36e5 ? now : new Date(a.getTime() + 36e5);
              return `  ${cut(it.titulo, 42)} :crit, p${j}t${i}, ${local(a, x.d.zona)}, ${local(b, x.d.zona)}`;
            }).join('\n');
          }).filter(Boolean);
          return T.length ? 'gantt\n  dateFormat YYYY-MM-DD HH:mm\n  axisFormat %d-%m\n  todayMarker off\n' + T.join('\n') : null;
        },
      },
      {
        k: 'xy', q: 'left', t: 'Avance comparado', i: 'El avance medio del plan de cada proyecto, de 0 a 100. Los que no lo tienen medido no salen.',
        f() {
          if (!measured.length) return null;
          return `xychart-beta\n  title "Avance del plan por proyecto"\n  x-axis [${measured.map((x) => `"${cut(x.p.name, 16)}"`).join(', ')}]\n  y-axis "Avance %" 0 --> 100\n  bar [${measured.map((x) => x.d.plan.media).join(', ')}]`;
        },
      },
      {
        k: 'quadrant', q: 'wait', t: 'Dónde poner el foco', i: 'Cada proyecto según lo avanzado que va su plan y cuánto te espera en él. Arriba a la izquierda: poco avance y mucho esperándote.',
        f() {
          // Both figures are real: the plan's measured progress and the count of what waits. Nothing is estimated.
          if (measured.length < 2) return null;
          const top = Math.max(1, ...measured.map((x) => PR.count(x.d, 'atencion')));
          const pos = (v) => (0.06 + 0.88 * v).toFixed(2);
          return 'quadrantChart\n  x-axis "Poco avance" --> "Mucho avance"\n  y-axis "Nada te espera" --> "Mucho te espera"\n  quadrant-1 "Rematar"\n  quadrant-2 "Desatascar"\n  quadrant-3 "Sin prisa"\n  quadrant-4 "Va solo"\n' +
            measured.map((x) => `  "${cut(x.p.name, 22)} · ${PR.count(x.d, 'atencion')}": [${pos(x.d.plan.media / 100)}, ${pos(PR.count(x.d, 'atencion') / top)}]`).join('\n');
        },
      },
      {
        k: 'pie', q: 'left', t: 'Dónde me esperan', i: 'Cómo se reparte entre los proyectos lo que espera una respuesta tuya.',
        f() {
          const X = P.filter((x) => PR.count(x.d, 'atencion'));
          return X.length > 1 ? 'pie showData\n' + X.map((x) => `  "${cut(x.p.name, 28)}" : ${PR.count(x.d, 'atencion')}`).join('\n') : null;
        },
      },
      {
        k: 'mindmap', q: 'how', t: 'Mapa de proyectos', i: 'Todos los proyectos y cuánto tiene cada uno en cada estado.',
        f() {
          if (!P.length) return null;
          return 'mindmap\n  root((Proyectos))\n' + P.map((x) => `    ${cut(x.p.name, 26)}\n` + PR.STATES.filter((s) => PR.count(x.d, s.k)).map((s) => `      ${s.c} · ${PR.count(x.d, s.k)}`).join('\n')).join('\n');
        },
      },
    ];
    return views.map((v) => Object.assign(v, { code: v.f() })).filter((v) => v.code);
  }

  diagrams.views = (scope) => {
    if (scope === 'all') return allViews();
    const d = PR.entry(scope).d;
    return d ? projectViews(d) : [];
  };

  // ---------- Mermaid, with the colours of the family ----------

  const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif";
  const theme = (kind) => ({
    fontSize: '14px',
    background: '#ffffff', primaryColor: '#efecff', primaryBorderColor: '#b9b0ff', primaryTextColor: '#0d0d0d', lineColor: '#a1a1a6',
    secondaryColor: '#f3f3f3', secondaryBorderColor: '#dedede', tertiaryColor: '#ffffff', tertiaryBorderColor: '#ececec', textColor: '#0d0d0d',
    pie1: '#e0a100', pie2: '#6d5cf6', pie3: '#4a4ff6', pie4: '#b7b7bd', pie5: '#c3a8ff', pie6: '#1f8a54', pie7: '#8c8cf9', pie8: '#f0c95c',
    pieStrokeColor: '#ffffff', pieStrokeWidth: '2px', pieOuterStrokeWidth: '0px', pieOpacity: '1', pieSectionTextColor: '#ffffff',
    // The lists of colours Mermaid cycles through: a strong lilac for the radar's single curve, pale tints for everything else.
    cScale0: kind === 'radar' ? '#6d5cf6' : '#fff3d1', cScale1: '#efecff', cScale2: '#e3e8ff', cScale3: '#f1f1f1', cScale4: '#e3f3ea', cScale5: '#f5edff', cScale6: '#e6f0ff', cScale7: '#fdeedd',
    cScaleInv0: '#e0a100', cScaleInv1: '#6d5cf6', cScaleInv2: '#4a4ff6', cScaleInv3: '#b7b7bd', cScaleInv4: '#1f8a54', cScaleInv5: '#a06cf0', cScaleInv6: '#5b8def', cScaleInv7: '#d98a3a',
    cScalePeer0: '#e0a100', cScalePeer1: '#b9b0ff', cScalePeer2: '#9aa3ff', cScalePeer3: '#cfcfd4', cScalePeer4: '#8fd0ad', cScalePeer5: '#cdb4f7', cScalePeer6: '#a9c4f5', cScalePeer7: '#edc49b',
    quadrant1Fill: '#efecff', quadrant2Fill: '#fff3d1', quadrant3Fill: '#f7f7f8', quadrant4Fill: '#e3f3ea', quadrant1TextFill: '#5b4ae0', quadrant2TextFill: '#b77f00', quadrant3TextFill: '#77777d', quadrant4TextFill: '#1f8a54',
    quadrantPointFill: '#6d5cf6', quadrantPointTextFill: '#0d0d0d', quadrantXAxisTextFill: '#6e6e73', quadrantYAxisTextFill: '#6e6e73', quadrantInternalBorderStrokeFill: '#dedede', quadrantExternalBorderStrokeFill: '#dedede', quadrantTitleFill: '#0d0d0d',
    cScaleLabel0: '#0d0d0d', cScaleLabel1: '#0d0d0d', cScaleLabel2: '#0d0d0d', cScaleLabel3: '#0d0d0d', cScaleLabel4: '#0d0d0d', cScaleLabel5: '#0d0d0d', cScaleLabel6: '#0d0d0d', cScaleLabel7: '#0d0d0d',
    taskBkgColor: '#efecff', taskBorderColor: '#6d5cf6', taskTextColor: '#0d0d0d', taskTextDarkColor: '#0d0d0d', taskTextOutsideColor: '#0d0d0d',
    critBkgColor: '#fff3d1', critBorderColor: '#e0a100', activeTaskBkgColor: '#e3e8ff', activeTaskBorderColor: '#4a4ff6', doneTaskBkgColor: '#f1f1f1', doneTaskBorderColor: '#b7b7bd',
    sectionBkgColor: '#fafafa', altSectionBkgColor: '#ffffff', sectionBkgColor2: '#fafafa', gridColor: '#ececec',
    xyChart: { backgroundColor: '#ffffff', plotColorPalette: '#6d5cf6' },
    radar: { curveOpacity: 0.25, curveStrokeWidth: 2, axisColor: '#c9c9ce', graticuleColor: '#ececec', graticuleOpacity: 0.6 },
  });

  let loading = null;
  const mermaid = () =>
    loading ||
    (loading = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = 'vendor/mermaid.min.js';
      s.onload = () => (window.mermaid ? ok(window.mermaid) : ko(new Error('La biblioteca de diagramas no se ha cargado.')));
      s.onerror = () => {
        loading = null;
        ko(new Error('No encuentro la biblioteca de diagramas.'));
      };
      document.head.append(s);
    }));

  let seq = 0;
  /** Draws Mermaid code and returns the SVG element, sized to what it measures. */
  diagrams.draw = async (code, kind) => {
    const mm = await mermaid();
    mm.initialize({
      startOnLoad: false, securityLevel: 'strict', theme: 'base', fontFamily: FONT, themeVariables: theme(kind),
      gantt: { useWidth: 1180, barHeight: 22, barGap: 6, fontSize: 12, sectionFontSize: 13, leftPadding: 130, topPadding: 46, topAxis: true },
      xyChart: { width: 980, height: 440 }, radar: { width: 520, height: 520 },
      kanban: { sectionWidth: 240 }, treemap: { useMaxWidth: false },
    });
    const id = 'dg' + ++seq;
    try {
      const { svg } = await mm.render(id, code);
      const box = h('div', { html: svg });
      const el = box.querySelector('svg');
      const vb = el.viewBox && el.viewBox.baseVal;
      // Mermaid makes its drawings fluid; on the board each one keeps the size it was drawn at.
      const w = vb && vb.width ? vb.width : parseFloat(el.getAttribute('width')) || 800;
      const hgt = vb && vb.height ? vb.height : parseFloat(el.getAttribute('height')) || 500;
      el.setAttribute('width', w);
      el.setAttribute('height', hgt);
      el.style.maxWidth = 'none';
      el.style.display = 'block';
      return { el, w, h: hgt };
    } finally {
      // What Mermaid leaves behind in the page when a drawing fails.
      document.querySelectorAll(`body > #d${id}, body > [id^="d${id}"]`).forEach((x) => x.remove());
    }
  };

  // ---------- the board: drag to move, pinch or ⌘-scroll to zoom ----------

  function board(container, drawing, title, info, action) {
    const stage = h('div.stage', drawing.el);
    const zoomLabel = h('button.zoom-pct', { title: 'Tamaño real', onclick: () => zoomTo(1) }, '100%');
    const controls = h(
      'div.board-controls',
      h('button', { title: 'Alejar', onclick: () => zoomBy(1 / 1.25) }, PR.icon('minus', 16)),
      zoomLabel,
      h('button', { title: 'Acercar', onclick: () => zoomBy(1.25) }, PR.icon('plus', 16)),
      h('span.sep'),
      h('button', { title: 'Ajustar al espacio', onclick: () => fit(true) }, PR.icon('fit', 16)),
    );
    const el = h('div.board', stage, h('div.board-title', h('b', title), info ? h('span', info) : null), action ? h('div.board-action', action) : null, controls);
    container.replaceChildren(el);

    const W = drawing.w, H = drawing.h;
    const view = { x: 0, y: 0, k: 1, touched: false };
    const apply = () => {
      stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
      const dot = 22 * view.k;
      el.style.backgroundSize = `${dot}px ${dot}px`;
      el.style.backgroundPosition = `${view.x}px ${view.y}px`;
      zoomLabel.textContent = Math.round(view.k * 100) + '%';
    };
    function fit(animate) {
      const cw = el.clientWidth, ch = el.clientHeight;
      if (!cw || !ch) return;
      // Room for the title on top; a little air all around.
      const left = 36, right = 36, top = 92, bottom = 76;
      view.k = PR.clamp(Math.min((cw - left - right) / W, (ch - top - bottom) / H), 0.15, 1.6);
      view.x = left + (cw - left - right - W * view.k) / 2;
      view.y = top + (ch - top - bottom - H * view.k) / 2;
      view.touched = false;
      stage.classList.toggle('smooth', !!animate);
      apply();
    }
    function zoomAt(k, cx, cy) {
      k = PR.clamp(k, 0.15, 5);
      view.x = cx - ((cx - view.x) / view.k) * k;
      view.y = cy - ((cy - view.y) / view.k) * k;
      view.k = k;
      view.touched = true;
      apply();
    }
    function zoomBy(f) {
      stage.classList.add('smooth');
      zoomAt(view.k * f, el.clientWidth / 2, el.clientHeight / 2);
    }
    function zoomTo(k) {
      stage.classList.add('smooth');
      zoomAt(k, el.clientWidth / 2, el.clientHeight / 2);
    }
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        stage.classList.remove('smooth');
        const r = el.getBoundingClientRect();
        if (e.ctrlKey || e.metaKey) zoomAt(view.k * Math.exp(-e.deltaY * 0.012), e.clientX - r.left, e.clientY - r.top);
        else {
          view.x -= e.deltaX;
          view.y -= e.deltaY;
          view.touched = true;
          apply();
        }
      },
      { passive: false },
    );
    let drag = null;
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('.board-controls, .board-action')) return;
      drag = { x: e.clientX - view.x, y: e.clientY - view.y };
      el.classList.add('grabbing');
      stage.classList.remove('smooth');
    });
    const move = (e) => {
      if (!drag) return;
      view.x = e.clientX - drag.x;
      view.y = e.clientY - drag.y;
      view.touched = true;
      apply();
    };
    const up = () => {
      drag = null;
      el.classList.remove('grabbing');
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    el.addEventListener('dblclick', (e) => {
      if (e.target.closest('.board-controls, .board-action')) return;
      const r = el.getBoundingClientRect();
      stage.classList.add('smooth');
      zoomAt(view.k * 1.5, e.clientX - r.left, e.clientY - r.top);
    });
    const observer = new ResizeObserver(() => !view.touched && fit(false));
    observer.observe(el);
    fit(false);
    // Clean up the window listeners when the board leaves the page.
    const gone = new MutationObserver(() => {
      if (!el.isConnected) {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        observer.disconnect();
        gone.disconnect();
      }
    });
    gone.observe(document.body, { childList: true, subtree: true });
  }

  // ---------- the view: questions and their diagrams on top, the board below ----------

  let turn = 0;
  diagrams.mount = (container, scope) => {
    const views = diagrams.views(scope);
    if (!views.length) {
      container.replaceChildren(h('div.empty', h('div.empty-art', PR.icon('diagram', 40)), h('h2', 'No hay datos para dibujar'), h('p', 'Los diagramas salen de los datos del proyecto: cuando haya plan o asuntos abiertos, aparecerán aquí.')));
      return;
    }
    const chosen = views.find((v) => v.k === PR.state.diagram[scope]) || views[0];
    const pick = (v) => () => {
      PR.state.diagram[scope] = v.k;
      PR.saveState();
      diagrams.mount(container, scope);
    };
    const groups = Object.keys(QUESTIONS).map((q) => ({ q, list: views.filter((v) => v.q === q) })).filter((g) => g.list.length);
    const bar = h('div.dia-bar', groups.map((g) => h('div.dia-group', h('span.dia-q', QUESTIONS[g.q]), g.list.map((v) => h('button.chip', { class: v.k === chosen.k ? 'on' : '', onclick: pick(v) }, v.t)))));
    const holder = h('div.board-holder', h('div.board-wait', h('div.spinner')));
    container.replaceChildren(bar, holder);
    const on = bar.querySelector('.chip.on');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    const mine = ++turn;
    const copy = h('button.btn.small.outline', { title: 'Copia el código Mermaid de este diagrama', onclick: () => PR.native.call('clipboard.write', { text: chosen.code }).then(() => PR.toast('Código Mermaid copiado.')) }, PR.icon('copy', 14), 'Copiar código');
    diagrams.draw(chosen.code, chosen.k)
      .then((drawing) => {
        if (mine === turn && holder.isConnected) board(holder, drawing, chosen.t, chosen.i, copy);
      })
      .catch((e) => {
        if (mine === turn && holder.isConnected) holder.replaceChildren(h('div.empty', h('div.empty-art', PR.icon('warn', 40)), h('h2', 'No se ha podido dibujar'), h('p', String((e && e.message) || e).slice(0, 220))));
      });
  };
})();
