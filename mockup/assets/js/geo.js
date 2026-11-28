/* =============================================================================
   geo.js — grafo viario, geometría de rutas y ruteo (Dijkstra) de la Demo Interactiva.
   Todo corre en el navegador y también en Node (para test headless).
   ============================================================================= */
(function (global) {
  'use strict';

  const D = global.APP_DATA;

  /* ------------------------------------------------------------- utilidades */
  const R_EARTH = 6371;
  function haversine(a, b) {
    const dLat = (b[0] - a[0]) * Math.PI / 180;
    const dLng = (b[1] - a[1]) * Math.PI / 180;
    const la1 = a[0] * Math.PI / 180, la2 = b[0] * Math.PI / 180;
    const s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  function pathLength(pts) {
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]);
    return d;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* Velocidad libre (km/h) y densidad de atasco (camiones por km) por tipo */
  const KIND = {
    ruta:      { speed: 58, cap: 22, vmin: 5 },
    autopista: { speed: 70, cap: 26, vmin: 5 },
    acceso:    { speed: 26, cap: 30, vmin: 3 },
    rural:     { speed: 44, cap: 14, vmin: 6 }
  };

  /* ------------------------------------------------------------ construcción */
  function build() {
    const rnd = mulberry32(20260120);
    const nodes = {};
    for (const id in D.NODES) nodes[id] = { id, latlng: D.NODES[id].slice(), edges: [] };

    const edges = [];
    const edgeByKey = {};

    function addEdge(o) {
      const e = {
        id: edges.length,
        from: o.from, to: o.to,
        name: o.name, kind: o.kind,
        tag: o.tag || '',
        portId: o.portId || null,
        path: o.path,
        lengthKm: pathLength(o.path),
        speed: o.speed != null ? o.speed : KIND[o.kind].speed,
        vmin: o.vmin != null ? o.vmin : KIND[o.kind].vmin,
        cap: o.cap != null ? o.cap : Math.max(6, KIND[o.kind].cap * pathLength(o.path)),
        width: o.width || 2.4,
        count: 0,
        flow: 0,          // caudal acumulado (camiones/h) estimado
        cum: null
      };
      // distancias acumuladas sobre la traza (y su inversa)
      const cum = [0];
      for (let i = 1; i < e.path.length; i++) cum.push(cum[i - 1] + haversine(e.path[i - 1], e.path[i]));
      e.cum = cum;
      e.pathRev = e.path.slice().reverse();
      const cumRev = [0];
      for (let i = 1; i < e.pathRev.length; i++) cumRev.push(cumRev[i - 1] + haversine(e.pathRev[i - 1], e.pathRev[i]));
      e.cumRev = cumRev;
      edges.push(e);
      edgeByKey[o.from + '>' + o.to + '#' + (o.tag || '')] = e;
      nodes[o.from].edges.push(e);
      nodes[o.to].edges.push(e);
      return e;
    }

    /* --- corredores: se corta en aristas por cada par de nodos consecutivos */
    for (const c of D.CORRIDORS) {
      // expande la traza: nodos y quiebres
      const seq = [];
      for (const p of c.pts) {
        const [id, ll] = p;
        seq.push({ id, ll: ll || (id ? D.NODES[id] : null) });
      }
      let cur = null, curPath = [];
      for (const s of seq) {
        if (!cur) { cur = s.id; curPath = [s.ll]; continue; }
        curPath.push(s.ll);
        if (s.id && s.id !== cur) {
          // arista cur -> s.id con la traza acumulada
          addEdge({
            from: cur, to: s.id, name: c.name, kind: c.kind,
            path: curPath.slice(), width: c.width, tag: c.id
          });
          cur = s.id; curPath = [s.ll];
        }
      }
    }

    /* --- accesos a puerto (cuello de botella) */
    const accessEdges = {};
    for (const port of D.PORTS) {
      const def = D.ACCESS_PATHS[port.id];
      const pts = def.map(p => p[1] || D.NODES[p[0]]);
      // nodo ficticio de la puerta del puerto
      const gateId = port.id + '@gate';
      nodes[gateId] = { id: gateId, latlng: port.latlng.slice(), edges: [], gate: true };
      const e = addEdge({
        from: port.node, to: gateId, name: 'Acceso ' + port.short,
        kind: 'acceso', path: pts, width: 3.2, tag: 'acc_' + port.id, portId: port.id
      });
      accessEdges[port.id] = e;
    }

    /* --- aristas rurales de municipios que no están en corredor */
    const MUNI_NODE = {};
    for (const m of D.MUNICIPALITIES) {
      if (nodes[m.id]) { MUNI_NODE[m.id] = m.id; continue; }
      nodes[m.id] = { id: m.id, latlng: m.latlng.slice(), edges: [] };
      MUNI_NODE[m.id] = m.id;
    }
    const RURAL_LINKS = [
      ['arribenos', 'armstrong'], ['jposse', 'cgomez'], ['groca', 'wheelwright'],
      ['teodelina', 'wheelwright'], ['hughes', 'pergamino']
    ];
    for (const [from, to] of RURAL_LINKS) {
      if (!nodes[from] || !nodes[to]) continue;
      const a = nodes[from].latlng, b = nodes[to].latlng;
      const mid = [(a[0] + b[0]) / 2 + 0.02, (a[1] + b[1]) / 2 - 0.03];
      addEdge({ from, to, name: 'Camino rural', kind: 'rural', path: [a, mid, b], width: 2.0, tag: 'rural_' + from });
    }

    /* -------------------------------------------------------------- ruteo */
    function dijkstra(from, to, opts) {
      opts = opts || {};
      const dist = {}, prev = {}, visited = new Set();
      for (const id in nodes) dist[id] = Infinity;
      dist[from] = 0;
      const queue = [[0, from]];
      while (queue.length) {
        queue.sort((a, b) => a[0] - b[0]);
        const [d, u] = queue.shift();
        if (visited.has(u)) continue;
        visited.add(u);
        if (u === to) break;
        for (const e of nodes[u].edges) {
          if (e.kind === 'acceso') continue;               // no se transita por el medio
          const v = e.from === u ? e.to : e.from;
          if (visited.has(v)) continue;
          // penalización para no "cortar" por accesos Rurales shortcuts
          let w = e.lengthKm / e.speed * 60;               // minutos
          if (e.kind === 'rural') w *= 1.15;
          const nd = d + w;
          if (nd < dist[v]) { dist[v] = nd; prev[v] = e; queue.push([nd, v]); }
        }
      }
      if (!isFinite(dist[to])) return null;
      const chain = [];
      let cur = to;
      while (cur !== from) {
        const e = prev[cur];
        if (!e) return null;
        // f = true si el tramo se recorre en el sentido geométrico (from -> to)
        const f = (e.from === cur) ? false : true;
        chain.push({ edge: e, f });
        cur = f ? e.from : e.to;
      }
      chain.reverse();
      return chain;
    }

    /* --- rutas precalculadas municipio -> puerto (cache) */
    const routes = {};
    const approachCount = {};   // puerto -> arista previa más usada
    for (const m of D.MUNICIPALITIES) {
      for (const p of D.PORTS) {
        const chain = dijkstra(m.id, p.node);
        if (!chain) continue;
        const legs = chain.map(c => ({ e: c.edge.id, f: c.f }));
        routes[m.id + '>' + p.id] = legs;
        const last = chain[chain.length - 1];
        if (last) {
          approachCount[p.id] = approachCount[p.id] || {};
          approachCount[p.id][last.edge.id] = (approachCount[p.id][last.edge.id] || 0) + 1;
        }
      }
    }

    /* arista de aproximación principal de cada puerto */
    const approach = {};
    for (const p of D.PORTS) {
      const cnt = approachCount[p.id] || {};
      let best = null, bestN = -1;
      for (const id in cnt) if (cnt[id] > bestN) { bestN = cnt[id]; best = edges[id]; }
      approach[p.id] = best;
    }

    /* --- cola: recorrido físico desde la puerta hacia atrás */
    for (const p of D.PORTS) {
      const acc = accessEdges[p.id];
      const app = approach[p.id];
      p._access = acc;
      p._approach = app;
      // capacidad de almacenamiento del acceso (camiones que entran en la vía)
      p._storage = Math.max(8, Math.floor(acc.lengthKm / D.SIM_DEFAULTS.spacingKm));
      // polilínea de cola: acceso (puerta -> cruce) + aproximación invertida
      const qp = acc.path.slice().reverse();
      if (app) {
        const fwd = app.from === acc.from ? app.path.slice() : app.path.slice().reverse();
        for (let i = fwd.length - 2; i >= 0; i--) qp.push(fwd[i]);
      }
      p._queuePath = qp;
      p._queueCum = [0];
      for (let i = 1; i < qp.length; i++) {
        p._queueCum.push(p._queueCum[i - 1] + haversine(qp[i - 1], qp[i]));
      }
      p._queueLenKm = p._queueCum[p._queueCum.length - 1];
      // tramo de la ruta (ruta provincial) donde se produce el embotellamiento
      p._bottleneck = app ? app.name : 'Acceso ' + p.short;
    }

    return { nodes, edges, accessEdges, routes, approach, edgeByKey, dijkstra, pointAt, pointOnEdge, bearing };
  }

  /* Posición sobre una polilínea a X km desde el inicio */
  function pointAt(path, cum, km) {
    if (km <= 0) return { ll: path[0], dir: bearing(path[0], path[1] || path[0]) };
    const total = cum[cum.length - 1];
    if (km >= total) {
      const n = path.length;
      return { ll: path[n - 1], dir: bearing(path[n - 2] || path[n - 1], path[n - 1]) };
    }
    let i = 1;
    while (i < cum.length && cum[i] < km) i++;
    const t = (km - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1]);
    const a = path[i - 1], b = path[i];
    return { ll: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: bearing(a, b) };
  }

  function bearing(a, b) {
    const toRad = Math.PI / 180;
    const dLng = (b[1] - a[1]) * toRad;
    const la1 = a[0] * toRad, la2 = b[0] * toRad;
    const y = Math.sin(dLng) * Math.cos(la2);
    const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLng);
    return Math.atan2(y, x);
  }

  /* Posición sobre una arista respetando el sentido de circulación */
  function pointOnEdge(e, km, forward) {
    return forward ? pointAt(e.path, e.cum, km) : pointAt(e.pathRev, e.cumRev, km);
  }

  global.GEO = { build, haversine, pathLength, pointAt, bearing, KIND };
})(typeof window !== 'undefined' ? window : globalThis);
