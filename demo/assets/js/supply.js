/* Balance operativo de demostración. ETA aproximada sobre la ruta simulada. */
(function () {
  const D = window.APP_DATA;
  const fmt = n => Math.round(n).toLocaleString('es-AR');
  function eta(sim, t) {
    if (t.status === 'cola') return 0;
    let hours = 0;
    for (let i = t.ri; i < t.route.length; i++) {
      const edge = sim.geo.edges[t.route[i].e];
      hours += Math.max(0, edge.lengthKm - (i === t.ri ? t.s : 0)) / sim.speedOn(edge);
    }
    return hours;
  }
  window.SUPPLY = { refresh(sim, p) {
    const root = document.querySelector('#supply-panel');
    if (root.dataset.port !== p.id) {
      root.dataset.port = p.id;
      root.innerHTML = `<div class="supply-intro"><h2>Abastecimiento de buques</h2><p>Stock dentro + carga afuera = previsibilidad para cada muelle.</p><small>Escenario simulado · ubicación y ETA estimadas</small></div>
        <form id="supply-form"><label>Grano solicitado<select id="request-crop">${D.CROPS.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}</select></label><label>Recepción ahora<select id="request-mode"><option value="priority">Priorizar este grano</option><option value="pause">Pausar este grano</option><option value="any">Recibir cualquier grano</option></select></label><button class="btn primary">Publicar solicitud</button></form><p id="request-feedback" role="status" class="supply-feedback"></p><div id="supply-balance"></div><h3 class="ph">Barcos amarrados</h3><div id="vessels"></div><h3 class="ph">Próximas cargas geolocalizadas</h3><div id="supply-arrivals"></div>`;
      root.querySelector('#request-crop').value = p.receiving.crop;
      root.querySelector('#request-mode').value = p.receiving.mode;
      root.querySelector('form').onsubmit = e => {
        e.preventDefault();
        p.receiving = { crop: root.querySelector('#request-crop').value, mode: root.querySelector('#request-mode').value };
        window.SUPPLY.refresh(sim, p);
      };
    }
    const policy = p.receiving;
    const label = D.CROPS.find(c => c.id === policy.crop).label;
    root.querySelector('#request-feedback').textContent = policy.mode === 'any' ? 'Solicitud activa: recibir cualquier grano.' : policy.mode === 'priority' ? `Solicitud activa: priorizar ${label}. Nuevos viajes orientados a esta necesidad.` : `Recepción de ${label} pausada. Las cargas ya en viaje siguen visibles y esperan afuera.`;
    const trucks = sim.trucks.filter(t => t.portId === p.id && ['ruta','cola'].includes(t.status)).map(t => ({ t, h: eta(sim, t) })).sort((a,b) => a.h-b.h);
    let outside = 0, soon = 0, gapTotal = 0;
    const rows = D.CROPS.map(c => {
      const incoming = trucks.filter(x => x.t.crop === c.id);
      const road = incoming.filter(x => x.t.status === 'ruta').reduce((n,x) => n+x.t.tons,0);
      const gate = incoming.filter(x => x.t.status === 'cola').reduce((n,x) => n+x.t.tons,0);
      const next = incoming.filter(x => x.h <= 2 && !(policy.mode === "pause" && policy.crop === c.id)).reduce((n,x) => n+x.t.tons,0);
      const unloading = sim.trucks.filter(t => t.portId === p.id && t.crop === c.id && t.status === 'descarga').reduce((n,t) => n+t.tons,0);
      const need = p.vessels.filter(v => v.crop === c.id).reduce((n,v) => n+v.remaining,0);
      const gap = Math.max(0, need-p.stock[c.id]-next-unloading);
      outside += road+gate; soon += next; gapTotal += gap;
      return `<tr><th><i style="background:${c.color}"></i>${c.label}</th><td>${fmt(p.stock[c.id])}</td><td>${fmt(road)}</td><td>${fmt(gate)}</td><td>${fmt(next)}</td><td class="${gap ? 'shortfall' : ''}">${fmt(gap)}</td></tr>`;
    });
    root.querySelector('#supply-balance').innerHTML = `<h3 class="ph">Balance por grano <small>toneladas</small></h3><div class="supply-table"><table><thead><tr><th>Grano</th><th>Stock<br>dentro</th><th>En<br>ruta</th><th>En<br>puerta</th><th>ETA<br>≤ 2 h</th><th>Falta<br>cubrir</th></tr></thead><tbody>${rows.join('')}</tbody></table></div><p class="hint">Falta cubrir = pedido pendiente de barcos − stock − carga descargando − llegadas ≤ 2 h. Las cargas pausadas no cubren el faltante. ETA hasta la puerta; no incluye espera ni descarga.</p>`;
    root.querySelector('#vessels').innerHTML = p.vessels.map(v => {
      const crop = D.CROPS.find(c => c.id === v.crop);
      const inbound = trucks.filter(x => x.t.crop === v.crop && x.h <= 2 && !(policy.mode === "pause" && policy.crop === v.crop)).reduce((n,x) => n+x.t.tons,0);
      const cover = Math.min(v.remaining, p.stock[v.crop]+inbound);
      return `<article class="vessel"><div><b>⚓ ${v.name}</b><span>${v.berth} · ${crop.label}</span></div><progress max="${v.target}" value="${v.loaded}" aria-label="Carga embarcada en ${v.name}"></progress><p>${fmt(v.loaded)} / ${fmt(v.target)} t embarcadas</p><strong class="${cover < v.remaining ? 'shortfall' : ''}">${v.remaining === 0 ? 'Carga completa' : `${fmt(cover)} de ${fmt(v.remaining)} t pendientes con respaldo`}</strong><small>Respaldo: stock + llegadas ≤ 2 h · embarque ${v.rate} t/h</small></article>`;
    }).join('');
    root.querySelector('#supply-arrivals').innerHTML = trucks.slice(0,5).map(({t,h}) => `<div class="arrival"><b>${t.plate}</b><span>${D.CROPS.find(c => c.id === t.crop).label} · ${fmt(t.tons)} t</span><span>${t.status === 'cola' ? 'En puerta' : `≈ ${Math.ceil(h*60)} min`}</span></div>`).join('') || '<p class="hint">Sin cargas detectadas hacia esta terminal.</p>';
    const values = [outside, soon, sim.trucks.filter(t => t.portId === p.id && t.status === 'descarga').reduce((n,t) => n+t.tons,0), Object.values(p.stock).reduce((a,b)=>a+b,0), gapTotal, p.vessels.reduce((n,v)=>n+v.loaded,0)];
    const ids = ['route','queue','unload','empty','tons','delivered'];
    const labels = ['t afuera del puerto','t llegan ≤ 2 h','t descargando','t de stock dentro','t faltan cubrir','t embarcadas'];
    ids.forEach((id,i) => { document.querySelector('#kpi-'+id).textContent=fmt(values[i]); document.querySelector('#kpi-'+id+'-l').textContent=labels[i]; });
  }};
})();
