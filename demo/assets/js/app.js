/* =============================================================================
   app.js — UI de la Demo Interactiva "Puerto Digital · Gran Rosario"
   ============================================================================= */
(function () {
  'use strict';

  const D = window.APP_DATA;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('es-AR'));
  const fmt1 = (n) => (n == null ? '—' : n.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

  /* ------------------------------------------------------------- estado */
  const state = {
    running: true,
    speed: 60,
    volume: 5000,
    view: 'puerto',              // 'puerto' (puerta) | 'region'
    selectedPort: 'sanlorenzo',  // el cliente: el puerto
    filters: {
      crops: new Set(),
      status: new Set(['ruta', 'cola', 'descarga', 'retorno']),
      ports: new Set(),
      muni: ''
    },
    layers: { trucks: true, flow: true, queues: true, heat: false, ports: true, munis: false, labels: true },
    lastFrame: 0,
    uiAcc: 0
  };

  let geo, sim, map, renderer, markers = {};
  let dataset = 'resumen';

  /* ================================================================== init */
  function init() {
    if (!window.L) {
      document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif;color:#d8e3ee">' +
        'No se pudo cargar Leaflet. Revisá la conexión o serví <code>assets/vendor/leaflet.js</code>.</div>';
      return;
    }
    geo = window.GEO.build();
    sim = new window.SIM.Simulation(geo, { trucksPerDay: state.volume });

    buildMap();
    buildChips();
    buildStatusChecks();
    buildPortList();
    buildLayerChecks();
    buildOriginSelects();
    buildTabs();
    buildDatasets();
    buildLegend();
    bindControls();

    renderer = new window.RENDER.SimRenderer(map, sim, geo, state);
    renderer.addTo(map);

    // Arranca con el puerto seleccionado y sus ciudades cercanas visibles.
    selectPort(state.selectedPort, false);
    framePort(state.selectedPort);
    updateViewTag();

    // expuestos para pruebas automatizadas / debugging
    window.__sim = sim; window.__geo = geo; window.__map = map; window.__state = state;
    window.__renderer = renderer;

    sim.seekTo(9);
    requestAnimationFrame(loop);
    refreshAll();
  }

  /* ------------------------------------------------------------- mapa */
  /* Fondos disponibles. El primero es el default porque no requiere clave ni
     bloquea peticiones; el vectorial propio es el fallback offline. */
  const BASES = [
    {
      id: 'esri-sat', name: 'Esri Satélite',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics · datos sintéticos',
      maxZoom: 19
    },
    {
      id: 'esri-dark', name: 'Esri Dark Gray',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; <a href="https://www.esri.com">Esri</a> · datos sintéticos de demostración',
      maxZoom: 16
    },
    {
      id: 'osm', name: 'OpenStreetMap',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · datos sintéticos',
      dark: true, maxZoom: 19
    },
    {
      id: 'vector', name: 'Vectorial (offline)', url: null,
      attribution: 'Fondo vectorial propio · datos sintéticos de demostración'
    }
  ];
  const BASE_ORDER = BASES.map(b => b.id);

  function buildMap() {
    map = L.map('map', {
      zoomControl: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
      preferCanvas: true
    });
    map.setView([-32.95, -60.95], 9);
    map.setMaxBounds([[-35.6, -63.2], [-30.6, -58.8]]);

    // panes separados: el filtro de estilo se aplica sólo al fondo, no a las
    // etiquetas (si no, el texto queda invertido y es ilegible)
    map.createPane('base');
    map.getPane('base').style.zIndex = 200;
    map.createPane('labels');
    map.getPane('labels').style.zIndex = 260;

    map._baseLayer = null;
    map._labelLayer = null;
    setBase('esri-sat');

    // marcadores de puerto (para click / tooltip) — el resto se dibuja en canvas
    for (const p of D.PORTS) {
      const m = L.circleMarker(p.latlng, {
        radius: 9, color: '#0d1218', weight: 0, fillOpacity: 0, interactive: true
      }).addTo(map);
      m.bindTooltip(p.name, { direction: 'top', offset: [0, -8], className: 'port-tip' });
      m.on('click', () => { state.view = 'puerto'; selectPort(p.id, true); });
      m.on('mouseover', () => showToast('<b>' + p.name + '</b><br>' + p.reqs.join(' · ')));
      m.on('mouseout', hideToast);
      markers[p.id] = m;
    }
  }

  function setAttribution(mode) {
    const el = map.attributionControl.getContainer();
    const def = BASES.find(b => b.id === mode) || BASES[0];
    el.innerHTML = def.attribution +
      (mode === 'vector' ? ' · <a href="https://www.openstreetmap.org/copyright">OSM</a>' : '');
  }

  /* Cambia el fondo del mapa */
  function setBase(id) {
    const def = BASES.find(b => b.id === id) || BASES[0];
    state.base = def.id;
    if (map._baseLayer) { map.removeLayer(map._baseLayer); map._baseLayer = null; }
    if (map._labelLayer) { map.removeLayer(map._labelLayer); map._labelLayer = null; }

    if (def.url) {
      const layer = L.tileLayer(def.url, {
        attribution: '', maxZoom: def.maxZoom || 19, pane: 'base',
        keepBuffer: 1, updateWhenIdle: true, crossOrigin: false
      });
      let errors = 0;
      layer.on('tileerror', () => {
        // si el proveedor falla, se prueba el siguiente de la cadena
        if (++errors === 3) {
          const nxt = nextBase();
          toast('El proveedor «' + def.name + '» no respondió. Se cambió a «' + nxt + '».');
        }
      });
      layer.addTo(map);
      map._baseLayer = layer;
      if (def.labels) {
        const lbl = L.tileLayer(def.labels, {
          maxZoom: def.maxZoom || 19, opacity: 0.9, pane: 'labels',
          keepBuffer: 1, updateWhenIdle: true
        });
        lbl.addTo(map);
        map._labelLayer = lbl;
      }
    }
    const c = map.getContainer();
    c.classList.remove('bg-esri-dark', 'bg-esri-sat', 'bg-osm');
    c.classList.add('bg-' + def.id);
    setAttribution(def.id);
    updateBaseLegend();
    $('#btn-style').title = 'Fondo: ' + def.name + ' — clic para cambiar';
  }

  /* Cicla entre los fondos disponibles */
  function cycleBase() {
    const i = BASE_ORDER.indexOf(state.base);
    setBase(BASE_ORDER[(i + 1) % BASE_ORDER.length]);
  }

  /* siguiente proveedor de la cadena (usado si uno falla) */
  function nextBase() {
    const i = BASE_ORDER.indexOf(state.base);
    const id = BASE_ORDER[(i + 1) % BASE_ORDER.length];
    setBase(id);
    const def = BASES.find(b => b.id === id);
    return def ? def.name : id;
  }

  /* --------------------------------------------------------- filtros UI */
  function buildChips() {
    const wrap = $('#crop-chips');
    wrap.innerHTML = '';
    const todas = document.createElement('div');
    todas.className = 'chip';
    todas.innerHTML = '<i style="background:#8497ab"></i>Todas';
    todas.title = 'Mostrar todas las cosechas';
    todas.onclick = () => {
      state.filters.crops.clear();
      syncChips();
      updateOpenData();
    };
    wrap.appendChild(todas);
    for (const c of D.CROPS) {
      const el = document.createElement('div');
      el.className = 'chip';
      el.style.setProperty('--c', c.color);
      el.innerHTML = '<i></i>' + c.label + ' <b data-count="' + c.id + '">0</b>';
      el.title = 'Mostrar sólo ' + c.label;
      el.onclick = () => {
        if (state.filters.crops.has(c.id)) state.filters.crops.delete(c.id);
        else state.filters.crops.add(c.id);
        syncChips();
        updateOpenData();
      };
      wrap.appendChild(el);
    }
    syncChips();
  }

  function syncChips() {
    const f = state.filters.crops;
    $$('#crop-chips .chip').forEach((el, i) => {
      if (i === 0) { el.classList.toggle('on-all', f.size === 0); return; }
      const id = D.CROPS[i - 1].id;
      el.classList.toggle('off', f.size > 0 && !f.has(id));
    });
  }

  function buildStatusChecks() {
    const wrap = $('#status-checks');
    const defs = [
      ['ruta', 'En ruta'], ['cola', 'En cola'], ['descarga', 'Descargando'], ['retorno', 'Vacío retorno']
    ];
    wrap.innerHTML = '';
    for (const [id, label] of defs) {
      const el = document.createElement('div');
      el.className = 'chk on';
      el.innerHTML = '<i></i>' + label + ' <b data-st="' + id + '">0</b>';
      el.onclick = () => {
        if (state.filters.status.has(id)) state.filters.status.delete(id);
        else state.filters.status.add(id);
        if (!state.filters.status.size) state.filters.status.add(id);
        el.classList.toggle('on', state.filters.status.has(id));
      };
      wrap.appendChild(el);
    }
  }

  function buildPortList() {
    const wrap = $('#port-list');
    wrap.innerHTML = '';
    for (const p of D.PORTS) {
      const el = document.createElement('div');
      el.className = 'prow';
      el.dataset.port = p.id;
      el.innerHTML =
        '<i style="background:' + (p.type === 'export' ? '#e8a33d' : p.type === 'zonal' ? '#48b8d0' : '#4fc98a') + '"></i>' +
        '<span class="nm">' + p.short + '<small>' + (p.type === 'export' ? 'export' : p.type === 'zonal' ? 'zonal' : 'centro') + '</small></span>' +
        '<span class="q"><b data-q="' + p.id + '">0</b></span>' +
        '<span class="bar"><i data-bar="' + p.id + '" style="width:0"></i></span>';
      el.onclick = () => {
        // click = ir a la puerta de ese puerto
        state.view = 'puerto';
        selectPort(p.id, true);
      };
      wrap.appendChild(el);
    }
  }

  function buildLayerChecks() {
    const wrap = $('#layer-checks');
    const defs = [
      ['trucks', 'Camiones'], ['flow', 'Flujo tránsito'], ['queues', 'Colas'],
      ['heat', 'Mapa de calor'], ['ports', 'Puertos'], ['munis', 'Municipios']
    ];
    wrap.innerHTML = '';
    for (const [id, label] of defs) {
      const el = document.createElement('div');
      el.className = 'chk' + (state.layers[id] ? ' on' : '');
      el.innerHTML = '<i></i>' + label;
      el.onclick = () => {
        state.layers[id] = !state.layers[id];
        el.classList.toggle('on', state.layers[id]);
      };
      wrap.appendChild(el);
    }
  }

  function buildOriginSelects() {
    const provs = Array.from(new Set(D.MUNICIPALITIES.map(m => m.prov))).sort();
    const selP = $('#sel-prov'), selD = $('#sel-dept'), selM = $('#sel-muni');
    selP.innerHTML = '<option value="">Todas</option>' + provs.map(p => '<option>' + p + '</option>').join('');
    const fillDepts = () => {
      const pv = selP.value;
      const depts = Array.from(new Set(D.MUNICIPALITIES.filter(m => !pv || m.prov === pv).map(m => m.dept))).sort();
      selD.innerHTML = '<option value="">Todos</option>' + depts.map(d => '<option>' + d + '</option>').join('');
      fillMun();
    };
    const fillMun = () => {
      const pv = selP.value, dv = selD.value;
      const list = D.MUNICIPALITIES.filter(m => (!pv || m.prov === pv) && (!dv || m.dept === dv));
      selM.innerHTML = '<option value="">Todos</option>' + list.map(m => '<option value="' + m.id + '">' + m.name + '</option>').join('');
    };
    fillDepts();
    selP.onchange = () => { fillDepts(); state.filters.muni = selM.value; };
    selD.onchange = () => { fillMun(); state.filters.muni = selM.value; };
    selM.onchange = () => { state.filters.muni = selM.value; };
  }

  function buildTabs() {
    $$('#tabs .tab').forEach(t => {
      t.onclick = () => {
        $$('#tabs .tab').forEach(x => x.classList.remove('active'));
        $$('.tabpane').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        $('#tab-' + t.dataset.tab).classList.add('active');
        if (t.dataset.tab === 'flow') drawFlowCharts();
        if (t.dataset.tab === 'gate') refreshPortTab(sim.portStats());
      };
    });
  }

  function buildLegend() {
    $('#lg-crops').innerHTML = D.CROPS.map(c =>
      '<div><i style="background:' + c.color + '"></i>' + c.label + '</div>').join('');
    updateBaseLegend();
  }

  function updateBaseLegend() {
    const el = $('#lg-base');
    if (!el) return;
    const def = BASES.find(b => b.id === state.base);
    el.innerHTML = 'Fondo: ' + (def ? def.name : '—');
  }

  /* ------------------------------------------------------- datasets UI */
  const DATASETS = {
    resumen: {
      title: 'Resumen de carga por puerto y origen',
      format: 'csv',
      desc: 'Viajes, toneladas y espera promedio agregados por cosecha, municipio de origen y puerto de destino.',
      build: () => buildResumen()
    },
    colas: {
      title: 'Colas por puerto (estado en vivo)',
      format: 'csv',
      desc: 'Estado operativo de cada puerto: camiones en cola, retención en la ruta de acceso, capacidad y velocidad de servicio.',
      build: () => buildColas()
    },
    geojson: {
      title: 'Camiones en tránsito (GeoJSON)',
      format: 'geojson',
      desc: 'Posición en tiempo real de cada camión con su carga declarada: cosecha, toneladas, origen, destino y estado.',
      build: () => buildGeoJSON()
    },
    muni: {
      title: 'Producción municipal por cosecha',
      format: 'csv',
      desc: 'Estimación de producción por municipio, departamento y provincia (base del cálculo de demanda de camiones).',
      build: () => buildMuni()
    }
  };

  function buildDatasets() {
    const wrap = $('#ds-list');
    wrap.innerHTML = '';
    for (const id in DATASETS) {
      const d = DATASETS[id];
      const el = document.createElement('div');
      el.className = 'ds' + (id === dataset ? ' active' : '');
      el.innerHTML = '<span>' + d.title + '</span><code>' + d.format + '</code>';
      el.onclick = () => {
        dataset = id;
        $$('#ds-list .ds').forEach(x => x.classList.remove('active'));
        el.classList.add('active');
        updateOpenData();
      };
      wrap.appendChild(el);
    }
    $('#ds-metadata').textContent = JSON.stringify(window.EXPORT.metadata(), null, 2);
  }

  /* --------------------------------------------------------- agregados */
  // los constructores de dataset viven en assets/js/export.js (compartidos con Node)
  const buildResumen = () => window.EXPORT.buildResumen(sim);
  const buildColas = () => window.EXPORT.buildColas(sim);
  const buildGeoJSON = () => window.EXPORT.buildGeoJSON(sim);
  const buildMuni = () => window.EXPORT.buildMuni();

  /* ------------------------------------------------------ tabla + export */
  let sortState = { col: null, dir: -1 };

  function updateOpenData() {
    const d = DATASETS[dataset].build();
    // la vista previa respeta el filtro de cosecha y de puerto activos
    const f = state.filters.crops;
    const pf = state.filters.ports;
    let rows0 = d.rows.filter(r => (!f.size || !r.cropId || f.has(r.cropId)) &&
      (!pf.size || !r.portId || !r._portId || pf.has(r.portId) || pf.has(r._portId)));
    $('#ds-title').textContent = DATASETS[dataset].title;
    $('#ds-count').textContent = rows0.length + ' filas · ' + DATASETS[dataset].format +
      (f.size ? ' · filtro: ' + Array.from(f).map(c => D.CROP_BY_ID[c].label).join(', ') : '');
    let rows = rows0.slice();
    if (sortState.col) {
      const c = sortState.col;
      rows.sort((a, b) => {
        const x = a[c], y = b[c];
        if (typeof x === 'number' && typeof y === 'number') return (x - y) * sortState.dir;
        return String(x).localeCompare(String(y)) * sortState.dir;
      });
    }
    const t = $('#ds-table');
    t.innerHTML = '<thead><tr>' + d.cols.map(c =>
      '<th data-c="' + c + '">' + c.replace(/_/g, ' ') + '</th>').join('') + '</tr></thead><tbody>' +
      rows.slice(0, 400).map(r => '<tr>' + d.cols.map(c => {
        const v = r[c];
        const cls = typeof v === 'number' ? ' class="num"' : '';
        const val = c === 'cosecha' ? '<span class="cropdot" style="background:' +
          (D.CROP_BY_ID[r.cropId] ? D.CROP_BY_ID[r.cropId].color : '#888') + '"></span>' + v : v;
        return '<td' + cls + '>' + val + '</td>';
      }).join('') + '</tr>').join('') + '</tbody>';
    $$('#ds-table thead th').forEach(th => {
      th.onclick = () => {
        const c = th.dataset.c;
        if (sortState.col === c) sortState.dir *= -1; else { sortState.col = c; sortState.dir = 1; }
        updateOpenData();
      };
    });
  }

  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Descargando ' + filename);
  }

  function toCSV(cols, rows) {
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return cols.join(',') + '\n' + rows.map(r => cols.map(c => esc(r[c])).join(',')).join('\n');
  }

  function bindDownloads() {
    $$('[data-dl]').forEach(btn => {
      btn.onclick = () => {
        const kind = btn.dataset.dl;
        const stamp = sim.dateLabel.replace(/-/g, '') + '-' + sim.clockString().replace(':', '');
        if (kind === 'geojson') {
          const d = buildGeoJSON();
          download('camiones-en-vivo-' + stamp + '.geojson', JSON.stringify(d.geojson, null, 1), 'application/geo+json');
        } else if (kind === 'csv-resumen') {
          const d = buildResumen();
          download('resumen-carga-' + stamp + '.csv', toCSV(d.cols, d.rows), 'text/csv;charset=utf-8');
        } else if (kind === 'csv-colas') {
          const d = buildColas();
          download('colas-puertos-' + stamp + '.csv', toCSV(d.cols, d.rows), 'text/csv;charset=utf-8');
        } else if (kind === 'csv-muni') {
          const d = buildMuni();
          download('produccion-municipal.csv', toCSV(d.cols, d.rows), 'text/csv;charset=utf-8');
        }
      };
    });
  }

  /* ------------------------------------------------------------ controles */
  function bindControls() {
    $('#btn-play').onclick = () => {
      state.running = !state.running;
      $('#btn-play').textContent = state.running ? '❚❚' : '▶';
      $('#btn-play').title = state.running ? 'Pausar' : 'Continuar';
    };
    $('#sel-speed').onchange = (e) => { state.speed = +e.target.value; };
    $('#rng-volume').oninput = (e) => {
      state.volume = +e.target.value;
      $('#lbl-volume').textContent = state.volume;
    };
    $('#rng-volume').onchange = () => {
      sim.opts.trucksPerDay = state.volume;
      toast('Volumen diario actualizado a ' + fmt(state.volume) + ' camiones/día');
    };
    $('#btn-reset').onclick = () => {
      sim.reset({ trucksPerDay: state.volume });
      state.selectedPort = null;
      refreshAll();
      toast('Simulación reiniciada');
    };
    $('#btn-peak').onclick = () => {
      toast('Avanzando al pico de la jornada…');
      setTimeout(() => {
        sim.seekTo(13.5);
        refreshAll();
        toast('Pico de jornada: 13:30 · cola máxima del día');
      }, 30);
    };
    $('#btn-view').onclick = () => setView(state.view === 'region' ? 'puerto' : 'region');
    $('#btn-jam').onclick = () => {
      const worst = worstPort();
      if (worst) {
        state.view = 'puerto';
        selectPort(worst.id, true);
      }
    };
    $('#btn-zin').onclick = () => map.zoomIn();
    $('#btn-zout').onclick = () => map.zoomOut();
    $('#btn-style').onclick = cycleBase;
    bindDownloads();
  }

  function worstPort() {
    let best = null, bv = -1;
    for (const p of D.PORTS) {
      const w = p.line.length + (p.blocked || 0);
      if (w > bv) { bv = w; best = p; }
    }
    return best;
  }

  /* ------------------------------------------------------------- puertos */
  /* El cliente es el puerto: la navegación principal es ir a SU puerta. */
  function selectPort(id, focus) {
    state.selectedPort = id;
    state.filters.ports = new Set([id]);
    const p = D.PORT_BY_ID[id];
    $$('.prow').forEach(el => el.classList.toggle('sel', el.dataset.port === id));
    const waiting = p.line.length + (p.blocked || 0);
    showToast('<b>' + p.name + '</b><br>' +
      'Cola: ' + p.line.length + ' · retención: ' + (p.blocked || 0) + '<br>' +
      'Espera prom: ' + Math.round(p.stats.served ? p.stats.waitSum / p.stats.served * 60 : 0) + ' min<br>' +
      '<span style="color:#8497ab">' + p.reqs.join(' · ') + '</span>');
    if (focus) framePort(id);
    updateViewTag();
  }

  /* Encuadra la puerta del puerto y toda la fila que se formó */
  function framePort(id) {
    const p = D.PORT_BY_ID[id];
    const km = (p.line.length + (p.blocked || 0)) * 0.026;
    let tail = p.latlng;
    if (km > 0.05 && p._queuePath) {
      tail = window.GEO.pointAt(p._queuePath, p._queueCum, Math.min(km, p._queueLenKm)).ll;
    }
    const b = L.latLngBounds([p.latlng, tail]);
    b.extend([p.latlng[0] - 0.38, p.latlng[1] - 0.48]);
    b.extend([p.latlng[0] + 0.25, p.latlng[1] + 0.25]);
    map.flyToBounds(b, { padding: [30, 30], maxZoom: 10, duration: 0.65 });
  }

  function frameRegion() {
    map.flyToBounds([[-34.3, -62.4], [-31.3, -59.4]], { padding: [40, 40], duration: 0.65 });
  }

  function setView(mode) {
    state.view = mode;
    if (mode === 'region') frameRegion();
    else framePort(state.selectedPort);
    updateViewTag();
  }

  function updateViewTag() {
    const el = $('#view-tag');
    if (!el) return;
    const p = D.PORT_BY_ID[state.selectedPort];
    el.innerHTML = state.view === 'region'
      ? 'Vista <b>región</b> · Gran Rosario'
      : 'Vista <b>puerto</b> · ' + (p ? p.name : '—');
    $('#btn-view').title = state.view === 'region'
      ? 'Volver a la puerta del puerto'
      : 'Ver la región completa';
  }

  function showToast(html) {
    const t = $('#map-toast');
    t.innerHTML = html;
    t.classList.add('show');
  }
  function hideToast() { $('#map-toast').classList.remove('show'); }

  function toast(msg) {
    const wrap = $('#toast-wrap');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  /* --------------------------------------------------------------- loop */
  function loop(ts) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.25, (ts - state.lastFrame) / 1000 || 0.016);
    state.lastFrame = ts;
    if (state.running) {
      sim.step(dt * state.speed / 3600);
    }
    state.uiAcc += dt;
    if (state.uiAcc > 0.25) {
      state.uiAcc = 0;
      refreshAll();
    }
  }

  /* ------------------------------------------------------------ refresh */
  function refreshAll() {
    const lc = sim.liveCounts();
    $('#clock').textContent = sim.clockString();
    $('#sim-date').textContent = sim.dateLabel.split('-').reverse().join('/');
    $('#sim-day').textContent = 'Día ' + (sim.day + 1);
    $('#daybar-fill').style.width = (sim.time / 24 * 100) + '%';

    const stats = sim.portStats();
    const p = D.PORT_BY_ID[state.selectedPort];

    // KPIs del topbar: la puerta del puerto o la red, según la vista
    if (state.view === 'puerto' && p) {
      const queued = p.line.length, blocked = p.blocked || 0;
      const waiting = queued + blocked;
      const avgWait = p.stats.served ? p.stats.waitSum / p.stats.served * 60 : 0;
      $('#kpi-route').textContent = fmt(queued);
      $('#kpi-route-l').textContent = 'camiones en cola';
      $('#kpi-queue').textContent = fmt(blocked);
      $('#kpi-queue-l').textContent = 'retenidos en ruta';
      $('#kpi-unload').textContent = p.svc;
      $('#kpi-unload-l').textContent = 'servicio (cam/h)';
      $('#kpi-empty').textContent = Math.round(waiting / p.maxQ * 100) + '%';
      $('#kpi-empty-l').textContent = 'ocupación playa';
      $('#kpi-tons').textContent = fmt(p.stats.tonnes);
      $('#kpi-tons-l').textContent = 't descargadas hoy';
      $('#kpi-delivered').textContent = fmt(p.stats.served);
      $('#kpi-delivered-l').textContent = 'camiones despachados';
    } else {
      $('#kpi-route').textContent = fmt(lc.enRuta);
      $('#kpi-route-l').textContent = 'en ruta';
      $('#kpi-queue').textContent = fmt(lc.enCola);
      $('#kpi-queue-l').textContent = 'en cola';
      $('#kpi-unload').textContent = fmt(lc.descargando);
      $('#kpi-unload-l').textContent = 'descargando';
      $('#kpi-empty').textContent = fmt(lc.retorno);
      $('#kpi-empty-l').textContent = 'vacíos retorno';
      $('#kpi-tons').textContent = fmt(lc.tonnage);
      $('#kpi-tons-l').textContent = 't en sistema';
      $('#kpi-delivered').textContent = fmt(sim.totals.tonnes);
      $('#kpi-delivered-l').textContent = 't entregadas';
    }

    // conteos por cosecha y por estado
    const byCrop = {}, byStatus = { ruta: 0, cola: 0, descarga: 0, retorno: 0 };
    for (const t of sim.trucks) {
      if (t.portId !== state.selectedPort) continue;
      byCrop[t.crop] = (byCrop[t.crop] || 0) + 1;
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    }
    for (const c of D.CROPS) {
      const el = document.querySelector('[data-count="' + c.id + '"]');
      if (el) el.textContent = fmt(byCrop[c.id] || 0);
    }
    for (const k in byStatus) {
      const el = document.querySelector('[data-st="' + k + '"]');
      if (el) el.textContent = fmt(byStatus[k] || 0);
    }
    $('#crop-summary').textContent = state.filters.crops.size
      ? state.filters.crops.size + ' de ' + D.CROPS.length + ' activas'
      : 'todas (' + D.CROPS.length + ')';

    // puertos
    for (const s of stats) {
      const q = document.querySelector('[data-q="' + s.port.id + '"]');
      if (q) {
        q.textContent = s.waiting > 0 ? fmt(s.waiting) : '—';
        q.parentNode.classList.toggle('crit', s.ratio > 0.6);
      }
      const bar = document.querySelector('[data-bar="' + s.port.id + '"]');
      if (bar) {
        bar.style.width = Math.min(100, s.ratio * 100) + '%';
        bar.className = s.ratio > 0.6 ? 'crit' : s.ratio > 0.15 ? '' : 'ok';
      }
    }
    $('#port-summary').textContent = D.PORTS.length + ' nodos · red Gran Rosario';

    refreshGate(stats);
    refreshPortTab(stats);
    refreshJam(stats);
    drawTimeline();
    // los paneles pesados se refrescan sólo si están visibles y no tan seguido
    const tab = activeTab();
    if (tab === 'flow') { if (++flowAcc % 3 === 0) drawFlowCharts(); }
    if (tab === 'data') { if (++dataAcc % 6 === 0) updateOpenData(); }
  }

  let flowAcc = 0, dataAcc = 0;

  function activeTab() {
    const t = $('#tabs .tab.active');
    return t ? t.dataset.tab : null;
  }

  /* ------------------------------------------- panel: la puerta del puerto */
  function refreshGate(stats) {
    const p = D.PORT_BY_ID[state.selectedPort];
    if (!p) return;
    const s = stats.find(x => x.port.id === p.id);
    const queued = p.line.length;
    const blocked = p.blocked || 0;
    const waiting = queued + blocked;
    const filaKm = (waiting * 0.026);
    const avgWait = p.stats.served ? p.stats.waitSum / p.stats.served * 60 : 0;
    const occ = Math.round(waiting / p.maxQ * 100);

    $('#gate-name').textContent = p.short;
    $('#gate-kpis').innerHTML =
      '<div><b' + (waiting > p.maxQ * 0.6 ? ' class="crit"' : '') + '>' + fmt(queued) + '</b><span>camiones en cola</span></div>' +
      '<div><b' + (blocked > 0 ? ' class="crit"' : '') + '>' + fmt(blocked) + '</b><span>retenidos en ruta</span></div>' +
      '<div><b>' + (filaKm >= 1 ? fmt1(filaKm) : fmt(filaKm * 1000)) + (filaKm >= 1 ? ' km' : ' m') + '</b><span>largo de la fila</span></div>' +
      '<div><b>' + Math.round(avgWait) + '</b><span>min espera prom.</span></div>';
    $('#gate-occ').textContent = occ + '%';
    const bar = $('#gate-occ-bar');
    bar.style.width = Math.min(100, occ) + '%';
    bar.className = occ > 60 ? 'crit' : occ > 15 ? '' : 'ok';
    $('#gate-meta').innerHTML =
      '<span>capacidad playa: <em>' + p.maxQ + '</em></span>' +
      '<span>servicio: <em>' + p.svc + ' cam/h</em></span>' +
      '<span>despachados hoy: <em>' + fmt(p.stats.served) + '</em></span>' +
      '<span>tHoy: <em>' + fmt(p.stats.tonnes) + '</em></span>' +
      '<span>cuello: <em>' + p._bottleneck + '</em></span>';
  }

  /* ------------------------------------------ panel derecho: ficha del puerto */
  function refreshPortTab(stats) {
    const p = D.PORT_BY_ID[state.selectedPort];
    if (!p) return;
    const s = stats.find(x => x.port.id === p.id);
    const queued = p.line.length;
    const blocked = p.blocked || 0;
    const waiting = queued + blocked;
    const occ = Math.round(waiting / p.maxQ * 100);
    const avgWait = p.stats.served ? p.stats.waitSum / p.stats.served * 60 : 0;

    // estado operativo
    const st = occ > 60 ? { t: 'CRÍTICO', c: 'crit' } : occ > 15 ? { t: 'CARGADO', c: 'warn' } : { t: 'OPERATIVO', c: 'ok' };
    $('#hero-name').textContent = p.name;
    $('#hero-state').textContent = st.t;
    $('#hero-state').className = 'badge ' + st.c;
    $('#hero-sub').textContent = p.type + ' · ' + p.prov + ' · capacidad ' + p.maxQ + ' camiones en playa';

    $('#gate-kpis-right').innerHTML =
      '<div><b>' + fmt(waiting) + '</b><span>esperando</span></div>' +
      '<div><b>' + Math.round(avgWait) + '</b><span>min espera prom.</span></div>' +
      '<div><b>' + occ + '%</b><span>ocupación</span></div>';

    // requisitos publicados por el puerto
    $('#gate-reqs').innerHTML = p.reqs.map(r => '<div class="req">' + r + '</div>').join('');

    // carga declarada recibida hoy (por cosecha)
    const byCrop = {};
    for (const r of sim.records) {
      if (r.portId !== p.id) continue;
      const c = byCrop[r.crop] || (byCrop[r.crop] = { viajes: 0, tons: 0 });
      c.viajes++; c.tons += r.tons;
    }
    const rows = D.CROPS.filter(c => byCrop[c.id]).sort((a, b) => byCrop[b.id].tons - byCrop[a.id].tons);
    $('#gate-declared').innerHTML = rows.length
      ? rows.map(c => '<div class="decl-row"><i style="background:' + c.color + '"></i>' +
        '<span>' + c.label + '</span>' +
        '<span class="n">' + byCrop[c.id].viajes + ' cam</span>' +
        '<span class="t">' + fmt(byCrop[c.id].tons) + ' t</span></div>').join('')
      : '<div class="decl-empty">Todavía no descargó carga en este puerto hoy.</div>';

    window.SUPPLY.refresh(sim, p);
    drawGateCharts(p);
  }

  function drawGateCharts(p) {
    // llegar vs despachar (por hora del día)
    window.RENDER.groupedBars($('#chart-gate-hourly'), p.hourlyArr, p.hourlySrv, {
      labelA: 'llegan a la puerta', labelB: 'se despachan',
      colorA: '#ef5b5b', colorB: '#4fc98a', every: 4
    });
    // cola a lo largo del día
    const s = p.series;
    let vals = [], vals2 = [];
    if (s.length) {
      const bins = new Array(24).fill(0), cnt = new Array(24).fill(0);
      const bins2 = new Array(24).fill(0);
      for (const q of s) {
        const i = Math.min(23, Math.floor(q.t % 24));
        bins[i] += q.queued; bins2[i] += q.blocked; cnt[i]++;
      }
      vals = bins.map((v, i) => cnt[i] ? Math.round(v / cnt[i]) : 0);
      vals2 = bins2.map((v, i) => cnt[i] ? Math.round(v / cnt[i]) : 0);
      vals = vals.slice(0, Math.floor(sim.hour) + 1);
      vals2 = vals2.slice(0, Math.floor(sim.hour) + 1);
    }
    window.RENDER.lines($('#chart-gate-queue'), [
      { values: vals, color: '#ef5b5b', fill: 'rgba(239,91,91,.13)' },
      { values: vals2, color: '#e8a33d' }
    ]);
  }

  /* ---------------------------------------------------- panel embotellamiento */
  function refreshJam(stats) {
    const sorted = stats.slice().sort((a, b) => b.waiting - a.waiting);
    const totalWaiting = sorted.reduce((a, s) => a + s.waiting, 0);
    const worst = sorted[0];
    const avgWait = stats.filter(s => s.served > 0)
      .reduce((a, s) => a + s.avgWait * s.served, 0) /
      Math.max(1, stats.reduce((a, s) => a + s.served, 0));

    $('#jam-kpis').innerHTML =
      '<div><b>' + fmt(totalWaiting) + '</b><span>camiones esperando</span></div>' +
      '<div><b>' + Math.round(avgWait * 60) + '</b><span>min espera prom.</span></div>' +
      '<div><b>' + (worst ? worst.port.short : '—') + '</b><span>peor cuello</span></div>';

    $('#jam-list').innerHTML = sorted.map(s => {
      const cls = s.ratio > 0.6 ? 'crit' : s.ratio > 0.15 ? '' : 'ok';
      return '<div class="jam ' + cls + '" data-port="' + s.port.id + '">' +
        '<div class="jam-top"><b>' + s.port.name + '</b><span class="w">+' + fmt(s.waiting) + '</span></div>' +
        '<div class="jam-meta">' +
        '<span>cola <em>' + s.queued + '</em></span>' +
        '<span>retención <em>' + s.blocked + '</em></span>' +
        '<span>espera <em>' + Math.round(s.avgWait * 60) + ' min</em></span>' +
        '<span>cuello: <em>' + s.port._bottleneck + '</em></span>' +
        '<span>despachados <em>' + fmt(s.served) + '</em></span>' +
        '</div>' +
        '<div class="jam-bar"><i style="width:' + Math.min(100, s.ratio * 100) + '%"></i></div>' +
        '</div>';
    }).join('');
    $$('#jam-list .jam').forEach(el => el.onclick = () => {
      state.view = 'puerto';
      selectPort(el.dataset.port, true);
      // lleva a la ficha del puerto
      $$('#tabs .tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'gate'));
      $$('.tabpane').forEach(x => x.classList.toggle('active', x.id === 'tab-gate'));
      refreshPortTab(sim.portStats());
    });

    const edges = sim.edgeStats().filter(e => e.edge.kind !== 'acceso' && e.edge.kind !== 'rural').slice(0, 6);
    $('#edge-list').innerHTML = edges.map(e =>
      '<div class="edge"><span class="nm">' + e.name + '</span>' +
      '<span class="n">' + e.count + '</span>' +
      '<span class="v">' + e.speed.toFixed(0) + ' km/h</span></div>').join('');
  }

  /* -------------------------------------------------------- panel tráfico */
  function drawFlowCharts() {
    const h = sim.hourly;
    const arrivals = h.map((b, i) => b.arrivals);
    const served = h.map(b => b.served);
    window.RENDER.groupedBars($('#chart-hourly'), arrivals, served, {
      labelA: 'llegadas', labelB: 'despachados',
      colorA: '#48b8d0', colorB: '#4fc98a', every: 3
    });

    const series = sim.series;
    let vals = [];
    if (series.length) {
      // promedio de espera por hora del día en curso
      const bins = new Array(24).fill(0), cnt = new Array(24).fill(0);
      for (const s of series) {
        const idx = Math.min(23, Math.floor(s.t % 24));
        bins[idx] += s.waiting; cnt[idx]++;
      }
      vals = bins.map((v, i) => cnt[i] ? Math.round(v / cnt[i]) : 0);
      // sólo hasta la hora actual: el resto del día todavía no ocurrió
      vals = vals.slice(0, Math.floor(sim.hour) + 1);
    }
    window.RENDER.lines($('#chart-waiting'), [{ values: vals, color: '#ef5b5b', fill: 'rgba(239,91,91,.13)' }]);
    const byCrop = {};
    for (const t of sim.trucks) byCrop[t.crop] = (byCrop[t.crop] || 0) + 1;
    window.RENDER.donut($('#chart-mix'), D.CROPS.map(c => ({
      label: c.label, value: byCrop[c.id] || 0, color: c.color
    })));

    const byMuni = {};
    for (const t of sim.trucks) byMuni[t.muniId] = (byMuni[t.muniId] || 0) + 1;
    const items = Object.entries(byMuni)
      .sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([id, v]) => ({ label: D.MUNI_BY_ID[id].name, value: v, color: '#48b8d0' }));
    window.RENDER.hbars($('#chart-origins'), items);
  }

  /* ----------------------------------------------------------- timeline */
  function drawTimeline() {
    const canvas = $('#chart-timeline');
    const { ctx, w, h } = window.RENDER.setup(canvas);
    const pad = { l: 32, r: 8, t: 10, b: 14 };
    const hh = h - pad.t - pad.b;

    // barras: llegadas por hora (perfil)
    const prof = D.ARRIVAL_PROFILE;
    const maxp = Math.max.apply(null, prof);
    for (let i = 0; i < 24; i++) {
      const bw = (w - pad.l - pad.r) / 24;
      const bh = (prof[i] / maxp) * hh * 0.62;
      const x = pad.l + i * bw;
      const passed = i <= sim.hour;
      ctx.fillStyle = passed ? 'rgba(72,184,208,.30)' : 'rgba(72,184,208,.10)';
      ctx.fillRect(x + 1, pad.t + hh - bh, bw - 2, bh);
    }

    // línea: cola del puerto seleccionado (en vista puerto) o de toda la red
    const p = D.PORT_BY_ID[state.selectedPort];
    const src = (state.view === 'puerto' && p && p.series.length)
      ? p.series.map(q => ({ t: q.t, waiting: q.queued }))
      : sim.series;
    if (src.length > 1) {
      const bins = new Array(24).fill(0), cnt = new Array(24).fill(0);
      for (const q of src) {
        const idx = Math.min(23, Math.floor(q.t % 24));
        bins[idx] += q.waiting; cnt[idx]++;
      }
      const pts = [];
      let max = 1;
      for (let i = 0; i <= Math.floor(sim.hour); i++) {
        if (!cnt[i]) continue;
        const v = bins[i] / cnt[i];
        max = Math.max(max, v);
        pts.push({ i, v });
      }
      if (pts.length > 1) {
        ctx.beginPath();
        pts.forEach((q, k) => {
          const x = pad.l + (w - pad.l - pad.r) * (q.i / 23);
          const y = pad.t + hh - (q.v / max) * hh * 0.9;
          k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.strokeStyle = '#ef5b5b'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.lineTo(pad.l + (w - pad.l - pad.r) * (pts[pts.length - 1].i / 23), pad.t + hh);
        ctx.lineTo(pad.l, pad.t + hh); ctx.closePath();
        ctx.fillStyle = 'rgba(239,91,91,.12)'; ctx.fill();
      }
    }

    // eje
    ctx.fillStyle = '#5d6f83'; ctx.font = '9px Inter, sans-serif'; ctx.textAlign = 'center';
    for (let i = 0; i < 24; i += 3) {
      ctx.fillText(String(i).padStart(2, '0'), pad.l + (w - pad.l - pad.r) * (i / 23), h - 3);
    }
    ctx.textAlign = 'left';

    // marcador "ahora"
    const x = pad.l + (w - pad.l - pad.r) * (sim.time / 24);
    ctx.strokeStyle = '#e8a33d'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, pad.t - 6); ctx.lineTo(x, h - pad.b); ctx.stroke();
    ctx.fillStyle = '#e8a33d';
    ctx.beginPath(); ctx.moveTo(x, pad.t - 8); ctx.lineTo(x - 4, pad.t - 14); ctx.lineTo(x + 4, pad.t - 14); ctx.closePath(); ctx.fill();
  }

  $('#chart-timeline').addEventListener('click', (e) => {
    const r = e.target.getBoundingClientRect();
    const pad = { l: 32, r: 8 };
    const frac = (e.clientX - r.left - pad.l) / (r.width - pad.l - pad.r);
    const hour = Math.max(0, Math.min(23.99, frac * 24));
    sim.seekTo(hour);
    refreshAll();
    toast('Salto a las ' + String(Math.floor(hour)).padStart(2, '0') + ':' + String(Math.floor(hour % 1 * 60)).padStart(2, '0'));
  });
  /* --------------------------------------------------------------- init */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
