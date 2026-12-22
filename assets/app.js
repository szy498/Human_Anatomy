/* 人体解剖生理学 · 复习站 */
(function () {
'use strict';

const DATA = window.PHYSIO_DATA;
if (!DATA) {
  document.body.innerHTML = '<p style="padding:30px">数据加载失败：请确认 data.js 与本页面在同一目录。</p>';
  return;
}

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

function initTopbarScroll() {
  const bar = $('.topbar');
  if (!bar) return;
  let ticking = false;
  const update = () => { bar.classList.toggle('scrolled', window.scrollY > 8); ticking = false; };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

function readStore(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || fallback); } catch (e) { return JSON.parse(fallback); }
}
function writeStore(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
}

const state = {
  view: 'home',
  level: 0,
  activeChapterId: null,
  activeSectionIndex: null,
  activeSubIndex: null,
  exerciseMode: 'notes',
  exerciseChapter: 'all',
  exerciseSearch: '',
  exerciseIndex: 0,
  exerciseTargetId: null,
  onlyUnmastered: false,
  glossaryChapter: 'all',
  glossarySearch: '',
  glossaryMask: false,
  coursewareChapter: 'intro',
  mastered: new Set(readStore('physio-mastered-v1', '[]'))
};
const chapterById = Object.fromEntries(DATA.chapters.map(c => [c.id, c]));
const chapterLabel = { intro: '绪论' };
DATA.chapters.forEach(c => { chapterLabel[c.id] = c.title; });

function saveMastered() { writeStore('physio-mastered-v1', [...state.mastered]); }
function isMastered(id) { return state.mastered.has(id); }
function toggleMastered(id, val) {
  if (val) state.mastered.add(id); else state.mastered.delete(id);
  saveMastered();
  updateHomeProgress();
  renderExerciseSummary();
}

/* ================= Markdown 渲染 ================= */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function inlineMd(text) {
  let s = esc(text);
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/==([^=\n]+)==/g, '<span class="hl">$1</span>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/!\[\[([^\]]+)\]\]/g, '<span class="wikilink">$1</span>');
  s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => '<span class="wikilink">' + esc(b || a) + '</span>');
  s = s.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/\$([^$\n]+)\$/g, '<span class="math-inline">$1</span>');
  return s;
}
function joinLines(a, b) {
  if (!a) return b;
  if (!b) return a;
  const last = a.slice(-1), first = b.charAt(0);
  const cjk = /[\u4e00-\u9fff，。；：、！？）】》」』”’]/;
  if (cjk.test(last) || cjk.test(first)) return a + b;
  return a + ' ' + b;
}
function renderBlockquote(lines) {
  const first = lines.find(l => l.trim() !== '');
  const m = first ? first.trim().match(/^\[!([\w-]+)\]([+-]?)\s*(.*)$/) : null;
  if (m) {
    const type = m[1].toLowerCase();
    const fold = m[2];
    const title = m[3] || m[1];
    const idx = lines.indexOf(first);
    const body = parseBlocks(lines.slice(idx + 1));
    if (fold === '-' || fold === '+') {
      return '<details class="callout ' + type + '"' + (fold === '+' ? ' open' : '') + '><summary class="callout-title">' + inlineMd(title) + '</summary><div class="callout-body">' + body + '</div></details>';
    }
    return '<div class="callout ' + type + '"><div class="callout-title">' + inlineMd(title) + '</div><div class="callout-body">' + body + '</div></div>';
  }
  return '<blockquote>' + parseBlocks(lines) + '</blockquote>';
}
function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map(x => x.trim());
}
function parseBlocks(lines) {
  const out = [];
  let i = 0;
  const isBlockStart = (ls) => /^\s*(#{1,6}\s|```|>|[-*+]\s|\d+\.\s)/.test(ls) || /^\s*---+\s*$/.test(ls) || /^\s*!\[[^\]]*\]\(fig:[^)]+\)\s*$/.test(ls);
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) { i++; continue; }
    if (/^```/.test(line.trim())) {
      const lang = line.trim().slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
      if (i < lines.length) i++;
      if (lang === 'mermaid') out.push('<div class="mermaid">' + esc(buf.join('\n')) + '</div>');
      else out.push('<pre><code class="language-' + esc(lang) + '">' + esc(buf.join('\n')) + '</code></pre>');
      continue;
    }
    const fg = line.trim().match(/^!\[([^\]]*)\]\(fig:([^)]+)\)$/);
    if (fg) { out.push(renderFigure(fg[1], fg[2])); i++; continue; }
    if (/^\s*>/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(renderBlockquote(buf));
      continue;
    }
    const hm = line.match(/^(#{1,6})\s+(.*)$/);
    if (hm) {
      const lv = Math.min(6, hm[1].length + 2);
      out.push('<h' + lv + '>' + inlineMd(hm[2]) + '</h' + lv + '>');
      i++;
      continue;
    }
    if (/^\s*---+\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (line.indexOf('|') >= 0 && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const header = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].indexOf('|') >= 0 && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      let h = '<div class="table-wrap"><table><thead><tr>' + header.map(c => '<th>' + inlineMd(c) + '</th>').join('') + '</tr></thead><tbody>';
      rows.forEach(r => {
        h += '<tr>' + header.map((_, idx) => '<td>' + inlineMd(r[idx] || '') + '</td>').join('') + '</tr>';
      });
      h += '</tbody></table></div>';
      out.push(h);
      continue;
    }
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        const mm = lines[i].match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
        let txt = mm[2];
        i++;
        while (i < lines.length && lines[i].trim() !== '' && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) && !isBlockStart(lines[i])) {
          txt = joinLines(txt, lines[i].trim());
          i++;
        }
        items.push('<li>' + inlineMd(txt) + '</li>');
      }
      out.push(ordered ? '<ol>' + items.join('') + '</ol>' : '<ul>' + items.join('') + '</ul>');
      continue;
    }
    const buf = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines[i]) &&
      !(lines[i].indexOf('|') >= 0 && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1]))) {
      buf.push(lines[i].trim());
      i++;
    }
    let text = '';
    buf.forEach(x => { text = joinLines(text, x); });
    out.push('<p>' + inlineMd(text) + '</p>');
  }
  return out.join('\n');
}
function renderMarkdown(md) {
  return parseBlocks(String(md || '').replace(/\r/g, '').split('\n'));
}
function renderFigure(alt, key) {
  const item = (window.PHYSIO_ATLAS || {})[key];
  if (!item) return '<p class="empty-hint">[缺少教材插图：' + esc(alt) + ']</p>';
  const src = typeof item === 'string' ? item : item.src;
  const cap = alt || item.title || '';
  return '<figure class="note-figure"><button type="button" class="fig-zoom" data-fig-key="' + esc(key) + '" data-fig-caption="' + esc(cap) + '" aria-label="放大查看：' + esc(cap) + '"><img src="' + src + '" alt="' + esc(cap) + '" loading="lazy"></button><figcaption>' + inlineMd(cap) + '</figcaption></figure>';
}

let mermaidReady = false;
function initMermaid() {
  if (mermaidReady || !window.mermaid) return;
  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    theme: 'base',
    themeVariables: {
      primaryColor: '#e7f3dd',
      primaryTextColor: '#1f3a2c',
      primaryBorderColor: '#8fb88d',
      lineColor: '#5f8d70',
      secondaryColor: '#f4f9ef',
      tertiaryColor: '#ffffff',
      fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif',
      fontSize: '14px',
      edgeLabelBackground: '#f8fcf5',
      clusterBkg: '#f4f9ef',
      clusterBorder: '#cfe2c8'
    },
    flowchart: { htmlLabels: true, curve: 'basis', useMaxWidth: true },
    sequence: { useMaxWidth: true }
  });
  mermaidReady = true;
}
async function renderMermaid(container) {
  if (!container || !window.mermaid) return;
  initMermaid();
  const nodes = Array.from(container.querySelectorAll('.mermaid')).filter(n => !n.dataset.rendered && n.offsetParent !== null);
  if (!nodes.length) return;
  nodes.forEach(n => { n.dataset.rendered = '1'; });
  try { await window.mermaid.run({ nodes }); }
  catch (e) { console.warn('mermaid render error', e); }
}

/* ================= 导航 ================= */
function updateNavPill(scrollIntoView) {
  const nav = $('.nav-tabs');
  const pill = nav ? nav.querySelector('.nav-pill') : null;
  const act = nav ? nav.querySelector('.nav-btn.active') : null;
  if (!nav || !pill || !act) return;
  const nr = nav.getBoundingClientRect(), r = act.getBoundingClientRect();
  const x = r.left - nr.left + nav.scrollLeft;
  pill.style.width = r.width + 'px';
  pill.style.transform = 'translateX(' + x + 'px)';
  pill.classList.add('ready');
  if (scrollIntoView && nav.scrollWidth > nav.clientWidth + 1) {
    const target = act.offsetLeft - (nav.clientWidth - act.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }
}
function switchView(view) {
  state.view = view;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  updateNavPill(true);
  window.scrollTo({ top: 0 });
  if (graphEngine) graphEngine.setVisible(view === 'graph');
  if (heroEngine) heroEngine.setVisible(view === 'home');
  if (view === 'graph') setTimeout(() => { if (graphEngine) graphEngine.resize(); }, 40);
  if (view === 'exercises') renderExercises();
  if (view === 'glossary') renderGlossary();
  if (view === 'courseware') renderCourseware();
}
function openModal(id) {
  const el = $('#' + id);
  if (!el) return;
  clearTimeout(el._closeTimer);
  el.classList.remove('closing');
  el.classList.remove('hidden');
  const card = el.querySelector('.modal-card');
  if (card) { card.style.animation = 'none'; void card.offsetWidth; card.style.animation = ''; }
}
function closeModal(id) {
  const el = $('#' + id);
  if (!el || el.classList.contains('hidden') || el.classList.contains('closing')) return;
  el.classList.add('closing');
  el._closeTimer = setTimeout(() => {
    el.classList.add('hidden');
    el.classList.remove('closing');
  }, 175);
}

/* ================= 首页 ================= */
function initHeroStats() {
  const s = DATA.stats;
  const el = $('#heroStats');
  if (!el) return;
  el.innerHTML =
    '<div class="hero-stat"><div class="num">' + s.chapters + '</div><div class="lbl">章知识网络</div></div>' +
    '<div class="hero-stat"><div class="num">' + s.sections + '</div><div class="lbl">节 / 专题</div></div>' +
    '<div class="hero-stat"><div class="num">' + (s.selfTests + s.coursewareExercises) + '</div><div class="lbl">自测题</div></div>' +
    '<div class="hero-stat"><div class="num">' + s.glossary + '</div><div class="lbl">中英词汇</div></div>';
}
function initHeroNetwork() {
  const cv = $('#heroCanvas');
  if (!cv || !window.WordNebula) return;
  heroEngine = new window.WordNebula({
    canvas: cv, stage: cv.parentElement, interactive: false, mode: 'hero', visible: true, tipHtml: nodeTipHtml
  });
  window.__heroEngine = heroEngine;
  const g = buildRootNodes3D();
  heroEngine.setData({ nodes: g.nodes, edges: g.edges, level: 0, fitRadius: 2.35 });
  // 首次加载时部分 WebGL 环境要等布局稳定后再绘制一帧
  requestAnimationFrame(() => { if (heroEngine) { heroEngine.resize(); heroEngine.setVisible(true); } });
  setTimeout(() => { if (heroEngine) { heroEngine.resize(); heroEngine.setVisible(true); } }, 350);
}
function renderChapterGrid() {
  const grid = $('#chapterGrid');
  if (!grid) return;
  grid.innerHTML = DATA.chapters.map((c, cardIdx) => {
    const stTotal = c.selfTests.length;
    const stMastered = c.selfTests.filter(q => isMastered(q.id)).length;
    const pct = stTotal ? Math.round(stMastered / stTotal * 100) : 0;
    const subCount = c.sections.reduce((n, s) => n + s.subs.length, 0);
    return '<button class="chapter-card" data-chapter="' + c.id + '" style="--ch-color:' + c.color + ';--i:' + cardIdx + '">' +
      '<div class="cc-top"><span class="cc-num">' + c.num + '</span><span class="cc-dot"></span></div>' +
      '<h3>' + esc(c.title) + '</h3>' +
      '<p>' + esc(c.desc) + '</p>' +
      '<div class="cc-foot"><span>' + c.sections.length + ' 节 · ' + subCount + ' 个知识点</span><span class="pill ' + (c.badge === '全考' ? '' : 'warm') + '">' + esc(c.badge) + '</span></div>' +
      '<div class="cc-bar"><i style="width:' + pct + '%"></i></div>' +
      '</button>';
  }).join('');
  $$('.chapter-card', grid).forEach(btn => btn.addEventListener('click', () => {
    switchView('graph');
    enterChapter(btn.dataset.chapter);
  }));
}
function updateHomeProgress() {
  if ($('#chapterGrid')) renderChapterGrid();
}

/* ================= 知识地图 ================= */
let graphEngine = null;
let heroEngine = null;
function curChapter() { return state.activeChapterId ? chapterById[state.activeChapterId] : null; }
function curSection() {
  const c = curChapter();
  return c && state.activeSectionIndex != null ? c.sections[state.activeSectionIndex] : null;
}
function curSub() {
  const s = curSection();
  return s && state.activeSubIndex != null ? s.subs[state.activeSubIndex] : null;
}
function nodeTipHtml(node) {
  if (!node) return '';
  if (node.type === 'chapter') return '<b>' + esc(node.label) + '</b><br>' + esc(node.sub || '') + '<br><span>点击进入本章小标题星群</span>';
  if (node.type === 'section') {
    const cnt = node.data && node.data.subs ? node.data.subs.length : 0;
    return '<b>' + esc(node.label) + '</b><br>' + (node.hub ? '当前小标题' : (cnt ? '含 ' + cnt + ' 个知识点' : '点击查看内容')) + '<br><span>' + (node.hub ? '点击返回上级星群' : '点击展开下一级星群') + '</span>';
  }
  return '<b>' + esc(node.label) + '</b><br><span>点击查看本小节笔记</span>';
}
function initGraph() {
  const canvas = $('#graphCanvas');
  if (!canvas) return;
  if (!window.WordNebula) {
    const ins = $('#graphInstructions');
    if (ins) ins.textContent = '3D 渲染库未加载，请使用单文件 index.html 打开本站';
    return;
  }
  graphEngine = new window.WordNebula({
    canvas: canvas, stage: canvas.parentElement, interactive: true, mode: 'graph', visible: false,
    tipHtml: nodeTipHtml, onPick: onNodeClick
  });
  window.__graphEngine = graphEngine;
  const back = $('#graphBackBtn'); if (back) back.addEventListener('click', graphBack);
  const reset = $('#graphResetBtn'); if (reset) reset.addEventListener('click', enterRoot);
  const reader = $('#openChapterReader'); if (reader) reader.addEventListener('click', openChapterReader);
  enterRoot();
}
function resizeGraph() { if (graphEngine) graphEngine.resize(); }
function drawGraph() {
  if (!graphEngine) return;
  graphEngine.setSelection((state.level === 2 && state.activeSubIndex != null) ? 'sub:' + state.activeSubIndex : null);
}
function buildRootNodes3D() {
  const chs = DATA.chapters, n = chs.length;
  const nodes = chs.map((c, i) => {
    const angle = -Math.PI / 2 + i * 2 * Math.PI / n;
    const R = (i % 2 === 0 ? 2.42 : 2.04);
    const x = Math.cos(angle) * R * 1.12 + Math.sin(i * 1.7) * 0.12;
    const y = Math.sin(angle) * R * 0.78 + (i % 3 - 1) * 0.14;
    const z = Math.sin(angle * 2 + i * 0.7) * 0.95 + (i % 2 ? 0.18 : -0.18);
    return {
      id: 'chapter:' + c.id, type: 'chapter', label: c.short, num: c.num,
      sub: c.num + ' · ' + c.title, chapterId: c.id, data: c, color: c.color, pos: [x, y, z]
    };
  });
  const edges = DATA.chapterLinks.map(l => ({ source: 'chapter:' + l.source, target: 'chapter:' + l.target, type: 'link' }));
  return { nodes: nodes, edges: edges, fitRadius: 2.85 };
}
function buildSectionNodes3D(ch) {
  const hub = {
    id: 'chapter:' + ch.id, type: 'chapter', label: ch.short, sub: ch.title,
    chapterId: ch.id, data: ch, color: ch.color, hub: true, pos: [0, 0, 0]
  };
  const secs = ch.sections || [], n = secs.length;
  const nodes = [hub];
  secs.forEach((sec, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, n) + 0.12;
    const R = n <= 4 ? 1.95 : (n <= 6 ? 2.15 : 2.38);
    const z = Math.sin(i * 1.9 + 0.4) * (n <= 4 ? 0.75 : 1.0);
    nodes.push({
      id: 'section:' + i, type: 'section', label: sec.title, sub: sec.subs.length + ' 个知识点',
      chapterId: ch.id, sectionIndex: i, data: sec, color: ch.color,
      pos: [Math.cos(a) * R * 1.06, Math.sin(a) * R * 0.78, z]
    });
  });
  const edges = secs.map((_, i) => ({ source: hub.id, target: 'section:' + i, type: 'section' }));
  return { nodes: nodes, edges: edges, fitRadius: n <= 4 ? 2.45 : (n <= 6 ? 2.6 : 2.75) };
}
function buildSubNodes3D(ch, secIndex) {
  const sec = ch.sections[secIndex];
  const shortTitle = sec.title.replace(/^第[一二三四五六七八九十百]+节[\s　]*/, '') || sec.title;
  const hub = {
    id: 'section:' + secIndex, type: 'section', label: shortTitle, sub: ch.short + ' · ' + sec.title,
    chapterId: ch.id, sectionIndex: secIndex, data: sec, color: ch.color, hub: true, pos: [0, 0, 0]
  };
  const subs = sec.subs || [], n = subs.length;
  const nodes = [hub];
  subs.forEach((sub, i) => {
    let x, y, z;
    if (n <= 6) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, n);
      const R = n <= 3 ? 1.82 : 2.1;
      x = Math.cos(a) * R * 1.1; y = Math.sin(a) * R * 0.78; z = Math.sin(i * 1.9 + 0.4) * 0.85;
    } else {
      const a = -Math.PI / 2 + i * 2 * Math.PI / n + (i % 2 ? 0.14 : 0);
      const R = (i % 2 === 0 ? 2.02 : 2.52);
      x = Math.cos(a) * R * 1.06; y = Math.sin(a) * R * 0.76; z = Math.sin(i * 1.6 + 0.3) * 1.05;
    }
    nodes.push({
      id: 'sub:' + i, type: 'sub', label: sub.title, sub: '', chapterId: ch.id,
      sectionIndex: secIndex, subIndex: i, data: sub, color: ch.color, pos: [x, y, z]
    });
  });
  const edges = subs.map((_, i) => ({ source: hub.id, target: 'sub:' + i, type: 'sub' }));
  return { nodes: nodes, edges: edges, fitRadius: n <= 4 ? 2.15 : (n <= 8 ? 2.45 : 2.8) };
}
function rebuildGraph() {
  if (!graphEngine) return;
  let payload;
  if (state.level === 0) payload = buildRootNodes3D();
  else if (state.level === 1) {
    const ch = curChapter();
    if (!ch) return;
    payload = buildSectionNodes3D(ch);
  } else {
    const ch = curChapter();
    if (!ch || state.activeSectionIndex == null) return;
    payload = buildSubNodes3D(ch, state.activeSectionIndex);
  }
  graphEngine.resize();
  graphEngine.setData({
    nodes: payload.nodes, edges: payload.edges, level: state.level,
    fitRadius: payload.fitRadius,
    selectedId: (state.level === 2 && state.activeSubIndex != null) ? 'sub:' + state.activeSubIndex : null
  });
  renderGraphChrome();
  renderPanel();
}
function onNodeClick(node) {
  if (!node) return;
  if (node.type === 'chapter') {
    if (state.level === 0) enterChapter(node.chapterId);
    else {
      state.activeSectionIndex = null; state.activeSubIndex = null;
      rebuildGraph();
      const h = $('#graphHeading'); if (h && curChapter()) h.textContent = curChapter().title;
    }
    return;
  }
  if (node.type === 'section') {
    if (state.level === 2 && node.hub) {
      if (state.activeSubIndex != null) {
        state.activeSubIndex = null;
        drawGraph(); renderPanel(); renderGraphChrome();
      }
    } else enterSection(node.sectionIndex);
    return;
  }
  if (node.type === 'sub') selectSub(node.subIndex);
}
function enterRoot() {
  state.level = 0;
  state.activeChapterId = null;
  state.activeSectionIndex = null;
  state.activeSubIndex = null;
  rebuildGraph();
  const h = $('#graphHeading'); if (h) h.textContent = '知识地图';
  const r = $('#openChapterReader'); if (r) r.style.display = 'none';
}
function enterChapter(chId) {
  state.level = 1;
  state.activeChapterId = chId;
  state.activeSectionIndex = null;
  state.activeSubIndex = null;
  rebuildGraph();
  const ch = chapterById[chId];
  const h = $('#graphHeading'); if (h) h.textContent = ch.title;
  const r = $('#openChapterReader'); if (r) r.style.display = '';
}
function enterSection(secIndex) {
  state.level = 2;
  state.activeSectionIndex = secIndex;
  state.activeSubIndex = null;
  rebuildGraph();
  const ch = curChapter(), sec = curSection();
  const h = $('#graphHeading');
  if (h) h.textContent = sec ? sec.title : ch.title;
  const r = $('#openChapterReader'); if (r) r.style.display = '';
}
function selectSub(subIndex) {
  state.activeSubIndex = subIndex;
  drawGraph();
  renderPanel();
  renderGraphChrome();
}
function graphBack() {
  if (state.level === 2) {
    if (state.activeSubIndex != null) {
      state.activeSubIndex = null;
      drawGraph(); renderPanel(); renderGraphChrome();
      return;
    }
    state.level = 1;
    state.activeSectionIndex = null;
    rebuildGraph();
    const h = $('#graphHeading'); if (h && curChapter()) h.textContent = curChapter().title;
    return;
  }
  if (state.level === 1) enterRoot();
}
function renderGraphChrome() {
  const bc = $('#graphBreadcrumbs');
  if (!bc) return;
  const crumbs = [];
  crumbs.push(state.level === 0 ? '<span class="crumb-current">九章总览</span>' : '<button data-crumb="root">九章总览</button>');
  const ch = curChapter(), sec = curSection(), sub = curSub();
  if (ch) crumbs.push('<span class="sep">/</span>' + (state.level === 1 ? '<span class="crumb-current">' + esc(ch.title) + '</span>' : '<button data-crumb="chapter">' + esc(ch.title) + '</button>'));
  if (sec) crumbs.push('<span class="sep">/</span>' + (state.level === 2 && state.activeSubIndex == null ? '<span class="crumb-current">' + esc(sec.title) + '</span>' : '<button data-crumb="section">' + esc(sec.title) + '</button>'));
  if (sub) crumbs.push('<span class="sep">/</span><span class="crumb-current">' + esc(sub.title) + '</span>');
  bc.innerHTML = crumbs.join('');
  $$('button[data-crumb]', bc).forEach(b => b.addEventListener('click', () => {
    if (b.dataset.crumb === 'root') enterRoot();
    else if (b.dataset.crumb === 'chapter') {
      state.level = 1; state.activeSectionIndex = null; state.activeSubIndex = null;
      rebuildGraph();
      const h = $('#graphHeading'); if (h) h.textContent = curChapter().title;
    } else if (b.dataset.crumb === 'section') {
      state.level = 2; state.activeSubIndex = null;
      rebuildGraph();
      const h = $('#graphHeading'); if (h) h.textContent = curSection().title;
    }
  }));
  const pill = $('#graphLevelPill');
  if (pill) pill.textContent = state.level === 0 ? '9 章总览' : (state.level === 1 ? '章 → 小标题' : '小标题 → 下一级');
  const back = $('#graphBackBtn');
  if (back) { back.disabled = state.level === 0; back.style.opacity = state.level === 0 ? .45 : 1; }
}
function renderPanel() {
  const titleEl = $('#panelTitle'), descEl = $('#panelDesc'), bodyEl = $('#panelBody'), kicker = $('#panelKicker');
  if (!bodyEl) return;
  const ch = curChapter(), sec = curSection(), sub = curSub();
  if (state.level === 0) {
    if (kicker) kicker.textContent = 'KNOWLEDGE MAP';
    if (titleEl) titleEl.textContent = '九章知识网络';
    if (descEl) descEl.textContent = '把 9 章看作一个 3D 知识星云：拖拽旋转、滚轮缩放，点击任意章节节点进入该章的小标题星群；跨章连线表示知识之间的联系。';
    bodyEl.innerHTML =
      '<div class="panel-meta"><span class="pill">9 章</span><span class="pill">' + DATA.stats.sections + ' 节 / 专题</span><span class="pill">' + DATA.stats.subsections + ' 个知识点</span><span class="pill warm">共 ' + DATA.stats.selfTests + ' 道笔记自测题</span></div>' +
      '<h4>快速进入章节</h4>' +
      DATA.chapters.map(c => '<button class="panel-action" data-panel-chapter="' + c.id + '"><span><b>' + c.num + '</b> ' + esc(c.title) + ' <span class="pill" style="margin-left:4px">' + esc(c.badge) + '</span></span><span class="arrow">→</span></button>').join('') +
      '<h4>使用提示</h4><p class="empty-hint">左侧是 3D 星云：拖拽旋转、滚轮缩放、点击节点逐级展开。九章总览 → 章节小标题 → 知识点星云，点击最末级节点后在右侧查看该小节笔记（表格、Mermaid 流程图、callout 提示都会保留）。</p>' +
      '<h4>考纲范围</h4><p class="empty-hint">' + esc(DATA.meta.examNote) + '</p>';
    $$('[data-panel-chapter]', bodyEl).forEach(b => b.addEventListener('click', () => enterChapter(b.dataset.panelChapter)));
    return;
  }
  if (state.level === 1 && ch) {
    if (kicker) kicker.textContent = 'CHAPTER ' + ch.num;
    if (titleEl) titleEl.textContent = ch.title;
    if (descEl) descEl.textContent = ch.desc;
    bodyEl.innerHTML =
      '<div class="panel-meta"><span class="pill">' + ch.sections.length + ' 节 / 专题</span><span class="pill">' + ch.selfTests.length + ' 道笔记自测题</span><span class="pill ' + (ch.badge === '全考' ? '' : 'warm') + '">' + esc(ch.badge) + '</span></div>' +
      '<h4>小标题（点击进入下一级）</h4>' +
      ch.sections.map((s, i) => '<button class="panel-action" data-panel-section="' + i + '"><span>' + esc(s.title) + '<br><small style="color:var(--ink-3)">' + s.subs.length + ' 个要点</small></span><span class="arrow">→</span></button>').join('') +
      '<h4>本章自测</h4>' +
      '<button class="panel-action" data-goto-ex-notes="' + ch.id + '"><span>前往本章自测题（' + ch.selfTests.length + ' 题）</span><span class="arrow">→</span></button>' +
      '<button class="panel-action" data-open-reader="1"><span>阅读本章完整笔记</span><span class="arrow">→</span></button>';
    $$('[data-panel-section]', bodyEl).forEach(b => b.addEventListener('click', () => enterSection(Number(b.dataset.panelSection))));
    $$('[data-goto-ex-notes]', bodyEl).forEach(b => b.addEventListener('click', () => gotoExercises('notes', b.dataset.gotoExNotes)));
    $$('[data-open-reader]', bodyEl).forEach(b => b.addEventListener('click', openChapterReader));
    return;
  }
  if (state.level === 2 && ch && sec) {
    if (kicker) kicker.textContent = ch.num + ' · ' + ch.short;
    if (sub && state.activeSubIndex != null) {
      if (titleEl) titleEl.textContent = sub.title;
      if (descEl) descEl.textContent = sec.title;
      bodyEl.innerHTML =
        '<div class="panel-meta"><button class="btn small ghost" id="panelBackSubs">← 返回小节列表</button><button class="btn small ghost" id="panelReaderBtn">阅读本章全文</button></div>' +
        '<div class="markdown-body" id="subContent"></div>';
      const sc = $('#subContent');
      sc.innerHTML = renderMarkdown(sub.md || '（暂无内容）');
      renderMermaid(sc);
      const bs = $('#panelBackSubs');
      if (bs) bs.addEventListener('click', () => { state.activeSubIndex = null; drawGraph(); renderPanel(); renderGraphChrome(); });
      const br = $('#panelReaderBtn');
      if (br) br.addEventListener('click', openChapterReader);
    } else {
      if (titleEl) titleEl.textContent = sec.title;
      if (descEl) descEl.textContent = ch.title + ' · 点击下面的知识点查看内容';
      bodyEl.innerHTML =
        '<div class="panel-meta"><span class="pill">' + sec.subs.length + ' 个要点</span><button class="btn small ghost" id="panelBackSecs">← 返回本章小标题</button></div>' +
        '<h4>下一级内容</h4>' +
        sec.subs.map((s, i) => '<button class="panel-action" data-panel-sub="' + i + '"><span>' + esc(s.title) + '</span><span class="arrow">→</span></button>').join('') +
        '<button class="panel-action" data-open-reader="1"><span>阅读本章完整笔记</span><span class="arrow">→</span></button>';
      $$('[data-panel-sub]', bodyEl).forEach(b => b.addEventListener('click', () => selectSub(Number(b.dataset.panelSub))));
      const bs = $('#panelBackSecs');
      if (bs) bs.addEventListener('click', () => {
        state.level = 1; state.activeSectionIndex = null; state.activeSubIndex = null;
        rebuildGraph();
        const h = $('#graphHeading'); if (h) h.textContent = curChapter().title;
      });
      $$('[data-open-reader]', bodyEl).forEach(b => b.addEventListener('click', openChapterReader));
    }
  }
}
function openChapterReader() {
  const ch = curChapter();
  if (!ch) return;
  const rt = $('#readerTitle');
  if (rt) rt.textContent = ch.title + ' · 全文';
  const toc = ch.sections.map((s, i) => '<a href="#reader-sec-' + i + '">' + esc(s.title) + '</a>').join('');
  let html = '<div class="reader-toc">' + toc + '</div>';
  html += '<div class="callout info"><div class="callout-title">' + esc(ch.badge) + '</div><div class="callout-body"><p>' + esc(ch.desc) + '</p><p>考纲：' + esc(DATA.meta.examNote) + '</p></div></div>';
  ch.sections.forEach((s, si) => {
    html += '<h2 id="reader-sec-' + si + '">' + esc(s.title) + '</h2>';
    s.subs.forEach(sub => {
      html += '<h3>' + esc(sub.title) + '</h3>' + renderMarkdown(sub.md || '');
    });
  });
  const body = $('#readerBody');
  body.innerHTML = html;
  openModal('readerModal');
  requestAnimationFrame(() => renderMermaid(body));
}

/* ================= 习题 ================= */
function allNoteExercises() {
  const list = [];
  DATA.chapters.forEach(ch => ch.selfTests.forEach(q => list.push({ ...q, chapterId: ch.id, source: '笔记自测题', mode: 'notes' })));
  return list;
}
function allCourseExercises() {
  const list = [];
  DATA.courseware.chapters.forEach(cw => cw.exercises.forEach(e => list.push({ ...e, chapterId: cw.chapterId, source: e.source || '课件归纳题', mode: 'course' })));
  return list;
}
function gotoExercises(mode, chapterId, targetId) {
  state.exerciseMode = mode || 'notes';
  state.exerciseChapter = chapterId || 'all';
  state.exerciseSearch = '';
  state.onlyUnmastered = false;
  state.exerciseIndex = 0;
  state.exerciseTargetId = targetId || null;
  const inp = $('#exerciseSearch'); if (inp) inp.value = '';
  const only = $('#onlyUnmastered'); if (only) only.checked = false;
  switchView('exercises');
}
function setExerciseMode(mode) {
  state.exerciseMode = mode;
  state.exerciseChapter = 'all';
  state.exerciseSearch = '';
  state.exerciseIndex = 0;
  state.exerciseTargetId = null;
  const inp = $('#exerciseSearch'); if (inp) inp.value = '';
  renderExercises();
}
function renderExerciseSummary(pulseMastered) {
  const el = $('#exerciseSummary');
  if (!el) return;
  const notes = allNoteExercises(), course = allCourseExercises();
  const mastered = notes.filter(e => isMastered(e.id)).length;
  el.innerHTML =
    '<div class="summary-box"><b>' + notes.length + '</b><span>笔记自测题</span></div>' +
    '<div class="summary-box"><b>' + course.length + '</b><span>课件归纳题</span></div>' +
    '<div class="summary-box"><b class="' + (pulseMastered ? 'bump' : '') + '">' + mastered + '/' + notes.length + '</b><span>已掌握</span></div>';
}
function renderExercises() {
  const listEl = $('#exerciseList');
  if (!listEl) return;
  renderExerciseSummary();
  const mode = state.exerciseMode || 'notes';
  $$('#exerciseModeTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  const chapterSel = $('#exerciseChapterSelect');
  const onlyLabel = $('#onlyUnmastered') ? $('#onlyUnmastered').closest('label') : null;
  const pager = $('#exercisePager');
  if (mode === 'reviews') {
    if (onlyLabel) onlyLabel.style.display = 'none';
    if (pager) pager.style.display = 'none';
    const cwsAll = DATA.courseware.chapters;
    if (state.exerciseChapter !== 'all' && !cwsAll.some(c => c.chapterId === state.exerciseChapter)) state.exerciseChapter = 'all';
    if (chapterSel) {
      chapterSel.innerHTML = '<option value="all">全部（' + cwsAll.length + '）</option>' + cwsAll.map(c => '<option value="' + c.chapterId + '">' + esc(c.title) + '（' + c.reviews.length + '）</option>').join('');
      chapterSel.value = state.exerciseChapter;
    }
    const q = state.exerciseSearch.trim().toLowerCase();
    let cws = DATA.courseware.chapters.filter(c => state.exerciseChapter === 'all' || c.chapterId === state.exerciseChapter);
    cws = cws.filter(c => !q || (c.title + ' ' + c.reviews.map(r => r.text).join(' ') + ' ' + (c.pages || '')).toLowerCase().includes(q));
    listEl.innerHTML = cws.length ? cws.map(c => {
      const terms = DATA.glossary.filter(g => g.chapterId === c.chapterId && g.sources.some(s => s.indexOf('课件') === 0));
      return '<div class="cw-card">' +
        '<h3>' + esc(c.title) + '</h3><div class="cw-pages">' + esc(c.pages) + '</div>' +
        '<div class="cw-reviews">' + c.reviews.map(r => '<div class="cw-review"><b>PDF 第 ' + r.page + ' 页 · Review</b><br>' + inlineMd(r.text) + '</div>').join('') + '</div>' +
        (terms.length ? '<div class="panel-kicker">课件专业词汇</div><div class="cw-vocab">' + terms.map(t => '<span class="cw-term">' + esc(t.en) + ' · ' + esc(t.zh) + '</span>').join('') + '</div>' : '') +
        '</div>';
    }).join('') : '<div class="review-card">没有匹配的课件复习要点。</div>';
    return;
  }
  if (onlyLabel) onlyLabel.style.display = '';
  const all = mode === 'notes' ? allNoteExercises() : allCourseExercises();
  const chips = mode === 'notes' ? DATA.chapters : DATA.courseware.chapters;
  const validChapter = state.exerciseChapter === 'all' || chips.some(c => (c.id || c.chapterId) === state.exerciseChapter);
  if (!validChapter) state.exerciseChapter = 'all';
  if (chapterSel) {
    chapterSel.innerHTML = '<option value="all">全部（' + all.length + '）</option>' + chips.map(c => {
      const cid = c.id || c.chapterId;
      const cnt = all.filter(e => e.chapterId === cid).length;
      return '<option value="' + cid + '">' + esc(c.title) + '（' + cnt + '）</option>';
    }).join('');
    chapterSel.value = state.exerciseChapter;
  }
  const q = state.exerciseSearch.trim().toLowerCase();
  const filtered = all.filter(e => {
    if (state.exerciseChapter !== 'all' && e.chapterId !== state.exerciseChapter) return false;
    if (state.onlyUnmastered && mode === 'notes' && isMastered(e.id)) return false;
    if (q) {
      const text = (e.q + ' ' + e.a + ' ' + (e.source || '')).toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });
  if (state.exerciseTargetId) {
    const ti = filtered.findIndex(e => e.id === state.exerciseTargetId);
    if (ti >= 0) state.exerciseIndex = ti;
    state.exerciseTargetId = null;
  }
  if (!filtered.length) {
    listEl.innerHTML = '<div class="review-card">没有匹配的题目。试试更换章节或关键词。</div>';
    if (pager) pager.style.display = 'none';
    return;
  }
  if (pager) pager.style.display = '';
  state.exerciseIndex = Math.max(0, Math.min(Number(state.exerciseIndex) || 0, filtered.length - 1));
  const idx = state.exerciseIndex;
  const e = filtered[idx];
  const jump = $('#exerciseJump');
  if (jump) {
    jump.innerHTML = filtered.map((item, i) => '<option value="' + i + '">Q' + (i + 1) + ' · ' + esc((chapterById[item.chapterId] || {}).short || chapterLabel[item.chapterId] || '') + '</option>').join('');
    jump.value = String(idx);
  }
  const prog = $('#exerciseProgress');
  if (prog) prog.textContent = '第 ' + (idx + 1) + ' / ' + filtered.length + ' 题';
  const prev = $('#exercisePrev'), next = $('#exerciseNext');
  if (prev) prev.disabled = filtered.length <= 1;
  if (next) next.disabled = filtered.length <= 1;
  if (pager) pager.dataset.total = String(filtered.length);
  const exDir = Number(state._exNavDir) || 0;
  state._exNavDir = 0;
  listEl.innerHTML = renderExerciseCard(e, idx, mode);
  const card = listEl.querySelector('.ex-card');
  if (card && exDir) card.classList.add(exDir > 0 ? 'enter-right' : 'enter-left');
  if (card) {
    const toggle = card.querySelector('.ex-toggle');
    if (toggle) toggle.addEventListener('click', () => {
      if (card.classList.contains('open')) {
        card.classList.remove('open');
        toggle.textContent = '显示答案';
      } else {
        ensureAnswer(card, e);
        card.classList.add('open');
        toggle.textContent = '收起答案';
        requestAnimationFrame(() => renderMermaid(card.querySelector('.ex-answer')));
      }
    });
    const cb = card.querySelector('.ex-mastered input');
    if (cb) cb.addEventListener('change', () => {
      toggleMastered(e.id, cb.checked);
      card.classList.toggle('mastered', cb.checked);
      renderExerciseSummary(true);
      if (state.onlyUnmastered) renderExercises();
    });
  }
}
function moveExercise(delta) {
  const pager = $('#exercisePager');
  const total = Number(pager && pager.dataset.total) || 0;
  if (total <= 0) return;
  state.exerciseIndex = ((Number(state.exerciseIndex) || 0) + delta + total) % total;
  state._exNavDir = delta > 0 ? 1 : -1;
  renderExercises();
}
function e_by_id(id, mode) {
  return (mode === 'notes' ? allNoteExercises() : allCourseExercises()).find(x => x.id === id);
}
function ensureAnswer(card, e) {
  const box = card.querySelector('.ex-answer');
  if (!box || box.dataset.rendered === '1') return;
  box.dataset.rendered = '1';
  const ans = (e ? e.a : '（无）').replace(/\[!success\]-/g, '[!success]+');
  box.innerHTML = '<div class="ex-answer-inner"><div class="ex-answer-label">参考答案</div><div class="markdown-body">' + renderMarkdown(ans) + '</div></div>';
}
function renderExerciseCard(e, idx, mode) {
  const ch = chapterById[e.chapterId] || { short: chapterLabel[e.chapterId] || '' };
  const mastered = mode === 'notes' && isMastered(e.id);
  return '<article class="ex-card ex-single ' + (mastered ? 'mastered' : '') + '" data-id="' + esc(e.id) + '">' +
    '<div class="ex-single-top"><span class="ex-num">Q' + (idx + 1) + '</span><div class="ex-q">' + renderMarkdown(e.q) + '</div></div>' +
    '<div class="ex-meta"><span class="ex-source">' + esc(ch.short || chapterLabel[e.chapterId] || '') + '</span>' +
    '<span class="ex-source">' + esc(e.source || (mode === 'notes' ? '笔记自测题' : '课件归纳')) + '</span></div>' +
    '<div class="ex-actions"><button class="ex-toggle" type="button">显示答案</button>' +
    (mode === 'notes' ? '<label class="ex-mastered"><input type="checkbox" ' + (mastered ? 'checked' : '') + '> 已掌握</label>' : '') +
    '</div><div class="ex-answer"></div></article>';
}
function initExercises() {
  const tabs = $('#exerciseModeTabs');
  if (tabs) tabs.addEventListener('click', e => {
    const b = e.target.closest('.seg-btn');
    if (b) setExerciseMode(b.dataset.mode);
  });
  const search = $('#exerciseSearch');
  if (search) search.addEventListener('input', e => { state.exerciseSearch = e.target.value; state.exerciseIndex = 0; state.exerciseTargetId = null; renderExercises(); });
  const only = $('#onlyUnmastered');
  if (only) only.addEventListener('change', e => { state.onlyUnmastered = e.target.checked; state.exerciseIndex = 0; state.exerciseTargetId = null; renderExercises(); });
  const chapterSel = $('#exerciseChapterSelect');
  if (chapterSel) chapterSel.addEventListener('change', e => { state.exerciseChapter = e.target.value; state.exerciseIndex = 0; state.exerciseTargetId = null; renderExercises(); });
  const jump = $('#exerciseJump');
  if (jump) jump.addEventListener('change', e => { const oldIdx = Number(state.exerciseIndex) || 0; const nv = Number(e.target.value) || 0; state.exerciseIndex = nv; state._exNavDir = nv >= oldIdx ? 1 : -1; renderExercises(); });
  const prev = $('#exercisePrev'); if (prev) prev.addEventListener('click', () => moveExercise(-1));
  const next = $('#exerciseNext'); if (next) next.addEventListener('click', () => moveExercise(1));
  document.addEventListener('keydown', e => {
    if (state.view !== 'exercises' || state.exerciseMode === 'reviews') return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const el = document.activeElement;
    if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
    e.preventDefault();
    moveExercise(e.key === 'ArrowRight' ? 1 : -1);
  });
  renderExerciseSummary();
}

/* ================= 词汇 ================= */
function initGlossary() {
  const sel = $('#glossaryChapterSelect');
  if (sel) {
    const opts = [['all', '全部'], ['intro', '绪论'], ...DATA.chapters.map(c => [c.id, c.short || c.title])];
    sel.innerHTML = opts.map(o => '<option value="' + o[0] + '">' + esc(o[1]) + '</option>').join('');
    sel.value = state.glossaryChapter || 'all';
    sel.addEventListener('change', () => { state.glossaryChapter = sel.value; renderGlossary(); });
  }
  const search = $('#glossarySearch');
  if (search) search.addEventListener('input', e => { state.glossarySearch = e.target.value; renderGlossary(); });
  const mask = $('#glossaryMask');
  if (mask) {
    mask.checked = !!state.glossaryMask;
    mask.addEventListener('change', e => { state.glossaryMask = e.target.checked; renderGlossary(); });
  }
  const reset = $('#glossaryOpenAll');
  if (reset) reset.addEventListener('click', () => {
    state.glossarySearch = ''; state.glossaryChapter = 'all'; state.glossaryMask = false;
    const s = $('#glossarySearch'); if (s) s.value = '';
    const sel2 = $('#glossaryChapterSelect'); if (sel2) sel2.value = 'all';
    const m = $('#glossaryMask'); if (m) m.checked = false;
    renderGlossary();
  });
  const listEl = $('#glossaryList');
  if (listEl) listEl.addEventListener('click', ev => {
    const srcBtn = ev.target.closest('.g-src-link');
    if (srcBtn) {
      ev.preventDefault();
      if (srcBtn.dataset.srcKind === 'courseware') switchView('courseware');
      else if (srcBtn.dataset.srcKind === 'chapter' && srcBtn.dataset.ch) { switchView('graph'); enterChapter(srcBtn.dataset.ch); }
      return;
    }
    const row = ev.target.closest('.gloss-row');
    if (row && state.glossaryMask) row.classList.toggle('revealed');
  });
}
function normalizeEn(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
function renderGlossary() {
  const listEl = $('#glossaryList');
  if (!listEl) return;
  const q = state.glossarySearch.trim();
  const qn = normalizeEn(q);
  if (state.glossaryChapter !== 'all' && state.glossaryChapter !== 'intro' && !chapterById[state.glossaryChapter]) state.glossaryChapter = 'all';
  const sel = $('#glossaryChapterSelect'); if (sel) sel.value = state.glossaryChapter;
  const list = DATA.glossary.filter(g => {
    if (state.glossaryChapter !== 'all' && g.chapterId !== state.glossaryChapter) return false;
    if (!q) return true;
    return normalizeEn(g.zh + ' ' + g.en + ' ' + g.sources.join(' ')).includes(qn);
  });
  const sum = $('#glossarySummary');
  if (sum) sum.innerHTML = '共 <b>' + list.length + '</b> 条';
  const table = $('#glossaryTable');
  if (table) table.classList.toggle('masked', !!state.glossaryMask);
  if (!list.length) {
    listEl.innerHTML = '<tr><td colspan="3" class="gloss-empty">没有匹配的词汇，试试中文或英文关键词。</td></tr>';
    return;
  }
  const hl = (text) => {
    const t = String(text);
    if (!q) return esc(t);
    const idx = t.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return esc(t);
    return esc(t.slice(0, idx)) + '<mark>' + esc(t.slice(idx, idx + q.length)) + '</mark>' + esc(t.slice(idx + q.length));
  };
  listEl.innerHTML = list.map(g => {
    const srcs = g.sources.map(src => {
      if (src === '教材') return '<span class="g-src-text">教材</span>';
      if (src.indexOf('课件') === 0) return '<button class="g-src-link" type="button" data-src-kind="courseware">' + esc(src) + ' ↗</button>';
      if (src === '笔记') return '<button class="g-src-link" type="button" data-src-kind="chapter" data-ch="' + esc(g.chapterId) + '">笔记 ↗</button>';
      return '<span class="g-src-text">' + esc(src) + '</span>';
    }).join('<span class="g-src-sep"> / </span>');
    return '<tr class="gloss-row" data-chapter="' + esc(g.chapterId) + '">' +
      '<td class="g-en">' + hl(g.en) + '</td>' +
      '<td class="g-zh"><span class="zh-text">' + hl(g.zh) + '</span></td>' +
      '<td class="g-src">' + srcs + '</td></tr>';
  }).join('');
}

/* ================= 课件 ================= */
function cwKind(text) {
  const t = String(text || '');
  if (/^Specialized vocabulary/i.test(t)) return 'Specialized vocabulary';
  if (/^随堂测/.test(t)) return '随堂测';
  if (/^Review/i.test(t)) return 'Review';
  return '课件要点';
}
function coursewareViews() {
  const cw = DATA.courseware;
  const slides = window.PHYSIO_SLIDES || {};
  const introTerms = DATA.glossary.filter(g => g.chapterId === 'intro' && g.sources.some(s => s.indexOf('课件') === 0));
  const views = [{
    id: 'intro', title: '绪论', hint: '课件 PDF 第 49 页 · Specialized vocabulary',
    pages: [{ page: 49, kind: 'Specialized vocabulary', text: 'Specialized vocabulary', terms: introTerms }]
  }];
  cw.chapters.forEach(c => {
    views.push({
      id: c.chapterId, title: c.title, hint: c.pages, chapterId: c.chapterId,
      pages: c.reviews.map(r => ({ page: r.page, kind: cwKind(r.text), text: r.text }))
    });
  });
  views.push({ id: 'rest', title: '第 5～10 章', hint: '课件未覆盖', pages: [], note: '11.1 课件只到第 4 章。第 5～10 章的内容、自测题与词汇可在「章节习题」和「双语词汇」中按章查看。' });
  return views;
}
function renderCourseware() {
  const cw = DATA.courseware;
  const noteEl = $('#coursewareNote');
  if (noteEl) noteEl.innerHTML = '<b>课件说明：</b>' + inlineMd(cw.note) + '<br>下面按章节切换，直接展示上文引用的 PDF 原页图片与文字整理；点击图片可放大查看原页。';
  const meta = $('#coursewareMeta');
  if (meta) meta.innerHTML = '<span class="pill">' + esc(cw.file) + '</span><span class="pill">共 ' + cw.pages + ' 页</span><span class="pill">' + esc(cw.coverage) + '</span>';
  const views = coursewareViews();
  const slides = window.PHYSIO_SLIDES || {};
  const summary = $('#coursewareSummary');
  if (summary) summary.innerHTML =
    '<div class="summary-box"><b>' + Object.keys(slides).length + '</b><span>原页图片</span></div>' +
    '<div class="summary-box"><b>' + views.filter(v => v.pages.length).length + '</b><span>覆盖章节</span></div>' +
    '<div class="summary-box"><b>' + cw.pages + '</b><span>课件总页</span></div>';
  let idx = views.findIndex(v => v.id === state.coursewareChapter);
  if (idx < 0) { idx = 0; state.coursewareChapter = views[0].id; }
  const v = views[idx];
  const tabs = $('#coursewareTabs');
  if (tabs) tabs.innerHTML = views.map((x, i) => '<button class="chip cw-tab' + (i === idx ? ' active' : '') + '" type="button" data-cw-chapter="' + esc(x.id) + '">' + esc(x.title) + '</button>').join('');
  const prog = $('#coursewareProgress');
  if (prog) prog.textContent = '第 ' + (idx + 1) + ' / ' + views.length + ' 章';
  const prev = $('#coursewarePrev'), next = $('#coursewareNext');
  if (prev) prev.disabled = idx <= 0;
  if (next) next.disabled = idx >= views.length - 1;
  const box = $('#coursewarePage');
  if (!box) return;
  let html = '<article class="cw-card cw-page-card"><div class="cw-page-head"><div><h3>' + esc(v.title) + '</h3><div class="cw-pages">' + esc(v.hint || '') + (v.pages.length ? ' · 本章共 ' + v.pages.length + ' 页原页' : '') + '</div></div>' +
    (v.chapterId ? '<button class="btn small ghost" data-cw-ex="' + v.chapterId + '">去做课件归纳题 →</button>' : '') + '</div>';
  if (!v.pages.length) {
    html += '<div style="padding:0 24px 24px"><p class="cw-uncovered">' + esc(v.note || '') + '</p></div>';
  } else {
    html += '<div class="cw-slides">' + v.pages.map(pg => {
      const img = slides[pg.page];
      const terms = pg.terms || [];
      const caption = pg.page === 49 && terms.length
        ? '<span class="cw-uncovered" style="font-size:15px">' + terms.map(t => esc(t.en) + ' ' + esc(t.zh)).join('；') + '</span>'
        : inlineMd(pg.text);
      return '<figure class="cw-slide">' +
        '<div class="cw-slide-head"><span class="cw-page-tag">PDF 第 ' + pg.page + ' 页</span><span class="cw-kind">' + esc(pg.kind) + '</span><span class="cw-zoom-hint">点击图片放大 ↗</span></div>' +
        '<button class="cw-slide-btn" type="button" data-slide-page="' + pg.page + '" aria-label="放大查看 PDF 第 ' + pg.page + ' 页">' +
          (img ? '<img src="' + img + '" alt="PDF 第 ' + pg.page + ' 页 · ' + esc(pg.kind) + '" loading="lazy">' : '<div class="cw-missing">未找到 PDF 第 ' + pg.page + ' 页图片</div>') +
        '</button>' +
        '<figcaption class="cw-review">' + caption + '</figcaption>' +
        (terms.length && pg.page !== 49 ? '<div class="cw-vocab" style="padding:0 20px 18px">' + terms.map(t => '<span class="cw-term">' + esc(t.en) + ' · ' + esc(t.zh) + '</span>').join('') + '</div>' : '') +
      '</figure>';
    }).join('') + '</div>';
  }
  html += '</article>';
  box.innerHTML = html;
}
function initCourseware() {
  const tabs = $('#coursewareTabs');
  if (tabs) tabs.addEventListener('click', e => {
    const b = e.target.closest('[data-cw-chapter]');
    if (b) { state.coursewareChapter = b.dataset.cwChapter; renderCourseware(); }
  });
  const prev = $('#coursewarePrev'), next = $('#coursewareNext');
  const step = d => {
    const views = coursewareViews();
    let i = views.findIndex(v => v.id === state.coursewareChapter);
    if (i < 0) i = 0;
    i = Math.max(0, Math.min(views.length - 1, i + d));
    state.coursewareChapter = views[i].id;
    renderCourseware();
  };
  if (prev) prev.addEventListener('click', () => step(-1));
  if (next) next.addEventListener('click', () => step(1));
  const box = $('#coursewarePage');
  if (box) box.addEventListener('click', e => {
    const slideBtn = e.target.closest('.cw-slide-btn');
    if (slideBtn) {
      const page = Number(slideBtn.dataset.slidePage);
      const img = (window.PHYSIO_SLIDES || {})[page];
      if (img) {
        $('#slideModalImg').src = img;
        $('#slideModalImg').alt = 'PDF 第 ' + page + ' 页 课件原页';
        $('#slideModalTitle').textContent = 'PDF 第 ' + page + ' 页 · 课件原页';
        openModal('slideModal');
      }
      return;
    }
    const exBtn = e.target.closest('[data-cw-ex]');
    if (exBtn) gotoExercises('course', exBtn.dataset.cwEx);
  });
}

/* ================= 搜索 ================= */
let SEARCH_INDEX = null;
function initSearch() {
  const open = $('#openSearch');
  if (open) open.addEventListener('click', () => {
    openModal('searchModal');
    setTimeout(() => {
      const el = $('#globalSearchInput');
      if (el) { el.focus(); el.select(); }
    }, 30);
  });
  const inp = $('#globalSearchInput');
  if (inp) inp.addEventListener('input', () => runSearch(inp.value));
  runSearch('');
}
function searchIndex() {
  const items = [];
  DATA.chapters.forEach(ch => {
    items.push({ type: 'chapter', title: ch.title, sub: ch.desc, chapterId: ch.id, text: (ch.title + ' ' + ch.short + ' ' + ch.desc).toLowerCase() });
    ch.sections.forEach((sec, si) => {
      items.push({ type: 'section', title: sec.title, sub: ch.title, chapterId: ch.id, sectionIndex: si, text: (sec.title + ' ' + ch.title).toLowerCase() });
      sec.subs.forEach((sub, subi) => {
        items.push({ type: 'sub', title: sub.title, sub: ch.title + ' / ' + sec.title, chapterId: ch.id, sectionIndex: si, subIndex: subi, text: (sub.title + ' ' + sub.md.slice(0, 700) + ' ' + ch.title).toLowerCase() });
      });
    });
  });
  allNoteExercises().forEach(e => items.push({ type: 'exercise', title: e.q.replace(/\*+/g, '').slice(0, 90), sub: (chapterById[e.chapterId] || {}).short || '笔记自测题', chapterId: e.chapterId, mode: 'notes', key: e.id, text: (e.q + ' ' + e.a).toLowerCase() }));
  allCourseExercises().forEach(e => items.push({ type: 'exercise', title: e.q.slice(0, 90), sub: (chapterById[e.chapterId] || {}).short || '课件', chapterId: e.chapterId, mode: 'course', key: e.id, text: (e.q + ' ' + e.a).toLowerCase() }));
  DATA.glossary.forEach(g => items.push({ type: 'glossary', title: g.zh, sub: g.en, chapterId: g.chapterId, text: (g.zh + ' ' + g.en).toLowerCase() }));
  return items;
}
function runSearch(q) {
  if (!SEARCH_INDEX) SEARCH_INDEX = searchIndex();
  const box = $('#searchResults');
  if (!box) return;
  const query = q.trim().toLowerCase();
  if (!query) {
    box.innerHTML = '<div class="empty-hint" style="padding:10px 2px">输入关键词，可搜索章节、小标题、知识点正文、习题与中英词汇。例如：动作电位、cell membrane、ACh。</div>';
    return;
  }
  const groups = { chapter: [], section: [], sub: [], exercise: [], glossary: [] };
  for (const it of SEARCH_INDEX) {
    if (it.text.includes(query)) {
      if (it.type === 'chapter' || groups[it.type].length < 8) groups[it.type].push(it);
    }
  }
  const labels = { chapter: '章节', section: '小标题', sub: '知识点', exercise: '习题', glossary: '词汇' };
  let html = '', total = 0;
  Object.keys(groups).forEach(type => {
    const arr = groups[type];
    if (!arr.length) return;
    total += arr.length;
    html += '<div class="search-group-title">' + labels[type] + '（' + arr.length + '）</div>';
    arr.slice(0, 8).forEach(it => {
      const idx = SEARCH_INDEX.indexOf(it);
      html += '<button class="search-item" data-s-idx="' + idx + '"><span>' + esc(it.title) + '</span><small>' + esc(it.sub || '') + '</small></button>';
    });
  });
  if (!total) {
    box.innerHTML = '<div class="empty-hint" style="padding:10px 2px">没有找到匹配内容，试试更短的关键词。</div>';
    return;
  }
  box.innerHTML = html;
  $$('.search-item', box).forEach(btn => btn.addEventListener('click', () => {
    const it = SEARCH_INDEX[Number(btn.dataset.sIdx)];
    closeModal('searchModal');
    handleSearchPick(it);
  }));
}
function handleSearchPick(it) {
  if (it.type === 'chapter') { switchView('graph'); enterChapter(it.chapterId); }
  else if (it.type === 'section') { switchView('graph'); enterChapter(it.chapterId); enterSection(it.sectionIndex); }
  else if (it.type === 'sub') { switchView('graph'); enterChapter(it.chapterId); enterSection(it.sectionIndex); selectSub(it.subIndex); }
  else if (it.type === 'exercise') gotoExercises(it.mode, it.chapterId, it.key);
  else if (it.type === 'glossary') {
    state.glossarySearch = it.title;
    state.glossaryChapter = 'all';
    const sel = $('#glossaryChapterSelect'); if (sel) sel.value = 'all';
    const inp = $('#glossarySearch'); if (inp) inp.value = it.title;
    switchView('glossary');
    renderGlossary();
  }
}

/* ================= 启动 ================= */
function init() {
  initHeroStats();
  renderChapterGrid();
  initGraph();
  initExercises();
  initGlossary();
  initCourseware();
  initSearch();
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
  const brand = $('#brandHome');
  if (brand) brand.addEventListener('click', () => switchView('home'));
  const hg = $('#heroGraphBtn'); if (hg) hg.addEventListener('click', () => switchView('graph'));
  const he = $('#heroExerciseBtn'); if (he) he.addEventListener('click', () => gotoExercises('notes', 'all'));
  $$('[data-goto]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.goto)));
  $$('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.dataset.close)));
  $$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) closeModal(m.id); }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').forEach(m => closeModal(m.id)); });
  const rb = $('#readerBackToGraph');
  if (rb) rb.addEventListener('click', () => { closeModal('readerModal'); switchView('graph'); });
  document.addEventListener('click', e => {
    const fig = e.target.closest('.fig-zoom');
    if (fig) {
      const key = fig.dataset.figKey;
      const item = (window.PHYSIO_ATLAS || {})[key];
      const src = typeof item === 'string' ? item : (item && item.src);
      if (!src) return;
      const img = $('#slideModalImg'), title = $('#slideModalTitle');
      if (img) { img.src = src; img.alt = fig.dataset.figCaption || '教材插图'; }
      if (title) title.textContent = '教材插图 · ' + (fig.dataset.figCaption || '');
      openModal('slideModal');
    }
  });
  initHeroNetwork();
  renderGraphChrome();
  initTopbarScroll();
  requestAnimationFrame(() => updateNavPill(false));
  window.addEventListener('resize', () => updateNavPill(false));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => updateNavPill(false));
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
