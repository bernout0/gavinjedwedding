/* Gavin & Jed wedding invitation: page behaviour.
 * The envelope intro (3D with three.js, flat fallback), countdown, scroll reveals,
 * parallax, map focus, route drawing and the photo viewer.
 */
(function () {
  'use strict';

  var ASSET = 'assets/img/envelope/';
  var COVER_MS_3D = 4500;
  var COVER_MS_FLAT = 4400;

  var App = {
    s: { opened: false, coverGone: false, env: '', lock: false, anim: false, mapFocus: 'both', lb: '' },

    // ---- state -> DOM ---------------------------------------------------------------------------------
    set: function (patch) {
      var changed = false;
      for (var k in patch) {
        if (Object.prototype.hasOwnProperty.call(patch, k) && this.s[k] !== patch[k]) { this.s[k] = patch[k]; changed = true; }
      }
      if (changed) this.render();
    },

    render: function () {
      var s = this.s, root = this._root;
      if (!root) return;
      root.setAttribute('data-anim', s.anim ? 'on' : 'off');
      root.setAttribute('data-open', s.opened ? '1' : '0');
      root.setAttribute('data-env', s.env || 'wait');
      root.setAttribute('data-lock', s.lock ? '1' : '0');

      if (this._cover) {
        if (s.coverGone) {
          this._cover.parentNode.removeChild(this._cover);
          this._cover = null;
        } else {
          var slot = this._cover.querySelector('[data-e3slot]');
          var flat = this._cover.querySelector('[data-envflat]');
          if (slot) slot.hidden = s.env === 'flat';
          if (flat) flat.hidden = s.env !== 'flat';
        }
      }

      if (this._mapEl) this._mapEl.setAttribute('data-focus', s.mapFocus);
      var tabs = document.querySelectorAll('[data-focus-to]');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].setAttribute('aria-pressed', tabs[i].getAttribute('data-focus-to') === s.mapFocus ? 'true' : 'false');
      }
    },

    // ---- countdown --------------------------------------------------------------------------------------
    // Time left until 2:30 PM on January 23, 2027 in Manila (UTC+8).
    _calc: function () {
      var target = Date.UTC(2027, 0, 23, 6, 30, 0);
      var diff = Math.floor((target - Date.now()) / 1000);
      if (diff < 0) diff = 0;
      var two = function (n) { return (n < 10 ? '0' : '') + n; };
      return {
        d: String(Math.floor(diff / 86400)),
        h: two(Math.floor((diff % 86400) / 3600)),
        m: two(Math.floor((diff % 3600) / 60)),
        s: two(diff % 60)
      };
    },

    _paintClock: function () {
      var t = this._calc();
      var nodes = document.querySelectorAll('[data-cd]');
      for (var i = 0; i < nodes.length; i++) {
        var v = t[nodes[i].getAttribute('data-cd')];
        if (v !== undefined && nodes[i].textContent !== v) nodes[i].textContent = v;
      }
    },

    // ---- startup ------------------------------------------------------------------------------------------
    init: function () {
      var self = this;
      this._root = document.querySelector('.wi');
      this._cover = document.querySelector('[data-cover]');
      this._alive = true;

      // envelope
      var openers = document.querySelectorAll('[data-open-invite]');
      for (var i = 0; i < openers.length; i++) openers[i].addEventListener('click', function () { self._open(); });

      // map tabs
      var tabs = document.querySelectorAll('[data-focus-to]');
      for (var j = 0; j < tabs.length; j++) {
        tabs[j].addEventListener('click', function (ev) { self.set({ mapFocus: ev.currentTarget.getAttribute('data-focus-to') }); });
      }

      // photo viewer
      var shots = document.querySelectorAll('[data-shot]');
      for (var k = 0; k < shots.length; k++) {
        shots[k].addEventListener('click', function (ev) { self._openLb(ev.currentTarget); });
      }
      var closers = document.querySelectorAll('[data-lb-close]');
      for (var c = 0; c < closers.length; c++) closers[c].addEventListener('click', function () { self._closeLb(); });
      this._onKey = function (ev) {
        if (self.s.lb && (ev.key === 'Escape' || ev.key === 'Esc')) { ev.preventDefault(); self._closeLb(); }
      };

      // hashtag copy button
      var copiers = document.querySelectorAll('[data-copy]');
      for (var q = 0; q < copiers.length; q++) {
        copiers[q].addEventListener('click', function (ev) { self._copy(ev.currentTarget); });
      }

      this._onScroll = function (ev) { if (self._locked) self._unscroll(ev && ev.target); self._queue(); };
      this._block = function (ev) { if (ev.cancelable) ev.preventDefault(); };
      this._onResize = function () { self._measure(); self._queue(); };
      this._onMove = function (e) { self._pointer(e); };
      window.addEventListener('scroll', this._onScroll, { passive: true, capture: true });
      window.addEventListener('resize', this._onResize);
      window.addEventListener('load', this._onResize);
      window.addEventListener('pointermove', this._onMove, { passive: true });
      if ('ResizeObserver' in window) {
        this._ro = new ResizeObserver(function () { self._measure(); self._queue(); });
        this._ro.observe(this._root);
      }

      this._paintClock();
      this._clock = setInterval(function () { self._paintClock(); }, 1000);
      this._scan();
      this._measure();
      this.render();
      this._queue();
      this._e3Try(0);
    },

    _open: function () {
      var s = this.s;
      if (s.opened) return;
      this.set({ opened: true });
      var self = this;
      var g = this._e3;
      var three = !!(g && g.ready);
      if (three) { g.opening = true; g.openAt = performance.now(); }
      this._coverTimer = setTimeout(function () {
        if (!self._alive) return;
        self._e3Dispose();
        self._gone = true;
        self._lockScroll(false);
        self.set({ coverGone: true, lock: false });
        var nav = document.querySelector('.nav-home');
        var active = document.activeElement;
        if (nav && (!active || active === document.body || !document.body.contains(active))) {
          try { nav.focus({ preventScroll: true }); } catch (err) { /* older browsers */ }
        }
      }, three ? COVER_MS_3D : COVER_MS_FLAT);
    },

    // ---- photo viewer ---------------------------------------------------------------------------------------
    _openLb: function (btn) {
      var img = btn.querySelector('img');
      var lb = document.querySelector('[data-lb]');
      var big = document.querySelector('[data-lb-img]');
      if (!img || !lb || !big) return;
      this._lbReturn = btn;
      big.src = img.currentSrc || img.src;
      big.alt = img.alt || '';
      lb.hidden = false;
      this.s.lb = btn.getAttribute('data-shot') || 'photo';
      document.addEventListener('keydown', this._onKey);
      var x = lb.querySelector('.lb-x');
      if (x) { try { x.focus({ preventScroll: true }); } catch (err) { x.focus(); } }
    },

    _closeLb: function () {
      var lb = document.querySelector('[data-lb]');
      if (lb) lb.hidden = true;
      this.s.lb = '';
      document.removeEventListener('keydown', this._onKey);
      if (this._lbReturn) { try { this._lbReturn.focus({ preventScroll: true }); } catch (err) { this._lbReturn.focus(); } }
      this._lbReturn = null;
    },

    // ---- hashtag ------------------------------------------------------------------------------------------
    // Copies the hashtag. The clipboard API first, then the old textarea trick; if both are refused
    // the hashtag on the print is selected so the guest can copy it by hand.
    _copy: function (btn) {
      var text = btn.getAttribute('data-copy') || '';
      var label = btn.querySelector('[data-copy-label]');
      var status = document.querySelector('[data-copy-status]');
      var self = this;
      var idle = btn._idle || (btn._idle = label ? label.textContent : '');
      var done = function (ok) {
        clearTimeout(self._copyT);
        if (label) label.textContent = ok ? 'Copied!' : 'Press and hold the hashtag to copy';
        btn.setAttribute('data-copied', ok ? '1' : '0');
        if (status) status.textContent = ok ? 'Hashtag copied' : '';
        if (!ok) {
          var tag = document.querySelector('.snap-tag');
          var sel = window.getSelection && window.getSelection();
          if (tag && sel && document.createRange) {
            var range = document.createRange();
            range.selectNodeContents(tag);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        self._copyT = setTimeout(function () {
          if (label) label.textContent = idle;
          btn.removeAttribute('data-copied');
          if (status) status.textContent = '';
        }, ok ? 2200 : 5000);
      };
      var fallback = function () {
        var ok = false;
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
          document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, text.length);
          ok = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (err) { ok = false; }
        try { btn.focus({ preventScroll: true }); } catch (err) { btn.focus(); }
        done(ok);
      };
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
      } else {
        fallback();
      }
    },

    // ---- the envelope, drawn in 3D --------------------------------------------------------------------------
    // Tried once the page is up. If anything is missing (the 3D library, WebGL, one of the textures)
    // the flat envelope is shown instead, so guests always have something to open.
    _e3Try: function (n) {
      var self = this;
      var s = this.s;
      if (!this._alive || this._e3 || s.env || s.opened || !this._cover) return;
      if (!window.THREE) {
        if (n >= 25) { this.set({ env: 'flat' }); return; }
        this._e3Timer = setTimeout(function () { self._e3Try(n + 1); }, 100);
        return;
      }
      try { this._e3Init(); } catch (err) { this._e3Fail(); }
    },

    _e3Fail: function () {
      this._e3Dispose();
      if (this._alive) this.set({ env: 'flat' });
    },

    // A pointed flap as a grid of points: across the fold, and from the fold to the tip.
    // Kept as a grid so the flap can curl while it opens.
    _e3Strip: function (T, halfW, len, rows, cols, k, shoulder, round, tiles) {
      var n = (rows + 1) * (cols + 1);
      var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      var uvWorld = new Float32Array(n * 2), uvFit = new Float32Array(n * 2), rest = new Float32Array(n * 2);
      var e = round, norm = halfW / (Math.sqrt(halfW * halfW + e * e) - e);
      var p = 0;
      for (var i = 0; i <= rows; i++) {
        var v = i / rows;
        var g = halfW;
        if (v > shoulder) {
          var t = (v - shoulder) / (1 - shoulder);
          g = halfW * (1 - t) * (1 - k * Math.sin(Math.PI * t));
        }
        var w = (Math.sqrt(g * g + e * e) - e) * norm;
        for (var j = 0; j <= cols; j++) {
          var x = (j / cols * 2 - 1) * w;
          rest[p * 2] = x; rest[p * 2 + 1] = v * len;
          pos[p * 3] = x; pos[p * 3 + 1] = -v * len; pos[p * 3 + 2] = 0;
          nor[p * 3 + 2] = 1;
          uvWorld[p * 2] = x * tiles; uvWorld[p * 2 + 1] = -v * len * tiles;
          uvFit[p * 2] = x / (2 * halfW) + 0.5; uvFit[p * 2 + 1] = 1 - v;
          p++;
        }
      }
      var idx = [];
      for (var r = 0; r < rows; r++) {
        for (var q = 0; q < cols; q++) {
          var a = r * (cols + 1) + q, b = a + 1, c = a + cols + 1, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
      var posA = new T.BufferAttribute(pos, 3), norA = new T.BufferAttribute(nor, 3);
      var outer = new T.BufferGeometry();
      outer.setAttribute('position', posA);
      outer.setAttribute('normal', norA);
      outer.setAttribute('uv', new T.BufferAttribute(uvWorld, 2));
      outer.setIndex(idx);
      var inner = new T.BufferGeometry();
      inner.setAttribute('position', posA);
      inner.setAttribute('normal', norA);
      inner.setAttribute('uv', new T.BufferAttribute(uvFit, 2));
      inner.setIndex(idx);
      return { outer: outer, inner: inner, rest: rest, pos: posA, nor: norA };
    },

    // Lays the flap along an arc: phi is the angle at the fold (0 shut, pi lying open), kappa how much it curls.
    _e3Bend: function (strip, phi0, kappa, lift) {
      var rest = strip.rest, pos = strip.pos, nor = strip.nor;
      var n = rest.length / 2;
      var s0 = Math.sin(phi0), c0 = Math.cos(phi0);
      var flat = Math.abs(kappa) < 0.0001;
      for (var i = 0; i < n; i++) {
        var x = rest[i * 2], s = rest[i * 2 + 1];
        var phi = phi0 + kappa * s;
        var sp = Math.sin(phi), cp = Math.cos(phi);
        var y = flat ? -s * c0 : -(sp - s0) / kappa;
        var z = flat ? s * s0 : -(cp - c0) / kappa;
        pos.setXYZ(i, x, y + sp * lift, z + cp * lift);
        nor.setXYZ(i, 0, sp, cp);
      }
      pos.needsUpdate = true;
      nor.needsUpdate = true;
    },

    _e3Init: function () {
      var T = window.THREE;
      var self = this;
      var canvas = document.querySelector('[data-e3]');
      var slot = document.querySelector('[data-e3slot]');
      if (!canvas || !slot) throw new Error('envelope canvas missing');
      var renderer = new T.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
      var e = { T: T, renderer: renderer, canvas: canvas, slot: slot, opening: false, openAt: 0, px: 0, py: 0, sx: 0, sy: 0, hover: 0, hv: 0, lastPhi: -1, lastKap: -1 };
      this._e3 = e;
      renderer.setClearColor(0x000000, 0);
      renderer.outputEncoding = T.sRGBEncoding;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      e.onLost = function (ev) { ev.preventDefault(); self._e3Fail(); };
      canvas.addEventListener('webglcontextlost', e.onLost);
      e.reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

      var mgr = new T.LoadingManager();
      var bad = false;
      mgr.onError = function () { bad = true; };
      mgr.onLoad = function () { if (bad) self._e3Fail(); else self._e3Ready(); };
      var loader = new T.TextureLoader(mgr);
      var tex = function (url, colour, tiles) {
        var t = loader.load(url);
        if (colour) t.encoding = T.sRGBEncoding;
        if (tiles) { t.wrapS = T.RepeatWrapping; t.wrapT = T.RepeatWrapping; }
        t.anisotropy = 4;
        return t;
      };
      var tPaper = tex(ASSET + 'paper.webp', true, true);
      var tPaperN = tex(ASSET + 'paper-normal.webp', false, true);
      var tLiner = tex(ASSET + 'liner.webp', true, false);
      var tCard = tex(ASSET + 'card.webp', true, false);
      var tCardOrm = tex(ASSET + 'card-orm.png', false, false);
      var tSealC = tex(ASSET + 'seal-color.webp', true, false);
      var tSealN = tex(ASSET + 'seal-normal.webp', false, false);
      var tSealH = tex(ASSET + 'seal-height.png', false, false);
      e.tEnv = tex(ASSET + 'environment.webp', true, false);
      e.tEnv.mapping = T.EquirectangularReflectionMapping;

      // sizes in scene units: the envelope is 2 wide
      var W = 2, H = 1.4, FL = 0.86, TILES = 1.7;
      var Z_CARD = 0.011, Z_SIDE = 0.019, Z_BOTTOM = 0.026, Z_FOLD = 0.017;
      e.FL = FL; e.zFold = Z_FOLD; e.zCard = Z_CARD; e.cy0 = -0.01;

      var scene = new T.Scene();
      var camera = new T.PerspectiveCamera(26, 1, 0.5, 90);
      var root = new T.Group();
      scene.add(root);
      e.scene = scene; e.camera = camera; e.root = root;

      var col = function (hex) { return new T.Color(hex).convertSRGBToLinear(); };
      var paper = function (hex, rough) {
        return new T.MeshStandardMaterial({ color: col(hex), roughness: rough, metalness: 0, map: tPaper, normalMap: tPaperN, normalScale: new T.Vector2(0.26, 0.26), envMapIntensity: 0.4 });
      };
      var worldUV = function (geo) {
        var p = geo.attributes.position, uv = geo.attributes.uv;
        for (var i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * TILES, p.getY(i) * TILES);
        return geo;
      };

      var env = new T.Group();
      root.add(env);
      e.env = env;

      // the inside of the envelope (the sheet lying on the table)
      var base = new T.Mesh(worldUV(new T.PlaneGeometry(W, H)), paper(0xeadcc6, 0.9));
      base.receiveShadow = true;
      env.add(base);

      // side flaps, then the bottom flap over them
      var side = this._e3Strip(T, H / 2, 1.25, 18, 10, 0, 0, 0.012, TILES);
      var left = new T.Mesh(side.outer, paper(0x581021, 0.88));
      left.rotation.z = Math.PI / 2; left.position.set(-W / 2, 0, Z_SIDE);
      var right = new T.Mesh(side.outer, paper(0x5a1122, 0.88));
      right.rotation.z = -Math.PI / 2; right.position.set(W / 2, 0, Z_SIDE + 0.0015);
      var bot = this._e3Strip(T, W / 2, 0.8, 18, 14, 0.07, 0, 0.05, TILES);
      var bottom = new T.Mesh(bot.outer, paper(0x5e1224, 0.86));
      bottom.rotation.z = Math.PI; bottom.position.set(0, -H / 2, Z_BOTTOM);
      var flat = [left, right, bottom];
      for (var i = 0; i < flat.length; i++) { flat[i].castShadow = true; flat[i].receiveShadow = true; env.add(flat[i]); }

      // the top flap: wine paper outside, the painted liner inside
      var flapG = new T.Group();
      flapG.position.set(0, H / 2, Z_FOLD);
      env.add(flapG);
      var strip = this._e3Strip(T, W / 2, FL, 34, 16, 0.2, 0, 0.05, TILES);
      e.strip = strip;
      var flapOut = new T.Mesh(strip.outer, paper(0x621326, 0.84));
      var flapIn = new T.Mesh(strip.inner, new T.MeshStandardMaterial({ map: tLiner, roughness: 0.82, metalness: 0, side: T.BackSide, envMapIntensity: 0.4 }));
      var both = [flapOut, flapIn];
      for (var b = 0; b < both.length; b++) { both[b].castShadow = true; both[b].receiveShadow = true; both[b].frustumCulled = false; flapG.add(both[b]); }

      // wax seal: a disc with the pressed relief pushed out of it
      var R = 0.225, S = R / 0.8, RINGS = 46, SECS = 144;
      var sp = [0, 0, 0], su = [0.5, 0.5], si = [];
      for (var ri = 1; ri <= RINGS; ri++) {
        var rho = ri / RINGS;
        for (var sj = 0; sj < SECS; sj++) {
          var ang = sj / SECS * Math.PI * 2, th = -ang;
          var edge = 0.8 * (1 + 0.034 * Math.cos(2 * th + 0.6) + 0.027 * Math.cos(3 * th + 2.1) + 0.018 * Math.cos(5 * th + 4.0) + 0.011 * Math.cos(8 * th + 1.3) + 0.007 * Math.cos(13 * th + 0.4));
          var sx = rho * edge * S * Math.cos(ang), sy = rho * edge * S * Math.sin(ang);
          sp.push(sx, sy, 0);
          su.push(sx / (2 * S) + 0.5, sy / (2 * S) + 0.5);
        }
      }
      for (var f = 0; f < SECS; f++) si.push(0, 1 + f, 1 + (f + 1) % SECS);
      for (var ii = 1; ii < RINGS; ii++) {
        for (var jj = 0; jj < SECS; jj++) {
          var ia = 1 + (ii - 1) * SECS + jj, ib = 1 + (ii - 1) * SECS + (jj + 1) % SECS, ic = ia + SECS, id = ib + SECS;
          si.push(ia, ic, ib, ib, ic, id);
        }
      }
      var sealGeo = new T.BufferGeometry();
      sealGeo.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
      sealGeo.setAttribute('uv', new T.Float32BufferAttribute(su, 2));
      var sn = new Float32Array(sp.length);
      for (var z = 2; z < sn.length; z += 3) sn[z] = 1;
      sealGeo.setAttribute('normal', new T.BufferAttribute(sn, 3));
      sealGeo.setIndex(si);
      var seal = new T.Mesh(sealGeo, new T.MeshStandardMaterial({ map: tSealC, metalness: 0.86, roughness: 0.38, normalMap: tSealN, normalScale: new T.Vector2(1, 1), displacementMap: tSealH, displacementScale: 0.18 * S, envMapIntensity: 1.5 }));
      seal.castShadow = true;
      seal.frustumCulled = false;
      flapG.add(seal);
      e.seal = seal; e.sealS = FL - 0.15;

      // the card
      var cw = 1.84, ch = 1.27, ct = 0.008;
      var face = new T.MeshStandardMaterial({ map: tCard, roughnessMap: tCardOrm, metalnessMap: tCardOrm, roughness: 1, metalness: 1, envMapIntensity: 1.25 });
      var rim = new T.MeshStandardMaterial({ color: col(0xf2e9d8), roughness: 0.9, metalness: 0 });
      var card = new T.Mesh(new T.BoxGeometry(cw, ch, ct), [rim, rim, rim, rim, face, rim]);
      card.castShadow = true; card.receiveShadow = true;
      card.position.set(0, e.cy0, Z_CARD);
      root.add(card);
      e.card = card; e.cw = cw;

      // what it rests on: a soft pool of shade plus the cast shadows
      var N = 64, px = new Uint8Array(N * N * 4);
      for (var y = 0; y < N; y++) {
        for (var x = 0; x < N; x++) {
          var u = Math.abs((x + 0.5) / N * 2 - 1), v = Math.abs((y + 0.5) / N * 2 - 1);
          var dx = Math.max(u - 0.5, 0) / 0.5, dy = Math.max(v - 0.42, 0) / 0.58;
          var dd = Math.min(1, Math.sqrt(dx * dx + dy * dy));
          var al = 1 - dd * dd * (3 - 2 * dd);
          px[(y * N + x) * 4 + 3] = Math.round(al * 255);
        }
      }
      var tPool = new T.DataTexture(px, N, N, T.RGBAFormat);
      tPool.magFilter = T.LinearFilter; tPool.minFilter = T.LinearFilter; tPool.needsUpdate = true;
      var pool = new T.Mesh(new T.PlaneGeometry(W * 1.5, H * 1.62), new T.MeshBasicMaterial({ map: tPool, color: col(0x16040a), transparent: true, opacity: 0.5, depthWrite: false }));
      pool.position.set(0.06, -0.1, -0.006);
      root.add(pool);
      var ground = new T.Mesh(new T.PlaneGeometry(18, 18), new T.ShadowMaterial({ opacity: 0.4 }));
      ground.position.z = -0.004;
      ground.receiveShadow = true;
      root.add(ground);
      e.ground = ground; e.pool = pool;
      e.v = new T.Vector3(); e.q1 = new T.Quaternion(); e.q2 = new T.Quaternion(); e.eul = new T.Euler();

      // light from the upper left, as on the rest of the page
      var key = new T.DirectionalLight(col(0xfff0dc), 2.35);
      key.position.set(-3.2, 3.6, 3.7);
      key.castShadow = true;
      var small = Math.min(window.innerWidth || 800, window.innerHeight || 800) < 700;
      key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
      var sc = key.shadow.camera;
      sc.left = -2.4; sc.right = 2.4; sc.top = 2.8; sc.bottom = -2.4; sc.near = 0.5; sc.far = 16;
      key.shadow.bias = -0.0002;
      key.shadow.normalBias = 0.004;
      root.add(key);
      root.add(key.target);
      e.key = key; e.keyI = key.intensity;
      // a twin that casts nothing: the two trade places as the card lifts, so its shadow thins out instead of snapping off
      var key2 = new T.DirectionalLight(col(0xfff0dc), 0);
      key2.position.copy(key.position);
      root.add(key2);
      root.add(key2.target);
      e.key2 = key2;
      var fill = new T.HemisphereLight(col(0xfff1e2), col(0x6b3a40), 0.62);
      fill.position.set(0, 0.5, 1);
      root.add(fill);

      this._e3Bend(strip, 0, 0, Z_FOLD);
      e.loadTimer = setTimeout(function () { if (self._e3 === e && !e.ready) self._e3Fail(); }, 6000);
    },

    _e3Ready: function () {
      var e = this._e3;
      if (!e || !this._alive) return;
      clearTimeout(e.loadTimer);
      if (this.s.opened) { this._e3Dispose(); return; }
      try {
        var pm = new e.T.PMREMGenerator(e.renderer);
        e.envRT = pm.fromEquirectangular(e.tEnv);
        e.scene.environment = e.envRT.texture;
        pm.dispose();
        e.t0 = performance.now();
        e.ready = true;
        this._e3Frame(e.t0);
      } catch (err) { this._e3Fail(); return; }
      this.set({ env: '3d' });
    },

    // Keeps the picture matched to the page: the envelope is drawn exactly over its place in the layout.
    _e3Size: function () {
      var e = this._e3;
      if (!e.slot.isConnected) e.slot = document.querySelector('[data-e3slot]') || e.slot;
      var w = e.canvas.clientWidth, h = e.canvas.clientHeight;
      if (w < 2 || h < 2) return false;
      var c = e.canvas.getBoundingClientRect(), s = e.slot.getBoundingClientRect();
      var zoom = c.width / w || 1;
      var sw = s.width / zoom, sx = (s.left + s.width / 2 - c.left - c.width / 2) / zoom, sy = (s.top + s.height / 2 - c.top - c.height / 2) / zoom;
      if (w === e.w && h === e.h && Math.abs(sw - e.sw) < 0.5 && Math.abs(sy - e.sy0) < 0.5) return true;
      e.w = w; e.h = h; e.sw = sw; e.sy0 = sy;
      e.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      e.renderer.setSize(w, h, false);
      e.unit = Math.max(40, sw) / 2;
      e.dist = (h / e.unit) / (2 * Math.tan(e.camera.fov * Math.PI / 360));
      e.camera.aspect = w / h;
      e.camera.updateProjectionMatrix();
      e.ox = sx / e.unit;
      e.oy = -sy / e.unit;
      return true;
    },

    _e3Frame: function (now) {
      var e = this._e3;
      if (!e || !this._alive) return;
      var self = this;
      if (!e.canvas.isConnected) {
        if (e.opening) this._e3Dispose(); else this._e3Fail();
        return;
      }
      e.raf = requestAnimationFrame(function (t) { self._e3Frame(t); });
      if (document.hidden || !this._e3Size()) return;
      var clamp = function (x) { return x < 0 ? 0 : (x > 1 ? 1 : x); };
      var ease = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
      var t = (now - e.t0) / 1000;
      var o = e.opening ? Math.max(0, (now - e.openAt) / 1000) : -1;
      if (o > 5.2) { cancelAnimationFrame(e.raf); e.raf = 0; return; }
      var live = e.reduce ? 0 : 1;

      // opening: the seal gives, the flap peels back, the card slides out and comes forward
      var press = 0, phi = 0, kap = 0, slide = 0, fly = 0, push = 0;
      if (o >= 0) {
        press = Math.sin(clamp(o / 0.42) * Math.PI);
        var a = ease(clamp((o - 0.3) / 1.3));
        phi = a * 3.136;
        kap = -(0.95 / e.FL) * Math.sin(Math.PI * a) * (1 - 0.3 * a);
        slide = ease(clamp((o - 1.35) / 1.2));
        var cc = clamp((o - 2.45) / 1.75);
        fly = cc * cc * (3 - 2 * cc);
        push = ease(clamp(o / 3.8));
      }
      var calm = o < 0 ? 1 : 1 - clamp(o / 1.4);

      e.sx += (e.px - e.sx) * 0.07;
      e.sy += (e.py - e.sy) * 0.07;
      e.hv += (e.hover - e.hv) * 0.12;
      e.root.position.set(e.ox, e.oy, 0);
      e.root.rotation.x = -0.17 + e.sy * 0.055 * live + Math.sin(t * 0.62) * 0.02 * live * calm;
      e.root.rotation.y = e.sx * 0.1 * live + Math.sin(t * 0.47 + 1.3) * 0.05 * live * calm;
      e.key.position.set(-3.2 + e.sx * 1.4 * live, 3.6 - e.sy * 0.9 * live, 3.7);
      e.key2.position.copy(e.key.position);
      var thin = clamp((fly - 0.04) / 0.36);
      e.key.intensity = e.keyI * (1 - thin);
      e.key2.intensity = e.keyI * thin;
      e.ground.material.opacity = 0.4 * (1 - thin);
      e.camera.position.set(0, 0, e.dist * (1 - 0.05 * push));
      e.camera.lookAt(0, 0, 0);

      if (phi !== e.lastPhi || kap !== e.lastKap) {
        this._e3Bend(e.strip, phi, kap, e.zFold);
        e.lastPhi = phi; e.lastKap = kap;
      }
      // the seal rides the flap near its tip
      var s = e.sealS, ph = phi + kap * s;
      var flatArc = Math.abs(kap) < 0.0001;
      var ay = flatArc ? -s * Math.cos(phi) : -(Math.sin(ph) - Math.sin(phi)) / kap;
      var az = flatArc ? s * Math.sin(phi) : -(Math.cos(ph) - Math.cos(phi)) / kap;
      var lift = e.zFold + 0.0015;
      e.seal.position.set(0, ay + Math.sin(ph) * lift, az + Math.cos(ph) * lift);
      e.seal.rotation.x = -ph;
      var grow = 1 + 0.04 * e.hv * calm - 0.05 * press;
      e.seal.scale.set(grow, grow, 1);

      // the card ends up facing the viewer, about as wide as the screen allows
      var fit = Math.min(0.92 * e.w / (e.cw * e.unit), 1.8);
      var zEnd = e.dist * (1 - 1 / Math.max(1.02, fit));
      var outY = e.cy0 + slide * 1.04, outZ = e.zCard;
      e.root.updateMatrixWorld();
      e.v.set(0, 0, zEnd);
      e.root.worldToLocal(e.v);
      e.card.position.set(e.v.x * fly, outY + (e.v.y - outY) * fly, outZ + (e.v.z - outZ) * fly);
      var arc = Math.sin(fly * Math.PI);
      e.q1.setFromEuler(e.eul.set(-0.34 * arc, 0.22 * arc, -0.05 * arc));
      e.q2.copy(e.root.quaternion).invert();
      e.card.quaternion.copy(e.q1).slerp(e.q2, fly);
      e.env.position.y = -0.3 * fly;

      e.renderer.render(e.scene, e.camera);
    },

    _e3Dispose: function () {
      clearTimeout(this._e3Timer);
      var e = this._e3;
      if (!e) return;
      this._e3 = null;
      clearTimeout(e.loadTimer);
      if (e.raf) cancelAnimationFrame(e.raf);
      e.canvas.removeEventListener('webglcontextlost', e.onLost);
      try {
        if (e.scene) {
          e.scene.traverse(function (obj) {
            if (obj.geometry) obj.geometry.dispose();
            if (!obj.material) return;
            var list = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (var i = 0; i < list.length; i++) {
              var m = list[i];
              var maps = [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.displacementMap];
              for (var k = 0; k < maps.length; k++) if (maps[k]) maps[k].dispose();
              m.dispose();
            }
          });
        }
        if (e.envRT) e.envRT.dispose();
        if (e.tEnv) e.tEnv.dispose();
        e.renderer.dispose();
        e.renderer.forceContextLoss();
      } catch (err) { /* nothing left to free */ }
    },

    // ---- scroll lock while the envelope is up ---------------------------------------------------------------
    // Holds the page still while the envelope is up, so every guest sees it open first.
    _lockScroll: function (on) {
      if (!!this._locked === on) return;
      this._locked = on;
      var de = document.documentElement, b = document.body;
      var opts = { passive: false, capture: true };
      if (on) {
        this._ovH = de.style.overflow;
        this._ovB = b ? b.style.overflow : '';
        de.style.overflow = 'hidden';
        if (b) b.style.overflow = 'hidden';
        this._unscroll(null);
        window.addEventListener('wheel', this._block, opts);
        window.addEventListener('touchmove', this._block, opts);
      } else {
        de.style.overflow = this._ovH || '';
        if (b) b.style.overflow = this._ovB || '';
        window.removeEventListener('wheel', this._block, opts);
        window.removeEventListener('touchmove', this._block, opts);
      }
    },

    _unscroll: function (target) {
      if (target && target.nodeType === 1 && this._root && target.contains(this._root) && target.scrollTop > 0) {
        target.scrollTop = 0;
        return;
      }
      if ((window.pageYOffset || 0) > 0) {
        try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (err) { window.scrollTo(0, 0); }
      }
    },

    // ---- scroll effects ---------------------------------------------------------------------------------------
    _scan: function () {
      var self = this;
      if (!this._io && 'IntersectionObserver' in window) {
        this._io = new IntersectionObserver(function (entries) {
          for (var i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) {
              entries[i].target.setAttribute('data-in', '');
              self._io.unobserve(entries[i].target);
            }
          }
        }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
      }
      var fresh = document.querySelectorAll('[data-reveal]:not([data-seen])');
      for (var j = 0; j < fresh.length; j++) {
        fresh[j].setAttribute('data-seen', '');
        if (this._io) this._io.observe(fresh[j]);
        else fresh[j].setAttribute('data-in', '');
      }
      this._par = Array.prototype.slice.call(document.querySelectorAll('[data-speed]'));
      this._marq = Array.prototype.slice.call(document.querySelectorAll('[data-mx]'));
      this._bar = document.querySelector('[data-prog]');
      this._hero = document.getElementById('top');
      this._mapEl = document.querySelector('[data-map]');
      this._heart = document.getElementById('wi-heart');
      var route = document.getElementById('wi-route');
      if (route && route.getTotalLength) {
        this._route = route;
        this._routeLen = route.getTotalLength();
        route.style.strokeDasharray = this._routeLen + ' ' + this._routeLen;
      }
    },

    _measure: function () {
      var de = document.scrollingElement || document.documentElement;
      var vh = window.innerHeight || de.clientHeight || 800;
      var pageH = this._root ? this._root.offsetHeight : de.scrollHeight;
      var max = Math.max(0, pageH - vh);
      var scrolling = max > 120;
      var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      this._vh = vh;
      this._max = max;
      this._scrolling = scrolling;
      this._reduce = reduce;
      var lock = scrolling && !this._gone && !this.s.coverGone;
      this.set({ anim: scrolling && !reduce, lock: lock });
      this._lockScroll(lock);
    },

    _queue: function () {
      if (this._raf) return;
      var self = this;
      this._raf = requestAnimationFrame(function () { self._raf = 0; self._update(); });
    },

    _update: function () {
      if (!this._alive) return;
      var vh = this._vh || window.innerHeight || 800;
      var y = this._root ? Math.max(0, -this._root.getBoundingClientRect().top) : (window.pageYOffset || 0);
      var on = this._scrolling && !this._reduce;

      if (this._bar) {
        var prog = this._scrolling && this._max > 0 ? Math.min(1, y / this._max) : 0;
        this._bar.style.transform = 'scaleX(' + prog.toFixed(4) + ')';
      }
      // The envelope has to be opened first: any scroll that slips through goes back to the top.
      if (this._locked && y > 1) this._unscroll(null);

      var par = this._par || [];
      for (var i = 0; i < par.length; i++) {
        var el = par[i];
        var host = el.parentElement;
        if (!host) continue;
        if (!on) { if (el.style.transform) el.style.transform = ''; el._ty = 0; continue; }
        var r = host.getBoundingClientRect();
        if (r.bottom < -320 || r.top > vh + 320) continue;
        var c = r.top + r.height / 2 - vh / 2;
        if (el.getAttribute('data-anchor') !== 'host') {
          // Measured from where the piece sits before any shift, so the result does not feed back into itself.
          var er = el.getBoundingClientRect();
          c = er.top - (el._ty || 0) + er.height / 2 - vh / 2;
        }
        var speed = parseFloat(el.getAttribute('data-speed')) || 0;
        var ty = -c * speed;
        if (ty > 240) ty = 240;
        if (ty < -240) ty = -240;
        el._ty = ty;
        el.style.transform = 'translate3d(0,' + ty.toFixed(1) + 'px,0)';
      }

      var marq = this._marq || [];
      for (var m = 0; m < marq.length; m++) {
        var mel = marq[m];
        var mhost = mel.parentElement;
        if (!mhost) continue;
        var mx = -260;
        if (on) {
          var mr = mhost.getBoundingClientRect();
          if (mr.bottom < -320 || mr.top > vh + 320) continue;
          var mc = mr.top + mr.height / 2 - vh / 2;
          mx = -260 + mc * (parseFloat(mel.getAttribute('data-mx')) || 0);
        }
        mel.style.transform = 'translate3d(' + mx.toFixed(1) + 'px,0,0)';
      }

      if (this._route && this._routeLen) {
        var t = 1;
        if (on && this._mapEl) {
          var rr = this._mapEl.getBoundingClientRect();
          t = (vh * 0.92 - rr.top) / (rr.height * 0.9);
          if (t < 0) t = 0;
          if (t > 1) t = 1;
        }
        this._route.style.strokeDashoffset = (this._routeLen * (1 - t)).toFixed(1);
        if (this._heart) {
          var pt = this._route.getPointAtLength(this._routeLen * t);
          this._heart.setAttribute('transform', 'translate(' + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1) + ')');
        }
      }
    },

    // Gentle depth on the opening photo as the pointer moves.
    _pointer: function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var g = this._e3;
      if (g && g.ready) {
        // the envelope leans toward the pointer and its seal lifts a little when hovered
        var c = g.canvas.getBoundingClientRect(), b = g.slot.getBoundingClientRect();
        if (c.width > 0 && c.height > 0) {
          g.px = Math.max(-1, Math.min(1, ((e.clientX - c.left) / c.width - 0.5) * 2));
          g.py = Math.max(-1, Math.min(1, ((e.clientY - c.top) / c.height - 0.5) * 2));
          g.hover = (e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom) ? 1 : 0;
        }
      }
      if (!this._hero || this._reduce) return;
      var r = this._hero.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || r.width === 0 || r.height === 0) return;
      var nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      var ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      this._hero.style.setProperty('--px', nx.toFixed(3));
      this._hero.style.setProperty('--py', ny.toFixed(3));
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { App.init(); });
  else App.init();
})();
