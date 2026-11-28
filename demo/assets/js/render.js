/* =============================================================================
   render.js — capa de canvas sobre Leaflet (camiones, tránsito, colas, calor)
   + utilidades de gráficos para el panel lateral.
   ============================================================================= */
(function (global) {
  'use strict';

  const D = global.APP_DATA;
  const SPACING = 0.026;   // km entre camiones

  /* ------------------------------------------------------- proyección web */
  function absX(lng, s) { return (lng + 180) / 360 * s; }
  function absY(lat, s) {
    const r = lat * Math.PI / 180;
    const sin = Math.sin(r);
    return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s;
  }

  /* --------------------------------------------------------- utilidades */
  function roundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* =========================================================================
     SimRenderer
     ========================================================================= */
  class SimRenderer extends L.Layer {
    constructor(map, sim, geo, state) {
      super();
      this.map = map; this.sim = sim; this.geo = geo; this.state = state;
      this.heat = document.createElement('canvas');
      this.heat.width = this.heat.height = 140;
      this.heatCtx = this.heat.getContext('2d');
      this.heatData = new Float32Array(140 * 140);
      this.lastHeat = 0;
      this.hover = null;
    }

    onAdd(map) {
      this.map = map;
      const c = document.createElement('canvas');
      c.className = 'sim-canvas';
      this.canvas = c;
      map.getPanes().overlayPane.appendChild(c);
      this._resize();
      map.on('resize', this._resize, this);
      map.on('move zoom', this._sync, this);
      this._sync();
      this._loop();
    }

    onRemove(map) {
      map.off('resize', this._resize, this);
      map.off('move zoom', this._sync, this);
      cancelAnimationFrame(this._raf);
      if (this.canvas && this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    }

    _resize() {
      const size = this.map.getSize();
      const dpr = global.devicePixelRatio || 1;
      this.canvas.width = size.x * dpr;
      this.canvas.height = size.y * dpr;
      this.canvas.style.width = size.x + 'px';
      this.canvas.style.height = size.y + 'px';
      this.dpr = dpr;
      this.w = size.x; this.h = size.y;
    }

    _sync() {
      const m = this.map;
      const z = m.getZoom();
      const s = 256 * Math.pow(2, z);
      const c = m.getCenter();
      const p = m.latLngToContainerPoint(c);
      this.scale = s;
      this.ox = p.x - absX(c.lng, s);
      this.oy = p.y - absY(c.lat, s);
      this.zoom = z;
    }

    px(lng) { return absX(lng, this.scale) + this.ox; }
    py(lat) { return absY(lat, this.scale) + this.oy; }

    _loop() {
      this._raf = requestAnimationFrame(() => this._loop());
      this.draw();
    }

    /* --------------------------------------------------------------- draw */
    draw() {
      const ctx = this.canvas.getContext('2d');
      const dpr = this.dpr || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, this.w, this.h);
      const st = this.state;

      // fondo: vectorial offline o mosaicos OSM (según el modo)
      if (!st.base || st.base === 'vector') this._drawVectorBase(ctx);
      this._drawRoads(ctx);
      if (st.layers.flow) this._drawFlow(ctx);
      if (st.layers.heat) this._drawHeat(ctx);
      if (st.layers.queues) this._drawQueues(ctx);
      this._drawTrucks(ctx);
      this._drawPlaceLabels(ctx);
      if (st.layers.ports) this._drawPorts(ctx);
      if (st.layers.munis) this._drawMunis(ctx);
    }

    /* topónimos de municipios: sólo si el layer está activo (el mapa es del puerto) */
    _drawPlaceLabels(ctx) {
      if (!this.state.layers.munis || this.zoom < 9.4) return;
      ctx.font = '10px Inter, sans-serif';
      for (const m of D.MUNICIPALITIES) {
        const x = this.px(m.latlng[1]), y = this.py(m.latlng[0]);
        if (x < -40 || y < -20 || x > this.w + 40 || y > this.h + 20) continue;
        ctx.fillStyle = 'rgba(8,12,17,.5)';
        const w = ctx.measureText(m.name).width;
        ctx.fillRect(x + 3, y - 8, w + 4, 12);
        ctx.fillStyle = 'rgba(170,186,202,.6)';
        ctx.fillText(m.name, x + 5, y + 1);
      }
    }

    /* --------------------------------------- fondo vectorial (100% offline) */
    _drawVectorBase(ctx) {
      // tierra
      ctx.fillStyle = '#0c1219';
      ctx.fillRect(0, 0, this.w, this.h);

      // graticula cada 0,25°
      ctx.strokeStyle = 'rgba(120,150,175,.055)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const b = this.map.getBounds();
      const lat0 = Math.floor(b.getSouth() * 4) / 4;
      for (let lat = lat0; lat <= b.getNorth(); lat += 0.25) {
        const y = this.py(lat);
        ctx.moveTo(0, y); ctx.lineTo(this.w, y);
      }
      const lng0 = Math.floor(b.getWest() * 4) / 4;
      for (let lng = lng0; lng <= b.getEast(); lng += 0.25) {
        const x = this.px(lng);
        ctx.moveTo(x, 0); ctx.lineTo(x, this.h);
      }
      ctx.stroke();

      // ríos (grosor con escala cartográfica: sublineal con el zoom)
      const rscale = Math.max(0.55, (this.zoom - 6) / 3.2);
      for (const r of D.RIVERS) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < r.pts.length; i++) {
          const x = this.px(r.pts[i][1]), y = this.py(r.pts[i][0]);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.width * rscale;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(120,190,225,.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // topónimos de referencia: los dibuja _drawPlaceLabels (siempre visible)
    }

    /* red vial de base */
    _drawRoads(ctx) {
      const zoom = this.zoom;
      ctx.lineCap = 'round';
      for (const e of this.geo.edges) {
        if (e.kind === 'rural' && zoom < 10) continue;
        ctx.beginPath();
        for (let i = 0; i < e.path.length; i++) {
          const x = this.px(e.path[i][1]), y = this.py(e.path[i][0]);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        const w = e.kind === 'autopista' ? 4.4 : e.kind === 'acceso' ? 2.6 : e.kind === 'rural' ? 1.6 : 3;
        ctx.strokeStyle = e.kind === 'acceso' ? 'rgba(120,140,165,.30)' : 'rgba(96,116,140,.26)';
        ctx.lineWidth = w;
        ctx.stroke();
      }
    }

    /* capa de flujo de tráfico: color por congestión + sentido */
    _drawFlow(ctx) {
      const t = performance.now() / 1000;
      for (const e of this.geo.edges) {
        if (e.kind === 'rural') continue;
        if (!e.count) continue;                 // sin tránsito no se colorea
        const ratio = e.count / e.cap;
        const r = Math.min(1, ratio);
        const col = r < 0.35 ? [79, 201, 138] : r < 0.7 ? [232, 163, 61] : [239, 91, 91];
        ctx.beginPath();
        for (let i = 0; i < e.path.length; i++) {
          const x = this.px(e.path[i][1]), y = this.py(e.path[i][0]);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = 'rgba(' + col.join(',') + ',' + (0.35 + 0.55 * r) + ')';
        ctx.lineWidth = (e.kind === 'autopista' ? 4.6 : 3.4) + r * 3;
        ctx.stroke();

        // flechas de sentido (sólo donde el flujo es relevante)
        if (e.count > 4 && this.zoom >= 10) {
          ctx.strokeStyle = 'rgba(255,255,255,.3)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([5, 11]);
          ctx.lineDashOffset = -t * 26;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    /* mapa de calor de densidad */
    _drawHeat(ctx) {
      const now = performance.now();
      if (now - this.lastHeat > 220) {
        this.lastHeat = now;
        this._computeHeat();
      }
      const b = this.map.getBounds();
      const x0 = this.px(b.getWest()), x1 = this.px(b.getEast());
      const y0 = this.py(b.getNorth()), y1 = this.py(b.getSouth());
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.62;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.heat, x0, y0, x1 - x0, y1 - y0);
      ctx.restore();
    }

    _computeHeat() {
      const N = 140;
      const data = this.heatData;
      data.fill(0);
      const b = this.map.getBounds();
      const west = b.getWest(), east = b.getEast(), north = b.getNorth(), south = b.getSouth();
      const st = this.state;
      for (const t of this.sim.trucks) {
        if (!this._visible(t)) continue;
        const gx = Math.round((t.x - south) / (north - south) * (N - 1));
        const gy = Math.round((east - t.y) / (east - west) * (N - 1));
        if (gx < 0 || gy < 0 || gx >= N || gy >= N) continue;
        // vecindad 3x3
        for (let i = -2; i <= 2; i++) {
          for (let j = -2; j <= 2; j++) {
            const x = gx + i, y = gy + j;
            if (x < 0 || y < 0 || x >= N || y >= N) continue;
            const w = (3 - Math.abs(i)) * (3 - Math.abs(j)) / 9;
            data[y * N + x] += w;
          }
        }
      }
      const img = this.heatCtx.createImageData(N, N);
      let max = 0;
      for (let i = 0; i < data.length; i++) if (data[i] > max) max = data[i];
      if (max <= 0) max = 1;
      for (let i = 0; i < data.length; i++) {
        const v = Math.min(1, data[i] / max);
        const p = i * 4;
        // rampa: azul -> verde -> amarillo -> rojo
        let r, g, bl;
        if (v < 0.35) { const k = v / 0.35; r = 30 + 40 * k; g = 90 + 90 * k; bl = 190 - 60 * k; }
        else if (v < 0.65) { const k = (v - 0.35) / 0.3; r = 70 + 160 * k; g = 180 - 20 * k; bl = 130 - 80 * k; }
        else { const k = (v - 0.65) / 0.35; r = 230; g = 160 - 110 * k; bl = 50 * (1 - k); }
        img.data[p] = r; img.data[p + 1] = g; img.data[p + 2] = bl;
        img.data[p + 3] = Math.min(235, v * 300);
      }
      this.heatCtx.putImageData(img, 0, 0);
    }

    /* caminos de acceso a puerto coloreados por retención */
    _drawQueues(ctx) {
      for (const p of D.PORTS) {
        const waiting = p.line.length + (p.blocked || 0);
        if (waiting <= 0) continue;
        const e = p._access;
        const crit = waiting / p.maxQ;
        ctx.beginPath();
        for (let i = 0; i < e.path.length; i++) {
          const x = this.px(e.path[i][1]), y = this.py(e.path[i][0]);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = crit > 0.6 ? 'rgba(239,91,91,.55)' : 'rgba(232,163,61,.45)';
        ctx.lineWidth = 3 + Math.min(6, crit * 8);
        ctx.stroke();

        // cola sobre la ruta: tramo de aproximación
        const app = p._approach;
        if (app && crit > 0.5) {
          const km = Math.min(app.lengthKm, (p.line.length + (p.blocked || 0)) * SPACING);
          const q = this.geo.pointOnEdge(app, app.lengthKm - km, true);
          const pos = this.geo.pointOnEdge(app, app.lengthKm, true);
          ctx.beginPath();
          ctx.moveTo(this.px(q.ll[1]), this.py(q.ll[0]));
          ctx.lineTo(this.px(pos.ll[1]), this.py(pos.ll[0]));
          ctx.strokeStyle = 'rgba(239,91,91,.35)';
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      }
    }

    /* ------------------------------------------------------------ camiones */
    _visible(t) {
      const f = this.state.filters;
      if (f.crops.size && !f.crops.has(t.crop)) return false;
      if (f.ports.size && !f.ports.has(t.portId)) return false;
      if (!f.status.has(t.status)) return false;
      if (f.muni && t.muniId !== f.muni) return false;
      return true;
    }

    _drawTrucks(ctx) {
      const dpr = this.dpr || 1;
      const zoom = this.zoom;
      const w = zoom < 9 ? 3.2 : zoom < 10 ? 4 : zoom < 12 ? 5 : zoom < 14 ? 6.4 : 8;
      const len = w * 2.1;
      const rotate = zoom >= 10;
      const colors = {};
      for (const c of D.CROPS) colors[c.id] = c.color;

      // pre-cálculo de posiciones (apila los camiones frenados al final de un tramo)
      const groups = new Map();
      const trucks = this.sim.trucks;
      for (let i = 0; i < trucks.length; i++) {
        const t = trucks[i];
        if (!this._visible(t)) continue;
        if (t.status === 'ruta' || t.status === 'retorno') {
          const leg = t.route[t.ri];
          if (!leg) continue;
          const e = this.geo.edges[leg.e];
          if (t.s >= e.lengthKm - 1e-6) {
            if (!groups.has(leg.e)) groups.set(leg.e, []);
            groups.get(leg.e).push(t);
          }
        }
      }
      const pos = new Map();
      for (const [edgeId, list] of groups) {
        list.sort((a, b) => (a._endSeq || 0) - (b._endSeq || 0));
        const e = this.geo.edges[edgeId];
        const leg = list[0].route[list[0].ri];
        for (let i = 0; i < list.length; i++) {
          const km = Math.max(0, e.lengthKm - i * SPACING);
          const q = this.geo.pointOnEdge(e, km, leg.f);
          pos.set(list[i].id, q);
        }
      }

      for (let i = 0; i < trucks.length; i++) {
        const t = trucks[i];
        if (!this._visible(t)) continue;
        const q = pos.get(t.id);
        const lng = q ? q.ll[1] : t.y;
        const lat = q ? q.ll[0] : t.x;
        const dir = q ? q.dir : t.dir;
        const x = this.px(lng), y = this.py(lat);
        if (x < -20 || y < -20 || x > this.w + 20 || y > this.h + 20) continue;

        let color = colors[t.crop];
        if (t.status === 'retorno') color = '#6b7d8f';
        else if (t.status === 'descarga') color = '#ffffff';

        if (rotate) {
          // setTransform en vez de save/translate/rotate/restore (mucho más rápido)
          const c = Math.cos(dir), s = Math.sin(dir);
          ctx.setTransform(dpr * c, dpr * s, -dpr * s, dpr * c, dpr * x, dpr * y);
          ctx.fillStyle = color;
          ctx.fillRect(-w / 2, -len / 2, w, len);
        } else {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = color;
          ctx.fillRect(x - w / 2, y - w / 2, w, w);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /* ------------------------------------------------------------ puertos */
    /* Los puertos son los protagonistas del mapa: marcador + placa con el
       nombre y la cola, y el puerto cliente resaltado. */
    _drawPorts(ctx) {
      const zoom = this.zoom;
      const now = performance.now() / 1000;
      for (const p of D.PORTS) {
        const waiting = p.line.length + (p.blocked || 0);
        const crit = waiting / p.maxQ;
        const sel = this.state.selectedPort === p.id;
        const x = this.px(p.latlng[1]), y = this.py(p.latlng[0]);
        const principal = p.type !== 'centro';

        // halo de retención
        if (waiting > 0) {
          const r = 13 + Math.min(30, waiting * 0.07);
          const g = ctx.createRadialGradient(x, y, 3, x, y, r);
          const col = crit > 0.6 ? '239,91,91' : '232,163,61';
          g.addColorStop(0, 'rgba(' + col + ',.55)');
          g.addColorStop(1, 'rgba(' + col + ',0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
        }

        // anillo pulsante del puerto cliente
        if (sel) {
          const ph = (now % 1.8) / 1.8;
          ctx.strokeStyle = 'rgba(255,202,107,' + (0.75 * (1 - ph)).toFixed(3) + ')';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, 13 + ph * 30, 0, 6.2832); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,202,107,.55)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, y, 13, 0, 6.2832); ctx.stroke();
        }

        // cuerpo del puerto (rombo)
        const s = sel ? 8 : principal ? 6.5 : 5;
        ctx.fillStyle = '#0b1017';
        ctx.strokeStyle = crit > 0.6 ? '#ef5b5b' : crit > 0.3 ? '#e8a33d' : '#48b8d0';
        ctx.lineWidth = sel ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y);
        ctx.closePath();
        ctx.fill(); ctx.stroke();

        // placa con el nombre y la cola
        const show = sel || principal || waiting > 15 || zoom >= 10.5;
        if (!show) continue;
        const name = sel ? p.name : p.short;
        const badge = waiting > 0 ? '+' + waiting : null;
        ctx.font = (sel ? '700 12px' : '600 10.5px') + ' Inter, sans-serif';
        const wn = ctx.measureText(name).width;
        ctx.font = '700 10px Inter, sans-serif';
        const wb = badge ? ctx.measureText(badge).width : 0;
        const bw = wn + (badge ? wb + 9 : 0) + 15;
        const bh = sel ? 20 : 17;
        const bx = x + 12, by = y - bh / 2;

        ctx.fillStyle = sel ? 'rgba(20,28,38,.95)' : 'rgba(10,15,21,.86)';
        ctx.strokeStyle = sel ? 'rgba(255,202,107,.8)' : 'rgba(62,80,100,.75)';
        ctx.lineWidth = 1;
        roundRect(ctx, bx, by, bw, bh, 3);
        ctx.fill(); ctx.stroke();

        ctx.font = (sel ? '700 12px' : '600 10.5px') + ' Inter, sans-serif';
        ctx.fillStyle = sel ? '#ffca6b' : '#c3d2e0';
        ctx.fillText(name, bx + 7, by + bh / 2 + (sel ? 4 : 3.5));
        if (badge) {
          ctx.font = '700 10px Inter, sans-serif';
          ctx.fillStyle = crit > 0.6 ? '#ff6b6b' : '#e8a33d';
          ctx.fillText(badge, bx + 7 + wn + 7, by + bh / 2 + (sel ? 4 : 3.5));
        }
      }
    }

    /* -------------------------------------------------------- municipios */
    _drawMunis(ctx) {
      if (this.zoom < 8) return;
      for (const m of D.MUNICIPALITIES) {
        const x = this.px(m.latlng[1]), y = this.py(m.latlng[0]);
        ctx.fillStyle = 'rgba(160,180,200,.5)';
        ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 6.2832); ctx.fill();
        if (this.zoom >= 9.5) {
          ctx.font = '10px Inter, sans-serif';
          ctx.fillStyle = 'rgba(190,205,220,.62)';
          ctx.fillText(m.name, x + 5, y + 3);
        }
      }
    }
  }

  /* =========================================================================
     Gráficos
     ========================================================================= */
  function setup(canvas) {
    const dpr = global.devicePixelRatio || 1;
    // tamaño taken del layout (CSS), nunca del atributo: si se usara el atributo
    // ya escalado por dpr, cada refresh multiplicaría por dpr (growth exponencial)
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || canvas.clientWidth || 300));
    const h = Math.max(1, Math.round(rect.height || canvas.clientHeight || 100));
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function axes(ctx, w, h, pad, max, color) {
    ctx.strokeStyle = '#22303f'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const y = pad.t + (h - pad.t - pad.b) * (i / 3);
      ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#5d6f83';
    ctx.font = '9px Inter, sans-serif';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 3; i++) {
      const y = pad.t + (h - pad.t - pad.b) * (i / 3);
      ctx.fillText(Math.round(max * (3 - i) / 3), pad.l - 4, y + 3);
    }
    ctx.textAlign = 'left';
  }

  function bars(canvas, series, opts) {
    opts = opts || {};
    const { ctx, w, h } = setup(canvas);
    const pad = { l: 30, r: 6, t: 8, b: 16 };
    let max = 0;
    for (const s of series) max = Math.max(max, s.value);
    max = max || 1;
    axes(ctx, w, h, pad, max);
    const bw = (w - pad.l - pad.r) / series.length;
    const hh = h - pad.t - pad.b;
    series.forEach((s, i) => {
      const bh = (s.value / max) * hh;
      ctx.fillStyle = s.color || '#e8a33d';
      const x = pad.l + i * bw + bw * 0.18;
      const y = pad.t + hh - bh;
      ctx.fillRect(x, y, bw * 0.64, bh);
    });
    ctx.fillStyle = '#5d6f83';
    ctx.font = '9px Inter, sans-serif';
    ctx.textAlign = 'center';
    series.forEach((s, i) => {
      if (i % (opts.every || 3) === 0) {
        ctx.fillText(s.label, pad.l + i * bw + bw / 2, h - 4);
      }
    });
    ctx.textAlign = 'left';
  }

  function groupedBars(canvas, a, b, opts) {
    opts = opts || {};
    const { ctx, w, h } = setup(canvas);
    const pad = { l: 30, r: 6, t: 8, b: 16 };
    let max = 0;
    for (let i = 0; i < a.length; i++) max = Math.max(max, a[i], b[i]);
    max = max || 1;
    axes(ctx, w, h, pad, max);
    const bw = (w - pad.l - pad.r) / a.length;
    const hh = h - pad.t - pad.b;
    for (let i = 0; i < a.length; i++) {
      const x = pad.l + i * bw;
      ctx.fillStyle = opts.colorA || '#48b8d0';
      const ha = (a[i] / max) * hh;
      ctx.fillRect(x + bw * 0.08, pad.t + hh - ha, bw * 0.4, ha);
      ctx.fillStyle = opts.colorB || '#e8a33d';
      const hb = (b[i] / max) * hh;
      ctx.fillRect(x + bw * 0.52, pad.t + hh - hb, bw * 0.4, hb);
    }
    ctx.fillStyle = '#5d6f83'; ctx.font = '9px Inter, sans-serif'; ctx.textAlign = 'center';
    for (let i = 0; i < a.length; i++) {
      if (i % (opts.every || 3) === 0) ctx.fillText(String(i).padStart(2, '0'), pad.l + i * bw + bw / 2, h - 4);
    }
    ctx.textAlign = 'left';
    // leyenda
    ctx.fillStyle = opts.colorA || '#48b8d0'; ctx.fillRect(pad.l, 2, 8, 8);
    ctx.fillStyle = '#8497ab'; ctx.fillText(opts.labelA || 'A', pad.l + 12, 9);
    ctx.fillStyle = opts.colorB || '#e8a33d'; ctx.fillRect(pad.l + 62, 2, 8, 8);
    ctx.fillStyle = '#8497ab'; ctx.fillText(opts.labelB || 'B', pad.l + 74, 9);
  }

  function lines(canvas, seriesList, opts) {
    opts = opts || {};
    const { ctx, w, h } = setup(canvas);
    const pad = { l: 30, r: 6, t: 8, b: 16 };
    let max = 0;
    for (const s of seriesList) for (const v of s.values) if (v > max) max = v;
    max = max || 1;
    axes(ctx, w, h, pad, max);
    const hh = h - pad.t - pad.b;
    for (const s of seriesList) {
      ctx.beginPath();
      s.values.forEach((v, i) => {
        const x = pad.l + (w - pad.l - pad.r) * (s.values.length > 1 ? i / (s.values.length - 1) : 0);
        const y = pad.t + hh - (v / max) * hh;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      });
      ctx.strokeStyle = s.color || '#e8a33d';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      if (s.fill) {
        ctx.lineTo(pad.l + (w - pad.l - pad.r), pad.t + hh);
        ctx.lineTo(pad.l, pad.t + hh);
        ctx.closePath();
        ctx.fillStyle = s.fill;
        ctx.fill();
      }
    }
    ctx.fillStyle = '#5d6f83'; ctx.font = '9px Inter, sans-serif';
    ctx.textAlign = 'center';
    const n = seriesList[0] ? seriesList[0].values.length : 0;
    for (let i = 0; i < n; i += Math.ceil(n / 8)) {
      ctx.fillText(String(i).padStart(2, '0'), pad.l + (w - pad.l - pad.r) * (i / Math.max(1, n - 1)), h - 4);
    }
    ctx.textAlign = 'left';
  }

  function donut(canvas, items) {
    const { ctx, w, h } = setup(canvas);
    const total = items.reduce((a, i) => a + i.value, 0) || 1;
    const cx = w * 0.27, cy = h / 2, r = Math.min(h / 2 - 12, w * 0.24);
    let a0 = -Math.PI / 2;
    for (const it of items) {
      if (it.value <= 0) continue;
      const a1 = a0 + (it.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, a1);
      ctx.closePath();
      ctx.fillStyle = it.color;
      ctx.fill();
      a0 = a1;
    }
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.56, 0, 6.2832);
    ctx.fillStyle = '#151e29'; ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d8e3ee';
    ctx.font = '600 13px Inter, sans-serif';
    ctx.fillText(Math.round(total).toLocaleString('es-AR'), cx, cy - 1);
    ctx.fillStyle = '#5d6f83';
    ctx.font = '8.5px Inter, sans-serif';
    ctx.fillText('camiones', cx, cy + 11);
    ctx.textAlign = 'left';
    // leyenda
    ctx.font = '10px Inter, sans-serif';
    items.forEach((it, i) => {
      const lx = w * 0.55, ly = 16 + i * 17;
      ctx.fillStyle = it.color;
      ctx.fillRect(lx, ly - 7, 8, 8);
      ctx.fillStyle = '#8497ab';
      ctx.fillText(it.label, lx + 13, ly);
      ctx.fillStyle = '#5d6f83';
      ctx.textAlign = 'right';
      ctx.fillText(Math.round(it.value / total * 100) + '%', w - 4, ly);
      ctx.textAlign = 'left';
    });
  }

  function hbars(canvas, items) {
    const { ctx, w, h } = setup(canvas);
    const max = Math.max(1, ...items.map(i => i.value));
    const lh = h / Math.max(1, items.length);
    items.forEach((it, i) => {
      const y = i * lh + 2;
      ctx.fillStyle = '#8497ab';
      ctx.font = '9.5px Inter, sans-serif';
      let lbl = it.label;
      while (ctx.measureText(lbl).width > 92 && lbl.length > 4) lbl = lbl.slice(0, -1);
      ctx.fillText(lbl, 2, y + lh / 2 + 1);
      const bw = (w - 132) * (it.value / max);
      ctx.fillStyle = it.color || '#e8a33d';
      ctx.fillRect(100, y + lh / 2 - 4, Math.max(1, bw), 8);
      ctx.fillStyle = '#5d6f83';
      ctx.textAlign = 'right';
      ctx.fillText(it.value.toLocaleString('es-AR'), w - 2, y + lh / 2 + 1);
      ctx.textAlign = 'left';
    });
  }

  global.RENDER = { SimRenderer, bars, groupedBars, lines, donut, hbars, setup };
})(typeof window !== 'undefined' ? window : globalThis);
