/* 3D word-nebula knowledge map (Three.js r128 + OrbitControls) */
(function () {
  'use strict';
  if (!window.THREE) return;
  const THREE = window.THREE;
  const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC","Noto Serif SC",sans-serif';
  const shared = { star: null, glow: {} };

  function parseHex(hex) {
    if (!hex) return [143, 196, 148];
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    if (isNaN(n)) return [143, 196, 148];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, a) {
    const c = parseHex(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function mixWhite(hex, t) {
    const c = parseHex(hex);
    return 'rgb(' + Math.round(c[0] + (255 - c[0]) * t) + ',' +
      Math.round(c[1] + (255 - c[1]) * t) + ',' +
      Math.round(c[2] + (255 - c[2]) * t) + ')';
  }

  function getStarTexture() {
    if (shared.star) return shared.star;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,.92)');
    g.addColorStop(0.42, 'rgba(214,244,206,.42)');
    g.addColorStop(1, 'rgba(214,244,206,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    shared.star = tex;
    return tex;
  }

  function getGlowTexture(color) {
    const key = color || '#9bd3a4';
    if (shared.glow[key]) return shared.glow[key];
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, rgba(key, 0.95));
    g.addColorStop(0.16, rgba(key, 0.55));
    g.addColorStop(0.42, rgba(key, 0.16));
    g.addColorStop(1, rgba(key, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    shared.glow[key] = tex;
    return tex;
  }

  function makeCloudTexture(color, seed) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.globalCompositeOperation = 'lighter';
    const blobs = 5;
    for (let i = 0; i < blobs; i++) {
      const ang = seed * 1.7 + i * 1.31;
      const bx = 128 + Math.cos(ang) * (18 + (i % 3) * 16);
      const by = 128 + Math.sin(ang * 1.4) * (16 + (i % 2) * 20);
      const br = 62 + ((i * 37 + seed * 19) % 34);
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, rgba(color, 0.36));
      g.addColorStop(0.45, rgba(color, 0.13));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  function splitLines(text, maxChars) {
    const src = String(text || '');
    const rawChars = Array.from(src);
    const total = rawChars.length;
    let lines = [];
    if (!src.includes('\n') && total > maxChars) {
      const nLines = Math.min(3, Math.ceil(total / maxChars));
      const per = Math.ceil(total / nLines);
      let idx = 0;
      for (let i = 0; i < nLines && idx < total; i++) {
        let take = Math.min(per, total - idx);
        if (i === nLines - 1) take = total - idx;
        lines.push(rawChars.slice(idx, idx + take).join(''));
        idx += take;
      }
      // 末行若仅剩 1 个字符，从前一行借一个字，避免孤字
      if (lines.length > 1 && Array.from(lines[lines.length - 1]).length === 1) {
        const prev = Array.from(lines[lines.length - 2]);
        if (prev.length > 2) {
          lines[lines.length - 1] = prev.pop() + lines[lines.length - 1];
          lines[lines.length - 2] = prev.join('');
        }
      }
      return lines;
    }
    const chars = rawChars;
    let cur = '';
    for (const ch of chars) {
      if (ch === '\n') { lines.push(cur); cur = ''; continue; }
      if (cur.length >= maxChars && !/[，。；：、）】》」』？！,.!?;:)]/.test(ch)) {
        lines.push(cur);
        cur = ch;
      } else {
        cur += ch;
      }
    }
    if (cur) lines.push(cur);
    if (lines.length > 3) {
      const rest = lines.slice(2).join('');
      lines.length = 3;
      lines[2] = rest.slice(0, Math.max(1, maxChars - 1)) + '…';
    }
    return lines;
  }

  function makeTextTexture(node, level) {
    let fontSize = level === 0 ? 64 : (level === 1 ? 52 : 45);
    if (node.hub) fontSize *= 1.14;
    const maxChars = node.hub ? 8 : (level === 0 ? 7 : (level === 1 ? 8 : 9));
    const lines = splitLines(node.label, maxChars);
    const weight = (level === 0 || node.hub) ? '700' : '600';
    const font = weight + ' ' + Math.round(fontSize) + 'px ' + FONT;
    const badgeH = node.num ? fontSize * 0.52 : 0;
    const pad = fontSize * 0.5;
    const lineH = fontSize * 1.16;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = font;
    let maxW = 1;
    lines.forEach(l => { maxW = Math.max(maxW, probe.measureText(l).width); });
    const c = document.createElement('canvas');
    c.width = Math.max(32, Math.ceil(maxW + pad * 2));
    c.height = Math.max(32, Math.ceil(lines.length * lineH + pad * 2 + badgeH));
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const color = node.color || '#9dd3a2';
    if (node.num) {
      ctx.font = '700 ' + Math.round(fontSize * 0.32) + 'px ' + FONT;
      ctx.fillStyle = 'rgba(222,246,213,.78)';
      ctx.shadowColor = rgba(color, 0.7);
      ctx.shadowBlur = fontSize * 0.16;
      ctx.fillText(String(node.num), c.width / 2, pad + badgeH * 0.35);
    }
    const startY = pad + badgeH;
    lines.forEach((line, i) => {
      const yy = startY + lineH * i + lineH / 2;
      ctx.save();
      ctx.font = font;
      ctx.shadowColor = rgba(color, 0.95);
      ctx.shadowBlur = fontSize * 0.33;
      ctx.fillStyle = 'rgba(255,255,255,.94)';
      ctx.fillText(line, c.width / 2, yy);
      ctx.fillText(line, c.width / 2, yy);
      ctx.restore();
      const grad = ctx.createLinearGradient(0, yy - lineH * 0.5, 0, yy + lineH * 0.5);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, mixWhite(color, 0.7));
      ctx.fillStyle = grad;
      ctx.fillText(line, c.width / 2, yy);
    });
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return { texture: tex, aspect: c.width / c.height, hScale: c.height / fontSize };
  }

  function WordNebula(opts) {
    this.canvas = opts.canvas;
    this.stage = opts.stage || (opts.canvas && opts.canvas.parentElement);
    this.interactive = opts.interactive !== false;
    this.mode = opts.mode || 'graph';
    this.visible = opts.visible !== false;
    this.onPick = opts.onPick || function () {};
    this.tipHtml = opts.tipHtml || function (node) { return node.label; };
    this.sprites = [];
    this.ownedTextures = [];
    this.flowPoints = null;
    this.flows = [];
    this.hoverId = null;
    this.selectedId = null;
    this._fitRadius = 2.6;
    this._fitDone = false;
    this._userMoved = false;
    this._w = 0;
    this._h = 0;
    this._dragInfo = null;
    this._ray = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._loop = this._loop.bind(this);
    this._init();
  }

  WordNebula.prototype._init = function () {
    const canvas = this.canvas;
    if (!canvas || !this.stage) return;
    this.renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    if ('outputEncoding' in this.renderer) this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 160);
    this.camera.position.set(0, 0.35, 8.5);
    this.camera.lookAt(0, 0, 0);
    if (this.interactive && THREE.OrbitControls) {
      this.controls = new THREE.OrbitControls(this.camera, canvas);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.rotateSpeed = 0.55;
      this.controls.zoomSpeed = 0.72;
      this.controls.enablePan = false;
      this.controls.enableZoom = true;
      this.controls.minDistance = 3.8;
      this.controls.maxDistance = 14;
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 0.38;
      this.controls.target.set(0, 0, 0);
      this.controls.addEventListener('start', () => {
        this._userMoved = true;
        canvas.classList.add('dragging');
        this._hideTip();
      });
      this.controls.addEventListener('end', () => {
        canvas.classList.remove('dragging');
      });
    }
    this.content = new THREE.Group();
    this.scene.add(this.content);
    this.bg = new THREE.Group();
    this.bg.renderOrder = -3;
    this.scene.add(this.bg);
    this._buildBackground();
    if (this.interactive) {
      const tip = document.createElement('div');
      tip.className = 'graph-tip';
      tip.style.display = 'none';
      this.stage.appendChild(tip);
      this.tipEl = tip;
      this._bindEvents();
    }
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    if (window.ResizeObserver) {
      try {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(this.stage);
      } catch (e) { /* ignore */ }
    }
    requestAnimationFrame(this._loop);
  };

  WordNebula.prototype._buildBackground = function () {
    const star = getStarTexture();
    const makeStars = (count, rMin, rMax, size, opacity, colors) => {
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const r = rMin + Math.random() * (rMax - rMin);
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
        pos[i * 3 + 1] = r * Math.cos(ph) * 0.72;
        pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th) - 2;
        const c = parseHex(colors[(Math.random() * colors.length) | 0]);
        col[i * 3] = c[0] / 255; col[i * 3 + 1] = c[1] / 255; col[i * 3 + 2] = c[2] / 255;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: size, map: star, transparent: true, opacity: opacity, depthWrite: false,
        depthTest: false, blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
      });
      const points = new THREE.Points(geo, mat);
      points.renderOrder = -3;
      this.bg.add(points);
      return points;
    };
    this.starLayers = [
      makeStars(720, 10, 30, 0.13, 0.78, ['#ffffff', '#d6f2cb', '#e8f7ff', '#f4ecc0', '#b7e3c3']),
      makeStars(160, 5.5, 12, 0.075, 0.55, ['#ffffff', '#c8efc0', '#e6ddff'])
    ];
    const dustColors = ['#3f9467', '#2f857a', '#7db775', '#9ad48d', '#4e8b9c', '#2f6e59'];
    this.dusts = [];
    for (let i = 0; i < 10; i++) {
      const tex = makeCloudTexture(dustColors[i % dustColors.length], i + 1);
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0.11 + (i % 3) * 0.025,
        depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 6.5, -5 - Math.random() * 5);
      const s = 4 + Math.random() * 4.5;
      sp.scale.set(s, s, 1);
      sp.renderOrder = -4;
      sp.userData = { base: sp.position.clone(), phase: Math.random() * Math.PI * 2, speed: 0.035 + Math.random() * 0.06 };
      this.bg.add(sp);
      this.dusts.push(sp);
    }
  };

  WordNebula.prototype._disposeGroup = function (group) {
    if (!group) return;
    group.traverse(obj => {
      if (obj.geometry) { try { obj.geometry.dispose(); } catch (e) {} }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => { try { m.dispose(); } catch (e) {} });
      }
    });
    if (group.parent) group.parent.remove(group);
  };

  WordNebula.prototype.setData = function (payload) {
    if (!this.renderer) return;
    const nodes = payload.nodes || [];
    const edges = payload.edges || [];
    const level = payload.level || 0;
    this.level = level;
    this._fitRadius = payload.fitRadius || 2.6;
    this.selectedId = payload.selectedId || null;
    this.hoverId = null;
    this._hideTip();
    this._disposeGroup(this.nodesGroup);
    this._disposeGroup(this.edgesGroup);
    this.ownedTextures.forEach(t => { try { t.dispose(); } catch (e) {} });
    this.ownedTextures = [];
    this.sprites = [];
    this.flows = [];
    this.flowPoints = null;
    this.nodesGroup = new THREE.Group();
    this.edgesGroup = new THREE.Group();
    this.content.add(this.edgesGroup);
    this.content.add(this.nodesGroup);
    const nodeMap = {};
    const count = nodes.length;
    let baseH = level === 0 ? 0.5 : (level === 1 ? 0.36 : 0.3);
    if (level === 0 && count > 9) baseH *= 0.9;
    if (level === 1 && count > 7) baseH *= 0.86;
    if (level === 2 && count > 12) baseH *= 0.86;
    if (this.mode === 'hero') baseH *= 1.0;
    nodes.forEach((node, idx) => {
      const info = makeTextTexture(node, level);
      this.ownedTextures.push(info.texture);
      const mat = new THREE.SpriteMaterial({ map: info.texture, transparent: true, depthWrite: false, depthTest: true, opacity: 0.95 });
      const sp = new THREE.Sprite(mat);
      let baseGlyph = level === 0 ? 0.2 : (level === 1 ? 0.195 : 0.17);
      if (this.mode === 'hero') baseGlyph *= 0.86;
      else if (this._w && this._w < 680) baseGlyph *= 0.78;
      let h = baseGlyph * info.hScale * (node.hub ? 1.32 : 1);
      if (node.scale) h *= node.scale;
      const w = h * info.aspect;
      const p = node.pos || [0, 0, 0];
      sp.scale.set(w, h, 1);
      sp.position.set(p[0], p[1], p[2]);
      sp.renderOrder = 1;
      sp.userData = {
        node: node,
        basePos: new THREE.Vector3(p[0], p[1], p[2]),
        baseScale: new THREE.Vector3(w, h, 1),
        targetK: 1,
        baseOpacity: node.hub ? 1 : 0.95,
        targetOpacity: node.hub ? 1 : 0.95,
        phase: idx * 1.37 + p[0] * 0.4,
        amp: node.hub ? 0.025 : 0.055
      };
      if (node.hub) {
        const gmat = new THREE.SpriteMaterial({
          map: getGlowTexture(node.color || '#9bd3a4'), transparent: true, opacity: 0.48,
          depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending
        });
        const glow = new THREE.Sprite(gmat);
        glow.scale.set(h * 4.4, h * 4.4, 1);
        glow.position.set(p[0], p[1], p[2] - 0.06);
        glow.renderOrder = 0;
        this.nodesGroup.add(glow);
      }
      this.nodesGroup.add(sp);
      this.sprites.push(sp);
      nodeMap[node.id] = sp;
    });
    const curves = [];
    edges.forEach((e, idx) => {
      const a = nodeMap[e.source], b = nodeMap[e.target];
      if (!a || !b) return;
      const pA = a.userData.basePos.clone();
      const pB = b.userData.basePos.clone();
      const mid = pA.clone().add(pB).multiplyScalar(0.5);
      const dx = pB.x - pA.x, dy = pB.y - pA.y, dz = pB.z - pA.z;
      const side = idx % 2 ? 1 : -1;
      mid.x += -dy * 0.22 * side;
      mid.y += dx * 0.22 * side;
      mid.z += (0.32 * side) + dz * 0.1;
      if (mid.distanceTo(pA) < 0.15) mid.y += 0.25;
      const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
      curves.push(curve);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
      const mat = new THREE.LineBasicMaterial({
        color: e.type === 'link' ? 0x8fd2a5 : 0xb7e7c0,
        transparent: true, opacity: e.type === 'link' ? 0.16 : 0.2,
        depthWrite: false, blending: THREE.AdditiveBlending
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 0;
      this.edgesGroup.add(line);
    });
    if (curves.length) {
      const flowCount = curves.length * 2;
      const posArr = new Float32Array(flowCount * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.16, map: getStarTexture(), transparent: true, opacity: 0.92,
        depthWrite: false, blending: THREE.AdditiveBlending, color: 0xd6f6cc, sizeAttenuation: true
      });
      const pts = new THREE.Points(geo, mat);
      pts.renderOrder = 2;
      this.edgesGroup.add(pts);
      this.flowPoints = pts;
      curves.forEach((curve, i) => {
        this.flows.push({ curve: curve, offset: Math.random(), speed: 0.025 + Math.random() * 0.03 });
        this.flows.push({ curve: curve, offset: (Math.random() + 0.5) % 1, speed: 0.018 + Math.random() * 0.025 });
      });
    }
    this.content.scale.setScalar(0.88);
    this._appearStart = performance.now();
    this._refreshTargets();
    this.fitCamera();
  };

  WordNebula.prototype.setSelection = function (id) {
    this.selectedId = id || null;
    this._refreshTargets();
  };

  WordNebula.prototype._refreshTargets = function () {
    this.sprites.forEach(sp => {
      const u = sp.userData;
      if (!u) return;
      const node = u.node;
      let k = 1;
      if (this.hoverId && node.id === this.hoverId) k = 1.16;
      if (this.selectedId && node.id === this.selectedId) k = Math.max(k, 1.15);
      u.targetK = k;
      let op = u.baseOpacity;
      if (this.selectedId) {
        if (node.id === this.selectedId) op = 1;
        else if (node.type === 'sub') op = 0.56;
        else if (node.type === 'section') op = 0.58;
        else if (node.type === 'chapter') op = 0.78;
      }
      if (this.hoverId === node.id) op = 1;
      u.targetOpacity = op;
    });
  };

  WordNebula.prototype._pick = function (ev) {
    if (!this.sprites.length || !this.camera) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this._pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this._ray.setFromCamera(this._pointer, this.camera);
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    const hits = this._ray.intersectObjects(this.sprites, false);
    return hits.length ? hits[0].object.userData.node : null;
  };

  WordNebula.prototype._showTip = function (node, ev) {
    if (!this.tipEl || !node) { this._hideTip(); return; }
    this.tipEl.innerHTML = this.tipHtml(node);
    this.tipEl.style.display = 'block';
    const sr = this.stage.getBoundingClientRect();
    const tw = this.tipEl.offsetWidth || 180, th = this.tipEl.offsetHeight || 50;
    let x = ev.clientX - sr.left + 15;
    let y = ev.clientY - sr.top + 14;
    if (x + tw > sr.width - 8) x = Math.max(8, sr.width - tw - 8);
    if (y + th > sr.height - 8) y = Math.max(8, sr.height - th - 8);
    this.tipEl.style.left = x + 'px';
    this.tipEl.style.top = y + 'px';
  };

  WordNebula.prototype._hideTip = function () {
    if (this.tipEl) this.tipEl.style.display = 'none';
  };

  WordNebula.prototype._setHover = function (node, ev) {
    const id = node ? node.id : null;
    if (id === this.hoverId) {
      if (node && ev) this._showTip(node, ev);
      return;
    }
    this.hoverId = id;
    this._refreshTargets();
    if (node && ev) this._showTip(node, ev); else this._hideTip();
  };

  WordNebula.prototype._bindEvents = function () {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', ev => {
      if (ev.button != null && ev.button !== 0 && ev.pointerType === 'mouse') return;
      this._dragInfo = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, moved: false };
      this._hideTip();
    });
    canvas.addEventListener('pointermove', ev => {
      if (this._dragInfo && this._dragInfo.id === ev.pointerId) {
        if (Math.hypot(ev.clientX - this._dragInfo.x, ev.clientY - this._dragInfo.y) > 6) this._dragInfo.moved = true;
      }
      if (this._dragInfo && this._dragInfo.moved) { this._setHover(null); return; }
      if (ev.pointerType === 'touch') return;
      const node = this._pick(ev);
      canvas.classList.toggle('pointer', !!node);
      this._setHover(node, ev);
    });
    canvas.addEventListener('pointerup', ev => {
      const d = this._dragInfo;
      this._dragInfo = null;
      canvas.classList.remove('pointer');
      if (!d || d.id !== ev.pointerId || d.moved) return;
      const node = this._pick(ev);
      this._setHover(null);
      if (node && this.onPick) this.onPick(node);
    });
    canvas.addEventListener('pointercancel', () => { this._dragInfo = null; });
    canvas.addEventListener('pointerleave', () => {
      this._setHover(null);
      canvas.classList.remove('pointer');
    });
  };

  WordNebula.prototype.fitCamera = function () {
    if (!this.camera) return;
    const aspect = Math.max(0.35, (this._w || 600) / (this._h || 450));
    const tan = Math.tan((this.camera.fov * Math.PI / 180) / 2);
    const r = this._fitRadius || 2.6;
    const distV = (r * 1.3) / tan;
    const distH = (r * 1.18) / (tan * aspect);
    const dist = Math.max(5.4, distV, distH);
    this.camera.position.set(0, 0.35, dist);
    this.camera.lookAt(0, 0, 0);
    if (this.controls) {
      this.controls.target.set(0, 0, 0);
      this.controls.minDistance = Math.max(3.6, dist * 0.48);
      this.controls.maxDistance = dist * 1.65;
      this.controls.update();
    }
    this._fitDone = true;
  };

  WordNebula.prototype.resize = function () {
    if (!this.renderer || !this.stage) return;
    const rect = this.stage.getBoundingClientRect();
    const w = Math.floor(rect.width), h = Math.floor(rect.height);
    if (w < 10 || h < 10) return;
    if (w === this._w && h === this._h) return;
    this._w = w;
    this._h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this._fitDone || !this._userMoved) this.fitCamera();
  };

  WordNebula.prototype.setVisible = function (visible) {
    this.visible = !!visible;
    if (this.visible) {
      this.resize();
      if (!this._fitDone) this.fitCamera();
      if (this.tipEl) this._hideTip();
    }
  };

  WordNebula.prototype._loop = function (now) {
    if (!this.renderer) return;
    requestAnimationFrame(this._loop);
    if (!this.visible) return;
    if (!this._w || !this._h) this.resize();
    const t = (now || performance.now()) * 0.001;
    if (this._appearStart) {
      const p = Math.min(1, ((now || performance.now()) - this._appearStart) / 560);
      const e = 1 - Math.pow(1 - p, 3);
      this.content.scale.setScalar(0.88 + 0.12 * e);
      if (p >= 1) this._appearStart = 0;
    }
    for (let i = 0; i < this.sprites.length; i++) {
      const sp = this.sprites[i];
      const u = sp.userData;
      if (!u) continue;
      const p = u.basePos;
      sp.position.set(
        p.x + Math.sin(t * 0.55 + u.phase) * u.amp,
        p.y + Math.cos(t * 0.47 + u.phase * 1.3) * u.amp,
        p.z + Math.sin(t * 0.41 + u.phase * 0.7) * u.amp
      );
      const k = u.targetK || 1;
      sp.scale.x += (u.baseScale.x * k - sp.scale.x) * 0.12;
      sp.scale.y += (u.baseScale.y * k - sp.scale.y) * 0.12;
      if (sp.material) {
        const targetOp = u.targetOpacity == null ? u.baseOpacity : u.targetOpacity;
        sp.material.opacity += (targetOp - sp.material.opacity) * 0.1;
      }
    }
    if (this.flowPoints && this.flows.length) {
      const arr = this.flowPoints.geometry.attributes.position.array;
      for (let i = 0; i < this.flows.length; i++) {
        const f = this.flows[i];
        const tt = ((t * f.speed + f.offset) % 1 + 1) % 1;
        const p = f.curve.getPoint(tt);
        arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z;
      }
      this.flowPoints.geometry.attributes.position.needsUpdate = true;
    }
    if (this.mode === 'hero') {
      this.content.rotation.y = t * 0.11;
      this.content.rotation.x = Math.sin(t * 0.17) * 0.07;
    }
    if (this.bg) {
      this.bg.rotation.y = t * 0.008;
      if (this.dusts) {
        for (let i = 0; i < this.dusts.length; i++) {
          const d = this.dusts[i], u = d.userData;
          d.position.x = u.base.x + Math.sin(t * u.speed + u.phase) * 0.55;
          d.position.y = u.base.y + Math.cos(t * u.speed * 0.8 + u.phase) * 0.4;
        }
      }
    }
    if (this.controls) this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  window.WordNebula = WordNebula;
})();
