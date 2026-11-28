/* =============================================================================
   sim.js — motor de simulación de tráfico de camiones hacia los puertos.
   Genera ~5.000 camiones/día en pico de campaña, los rutea por la red de rutas,
   los encola en los puertos y modela el embotellamiento con spillback.
   ============================================================================= */
(function (global) {
  'use strict';

  const D = global.APP_DATA;
  const SPACING = D.SIM_DEFAULTS.spacingKm;   // km entre camiones (26 m)
  const TRUCK_LEN = 0.016;                    // largo del camion ~16 m

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------ pesos */
  function buildWeights() {
    const cropMix = D.CAMPAIGN.mix;
    let cSum = 0; for (const c in cropMix) cSum += cropMix[c];
    for (const c in cropMix) cropMix[c] /= cSum;

    // destinos: P(puerto | crop) ∝ weight_puerto * mix_puerto[crop]
    const portCrop = {};
    let total = 0;
    for (const p of D.PORTS) {
      portCrop[p.id] = {};
      for (const c in cropMix) {
        const w = p.weight * (p.mix[c] || 0.001);
        portCrop[p.id][c] = w;
        total += w * cropMix[c];
      }
    }
    const portProb = {};
    for (const p of D.PORTS) {
      portProb[p.id] = {};
      for (const c in cropMix) portProb[p.id][c] = portCrop[p.id][c] * cropMix[c] / total;
    }
    // orígenes: P(municipio | crop) ∝ producción de ese crop
    const muniProb = {};
    for (const c in cropMix) {
      let s = 0;
      for (const m of D.MUNICIPALITIES) s += m.prod[c] || 0;
      for (const m of D.MUNICIPALITIES) {
        muniProb[m.id] = muniProb[m.id] || {};
        muniProb[m.id][c] = (m.prod[c] || 0) / s;
      }
    }
    return { cropMix, portProb, muniProb };
  }

  class Simulation {
    constructor(geo, opts) {
      this.geo = geo;
      this.opts = Object.assign({}, D.SIM_DEFAULTS, opts || {});
      this.W = buildWeights();
      this.reset();
    }

    reset(opts) {
      if (opts) this.opts = Object.assign({}, this.opts, opts);
      const rnd = this.rnd = mulberry32(777);
      this.time = this.opts.startHour;          // horas simuladas desde 00:00
      this.day = 0;
      this.trucks = [];
      this.nextId = 1;
      this._seq = 0;
      this.spawnAccum = 0;
      this.records = [];                        // descargas completadas
      this.hourly = [];                         // buckets 0..23
      for (let i = 0; i < 24; i++) this.hourly.push({ arrivals: 0, served: 0, waiting: 0, inRoute: 0, tonnage: 0 });
      this.series = [];                         // serie temporal cada 0.25 h
      this.nextSeries = 0;
      this.events = [];                         // avisos operativos
      this.totals = { arrived: 0, served: 0, dispatched: 0, tonnes: 0, diverted: 0, waited: 0 };

      // estado de puertos
      for (const p of D.PORTS) {
        p.stock = Object.fromEntries(D.CROPS.map((c, i) => [c.id, [2400, 900, 1800, 250, 300, 500][i]]));
        p.receiving = { mode: "priority", crop: "maiz" };
        p.vessels = [{ name: "MV Paraná Star", berth: "Muelle 1", crop: "maiz", remaining: 6500, target: 6500, loaded: 0, rate: 420 }, { name: "MV Atlantic Sur", berth: "Muelle 2", crop: "soja", remaining: 9000, target: 9000, loaded: 0, rate: 360 }];
        p.line = [];                            // camiones esperando (cabeza primero)
        p.blocked = 0;                          // camiones frenados en la ruta de acceso
        p.svcAccum = 0;
        p.stats = { arrived: 0, served: 0, waitSum: 0, waitMax: 0, tonnes: 0, peakQueue: 0, diverted: 0 };
        p.hourlyArr = new Array(24).fill(0);    // llegada a la puerta por hora
        p.hourlySrv = new Array(24).fill(0);    // despachos por hora
        p.series = [];                          // serie de cola (t, queued, blocked)
        p._storage = Math.max(6, Math.floor(p._access.lengthKm / SPACING));
      }
      // limpiar conteos de aristas
      for (const e of this.geo.edges) { e.count = 0; e.blockedList = []; e.entryHour = 0; e.hourBuckets = new Array(24).fill(0); }
      this.profile = D.ARRIVAL_PROFILE.slice();
      let ps = 0; for (const v of this.profile) ps += v;
      this.profile = this.profile.map(v => v / ps);
    }

    /* -------------------------------------------------------------- tiempo */
    get hour() { return this.time % 24; }
    get absTime() { return this.time + this.day * 24; }
    get dayFrac() { return (this.time % 24) / 24; }
    get dateLabel() {
      const base = new Date(D.CAMPAIGN.date + 'T00:00:00');
      base.setDate(base.getDate() + this.day);
      return base.toISOString().slice(0, 10);
    }
    clockString() {
      const h = Math.floor(this.time % 24);
      const m = Math.floor((this.time % 1) * 60);
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    }

    arrivalsPerHour(hourOfDay) {
      return this.opts.trucksPerDay * this.profile[Math.floor(hourOfDay) % 24];
    }

    /* ------------------------------------------------------------- utilidades */
    // selección ponderada sobre una lista [clave, peso]
    pickWeighted(pairs) {
      let total = 0;
      for (const p of pairs) total += p[1];
      if (total <= 0) return pairs.length ? pairs[0][0] : null;
      let r = this.rnd() * total;
      for (const [k, w] of pairs) { r -= w; if (r <= 0) return k; }
      return pairs[pairs.length - 1][0];
    }

    pickCrop() {
      const pairs = [];
      for (const c in this.W.cropMix) pairs.push([c, this.W.cropMix[c]]);
      return this.pickWeighted(pairs);
    }

    pickPort(crop) {
      // se descartan puertos con cola llena (redirección operativa)
      const cands = [];
      let total = 0;
      for (const p of D.PORTS) {
        const policy = p.receiving;
        if (policy && policy.mode === "pause" && policy.crop === crop) continue;
        const w = this.W.portProb[p.id][crop] * (policy && policy.mode === "priority" && policy.crop === crop ? 5 : 1);
        const load = (p.line.length + (p.blocked || 0)) / p.maxQ;
        const pen = load >= 1 ? 0 : (load > 0.75 ? w * (1 - (load - 0.75) * 4) : w);
        if (pen > 0) { cands.push([p.id, pen]); total += pen; }
      }
      if (!cands.length) { // todos saturados → el menos cargado
        let best = D.PORTS[0], bl = 1e9;
        for (const p of D.PORTS) {
          const load = p.line.length + (p.blocked || 0);
          if (load < bl) { bl = load; best = p; }
        }
        this.totals.diverted++;
        return best.id;
      }
      return this.pickWeighted(cands);
    }

    pickMuni(crop) {
      const pairs = [];
      for (const m of D.MUNICIPALITIES) pairs.push([m.id, this.W.muniProb[m.id][crop]]);
      return this.pickWeighted(pairs);
    }

    /* --------------------------------------------------------- crear camión */
    spawnTruck() {
      const crop = this.pickCrop();
      const muniId = this.pickMuni(crop);
      const portId = this.pickPort(crop);
      const legs = this.geo.routes[muniId + '>' + portId];
      if (!legs || !legs.length) return null;
      const route = legs.map(l => ({ e: l.e, f: l.f }));
      // el último tramo es el acceso al puerto (se agrega al final)
      const acc = this.geo.accessEdges[portId];
      route.push({ e: acc.id, f: true });

      const [t0, t1] = D.SIM_DEFAULTS.truckCapacityT;
      const tons = Math.round((t0 + this.rnd() * (t1 - t0)) * 10) / 10;
      const truck = {
        id: this.nextId++,
        crop, tons,
        muniId, portId,
        route, ri: 0, s: 0,
        status: 'ruta',
        depart: this.absTime,
        arriveTime: null,
        wait: 0,
        unloadLeft: 0,
        dist: 0,
        x: 0, y: 0, dir: 0,
        plate: this.plate(),
        edgeId: route[0].e
      };
      // posición inicial: en el primer tramo
      const e0 = this.geo.edges[route[0].e];
      const p0 = this.geo.pointOnEdge(e0, 0, route[0].f);
      truck.x = p0.ll[0]; truck.y = p0.ll[1]; truck.dir = p0.dir;
      this.trucks.push(truck);
      this.totals.arrived++;
      this.hourly[Math.floor(this.hour)].arrivals++;
      this.hourly[Math.floor(this.hour)].tonnage += tons;
      D.PORT_BY_ID[portId].stats.arrived++;
      return truck;
    }

    plate() {
      const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
      const r = this.rnd;
      return 'AB ' + L[Math.floor(r() * 23)] + L[Math.floor(r() * 23)] + ' ' +
        Math.floor(r() * 900 + 100) + String.fromCharCode(65 + Math.floor(r() * 26)) +
        String.fromCharCode(65 + Math.floor(r() * 26));
    }

    /* --------------------------------------------------------------- pasos */
    step(dt) {
      if (dt <= 0) return;
      dt = Math.min(dt, 2);                     // salva saltos gigantes
      const edges = this.geo.edges;

      // 1) ocupación real de cada arista (base del modelo de congestión)
      for (const e of edges) e.count = 0;
      for (const t of this.trucks) {
        if (t.status === 'ruta' || t.status === 'retorno') {
          const leg = t.route[t.ri];
          if (leg) edges[leg.e].count++;
        }
      }

      // 2) mover camiones
      for (let i = 0; i < this.trucks.length; i++) this.move(this.trucks[i], dt);

      // 3) posiciones
      for (let i = 0; i < this.trucks.length; i++) this.place(this.trucks[i]);

      // 3b) retirar los camiones que ya salieron del sistema
      if (this._dead) {
        this.trucks = this.trucks.filter(t => !t.dead);
        this._dead = 0;
      }

      // 4) descarga en puerto
      for (const p of D.PORTS) this.servicePort(p, dt);

      // 5) altas
      this.spawnAccum += this.arrivalsPerHour(this.hour) * dt;
      let guard = 0;
      while (this.spawnAccum >= 1 && this.trucks.length < this.opts.maxTrucks && guard++ < 400) {
        this.spawnAccum -= 1;
        this.spawnTruck();
      }

      // 6) tiempo
      this.time += dt;
      while (this.time >= 24) { this.time -= 24; this.day++; this.rollDay(); }
      if (this.time >= this.nextSeries) {
        this.nextSeries += 0.25;
        this.sample();
      }
    }

    /* ------------------------------------------------------------ movimiento */
    edgeOf(truck) {
      const leg = truck.route[truck.ri];
      return this.geo.edges[leg.e];
    }

    legOf(truck) { return truck.route[truck.ri]; }

    speedOn(e) {
      // modelo tipo BPR suave: la velocidad cae con la densidad y nunca se frena
      const ratio = e.count / e.cap;
      const f = 1 - 0.9 * Math.min(1, Math.pow(ratio, 1.5));
      return Math.max(e.vmin, e.speed * f);
    }

    move(t, dt) {
      if (t.status === 'descarga') {
        t.unloadLeft -= dt;
        if (t.unloadLeft <= 0) this.startReturn(t);
        return;
      }
      if (t.status === 'cola') return;

      const edges = this.geo.edges;
      let budget = this.speedOn(this.edgeOf(t)) * dt;
      let guard = 0;

      while (budget > 1e-9 && guard++ < 60) {
        const leg = this.legOf(t);
        const e = edges[leg.e];

        // límite físico: en el acceso a puerto no se puede invadir la cola
        let limit = e.lengthKm;
        let blocked = false;
        const port = this.portOfEdge(e);
        if (port) {
          const free = Math.max(0, e.lengthKm - port.line.length * SPACING);
          if (free < limit - 1e-9) { limit = free; blocked = true; }
        }

        const segLeft = limit - t.s;

        if (segLeft <= 1e-9) {
          // llegó al final del tramo o está frenado
          if (port && t.ri === t.route.length - 1 && !t.returning) {
            this.joinLine(t, port, e);         // llega a la puerta → cola
            budget = 0; break;
          }
          if (blocked && !t.returning) { budget = 0; break; }  // embotellado: espera
          const nextIdx = t.ri + 1;
          if (nextIdx >= t.route.length) { this.finishTrip(t); return; }
          const nextLeg = t.route[nextIdx];
          const ne = edges[nextLeg.e];
          const nport = this.portOfEdge(ne);
          if (nport && (ne.count + nport.line.length) >= nport._storage) {
            t.s = e.lengthKm;                  // derrame: la fila sube a la ruta
            this.markBlocked(t, nport, e);
            budget = 0; break;
          }
          this.markBlocked(t, null, e);
          t.ri = nextIdx; t.s = 0; t.edgeId = ne.id;
          continue;
        }

        const maxMove = Math.min(budget, this.speedOn(e) * dt);
        if (maxMove < segLeft) { t.s += maxMove; budget -= maxMove; t._moved = true; break; }
        t.s += segLeft; budget -= segLeft; t.dist += segLeft; t._moved = true;
        // puede seguir por el tramo siguiente dentro del mismo paso
        const nextIdx = t.ri + 1;
        if (nextIdx >= t.route.length) {
          if (port && !t.returning) this.joinLine(t, port, e);   // llegó a la puerta
          else this.finishTrip(t);
          return;
        }
        const nextLeg = t.route[nextIdx];
        const ne = edges[nextLeg.e];
        const nport = this.portOfEdge(ne);
        if (nport && (ne.count + nport.line.length) >= nport._storage) {
          t.s = e.lengthKm;
          this.markBlocked(t, nport, e);
          budget = 0; break;
        }
        this.markBlocked(t, null, e);
        t.ri = nextIdx; t.s = 0; t.edgeId = ne.id;
      }
    }

    /* seguimiento del derrame: camiones frenados al final de una ruta */
    markBlocked(t, port, edge) {
      if (t._blockedPort === (port ? port.id : null)) {
        if (port && t._endSeq === undefined) t._endSeq = ++this._seq;
        return;
      }
      if (t._blockedPort) {
        const old = D.PORT_BY_ID[t._blockedPort];
        if (old) old.blocked = Math.max(0, old.blocked - 1);
      }
      t._blockedPort = port ? port.id : null;
      if (port) {
        port.blocked = (port.blocked || 0) + 1;
        if (t._endSeq === undefined) t._endSeq = ++this._seq;
        t._endEdge = edge.id;
      } else {
        t._endSeq = undefined;
      }
    }

    /* el camión entra en la cola del puerto (posición física = cola) */
    joinLine(t, port, e) {
      port.line.push(t);
      t.status = 'cola';
      t.lineIdx = port.line.length - 1;
      t.arriveTime = this.absTime;
      t.s = e.lengthKm - t.lineIdx * SPACING;
      port.stats.peakQueue = Math.max(port.stats.peakQueue, port.line.length);
      port.hourlyArr[Math.floor(this.hour)]++;
    }

    portOfEdge(e) {
      if (e.kind !== 'acceso') return null;
      const id = e.tag.replace('acc_', '');
      return D.PORT_BY_ID[id] || null;
    }

    /* ------------------------------------------------------- servicio puerto */
    servicePort(port, dt) {
      for (const v of port.vessels) {
        const amount = Math.min(port.stock[v.crop], v.remaining, v.rate * dt);
        port.stock[v.crop] -= amount; v.remaining -= amount; v.loaded += amount;
      }
      const overloaded = port.line.length / port.maxQ;
      const rate = port.svc * (1 + 0.55 * Math.min(1, overloaded));  // turno extra
      port.svcAccum += rate * dt;
      while (port.svcAccum >= 1 && port.line.length) {
        port.svcAccum -= 1;
        const eligible = port.line.findIndex(t => !(port.receiving.mode === "pause" && port.receiving.crop === t.crop));
        if (eligible < 0) break;
        const t = port.line.splice(eligible, 1)[0];
        t.status = 'descarga';
        t.wait = this.absTime - t.arriveTime;
        t.unloadLeft = 0.6 + this.rnd() * 1.6;   // 36–132 min
        port.stats.served++;
        port.hourlySrv[Math.floor(this.hour)]++;
        port.stats.waitSum += t.wait;
        port.stats.waitMax = Math.max(port.stats.waitMax, t.wait);
        port.stats.tonnes += t.tons;
        this.totals.served++;
        this.totals.tonnes += t.tons;
        this.totals.waited += t.wait;
        this.hourly[Math.floor(this.hour)].served++;
        this.records.push({
          crop: t.crop, tons: t.tons, muniId: t.muniId, portId: t.portId,
          wait: t.wait, depart: t.depart, arrive: t.arriveTime, plate: t.plate
        });
        // reindexar línea (orden FIFO físico)
        for (let i = 0; i < port.line.length; i++) port.line[i].lineIdx = i;
      }
      // el crédito no se acumula indefinidamente: si la cola está vacía, se pierde
      if (port.svcAccum > 1) port.svcAccum = 1;
    }

    startReturn(t) {
      D.PORT_BY_ID[t.portId].stock[t.crop] += t.tons;
      // vuelve vacío por el mismo camino (ruta invertida)
      const legs = t.route.slice(0, -1).reverse().map(l => ({ e: l.e, f: !l.f }));
      legs.push({ e: t.route[t.route.length - 1].e, f: false });
      t.route = legs;
      t.ri = 0;
      t.s = 0;
      t.status = 'retorno';
      t.edgeId = legs[0].e;
      t.returning = true;
    }

    finishTrip(t) {
      t.status = 'fuera';
      t.dead = true;
      this._dead = (this._dead || 0) + 1;
      this.totals.dispatched++;
    }

    /* ----------------------------------------------------------- posiciones */
    place(t) {
      if (t.status === 'descarga') {
        if (t._placed) return;
        const p = D.PORT_BY_ID[t.portId];
        const r = 0.004 + this.rnd() * 0.002;
        t.x = p.latlng[0] + (this.rnd() - 0.5) * r;
        t.y = p.latlng[1] + (this.rnd() - 0.5) * r;
        t.dir = 0;
        t._placed = true;
        return;
      }
      if (t.status === 'cola') {
        if (t._lastIdx === t.lineIdx) return;
        const p = D.PORT_BY_ID[t.portId];
        const e = p._access;
        const q = this.geo.pointOnEdge(e, (t.lineIdx || 0) * SPACING, false);
        t.x = q.ll[0]; t.y = q.ll[1]; t.dir = q.dir + Math.PI;
        t._lastIdx = t.lineIdx;
        return;
      }
      if (!t._moved) return;
      const leg = this.legOf(t);
      const e = this.geo.edges[leg.e];
      const q = this.geo.pointOnEdge(e, t.s, leg.f);
      if (t.returning) {
        // el retorno va por el carril contrario: desplazamiento lateral
        const off = 0.00008;
        t.x = q.ll[0] + Math.cos(q.dir + Math.PI / 2) * off;
        t.y = q.ll[1] + Math.sin(q.dir + Math.PI / 2) * off;
      } else {
        t.x = q.ll[0]; t.y = q.ll[1];
      }
      t.dir = q.dir;
      t._moved = false;
    }

    /* ------------------------------------------------------------ muestreo */
    sample() {
      let waiting = 0, inRoute = 0, unloading = 0;
      for (const t of this.trucks) {
        if (t.status === 'cola') waiting++;
        else if (t.status === 'descarga') unloading++;
        else inRoute++;
      }
      this.series.push({
        t: this.time + this.day * 24,
        waiting, inRoute, unloading,
        total: this.trucks.length,
        arrived: this.totals.arrived,
        served: this.totals.served
      });
      if (this.series.length > 2000) this.series.shift();
      const h = Math.floor(this.hour);
      this.hourly[h].waiting = waiting;
      this.hourly[h].inRoute = inRoute;
      // serie por puerto (cola en la puerta + retención)
      for (const p of D.PORTS) {
        p.series.push({ t: this.absTime, queued: p.line.length, blocked: p.blocked || 0 });
        if (p.series.length > 400) p.series.shift();
      }
    }

    rollDay() {
      this.hourly = this.hourly.map(() => ({ arrivals: 0, served: 0, waiting: 0, inRoute: 0, tonnage: 0 }));
    }

    /* --------------------------------------------------------------- avance */
    seekTo(targetHour) {
      let guard = 0;
      while (this.time < targetHour && guard++ < 20000) this.step(0.05);
    }

    /* --------------------------------------------------------------- stats */
    portStats() {
      return D.PORTS.map(p => {
        const waiting = p.line.length + (p.blocked || 0);
        return {
          port: p,
          queued: p.line.length,
          blocked: p.blocked || 0,
          waiting,
          maxQ: p.maxQ,
          ratio: waiting / p.maxQ,
          served: p.stats.served,
          arrived: p.stats.arrived,
          avgWait: p.stats.served ? p.stats.waitSum / p.stats.served : 0,
          maxWait: p.stats.waitMax,
          tonnes: p.stats.tonnes,
          svc: p.svc
        };
      });
    }

    edgeStats() {
      const out = [];
      for (const e of this.geo.edges) {
        if (e.kind === 'rural' && !e.count) continue;
        const ratio = e.count / e.cap;
        out.push({
          edge: e, count: e.count, ratio,
          speed: e.speed / (1 + 0.22 * ratio * ratio),
          name: e.name
        });
      }
      out.sort((a, b) => b.ratio - a.ratio);
      return out;
    }

    liveCounts() {
      let enRuta = 0, enCola = 0, descargando = 0, retorno = 0;
      let tonnage = 0;
      for (const t of this.trucks) {
        if (t.status === 'cola') enCola++;
        else if (t.status === 'descarga') descargando++;
        else if (t.status === 'retorno') retorno++;
        else enRuta++;
        tonnage += t.tons;
      }
      return { enRuta, enCola, descargando, retorno, tonnage, total: this.trucks.length };
    }
  }

  global.SIM = { Simulation, SPACING, buildWeights };
})(typeof window !== 'undefined' ? window : globalThis);
