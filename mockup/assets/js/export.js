/* =============================================================================
   export.js — construcción de los datasets abiertos (compartido browser/Node)
   ============================================================================= */
(function (global) {
  'use strict';

  const D = global.APP_DATA;

  /* --------------------------------------------- 1. resumen de carga */
  function buildResumen(sim) {
    const agg = new Map();
    for (const r of sim.records) {
      const m = D.MUNI_BY_ID[r.muniId];
      const key = r.crop + '|' + r.muniId + '|' + r.portId;
      let a = agg.get(key);
      if (!a) {
        a = {
          cosecha: D.CROP_BY_ID[r.crop].label, cropId: r.crop,
          municipio_origen: m.name, departamento: m.dept, provincia: m.prov,
          puerto_destino: D.PORT_BY_ID[r.portId].name, portId: r.portId,
          viajes: 0, toneladas: 0, waitSum: 0
        };
        agg.set(key, a);
      }
      a.viajes++; a.toneladas += r.tons; a.waitSum += r.wait;
    }
    const rows = Array.from(agg.values()).map(a => ({
      cosecha: a.cosecha, cropId: a.cropId,
      municipio_origen: a.municipio_origen,
      departamento: a.departamento,
      provincia: a.provincia,
      puerto_destino: a.puerto_destino,
      portId: a.portId,
      viajes: a.viajes,
      toneladas: Math.round(a.toneladas),
      espera_prom_min: Math.round(a.waitSum / a.viajes * 60)
    }));
    return {
      cols: ['cosecha', 'municipio_origen', 'departamento', 'provincia', 'puerto_destino', 'viajes', 'toneladas', 'espera_prom_min'],
      rows
    };
  }

  /* ------------------------------------------- 2. colas por puerto (vivo) */
  function buildColas(sim) {
    const rows = D.PORTS.map(p => {
      const waiting = p.line.length + (p.blocked || 0);
      return {
        puerto: p.name, tipo: p.type, provincia: p.prov, _portId: p.id,
        camiones_en_cola: p.line.length,
        retencion_en_ruta: p.blocked || 0,
        espera_total_camiones: waiting,
        capacidad_max_cola: p.maxQ,
        ocupacion_pct: Math.round(waiting / p.maxQ * 100),
        espera_prom_min: p.stats.served ? Math.round(p.stats.waitSum / p.stats.served * 60) : 0,
        servicio_camiones_h: p.svc,
        despachados_hoy: p.stats.served,
        toneladas_hoy: Math.round(p.stats.tonnes),
        lat: p.latlng[0], lng: p.latlng[1]
      };
    });
    return {
      cols: ['puerto', 'tipo', 'provincia', 'camiones_en_cola', 'retencion_en_ruta', 'espera_total_camiones',
        'capacidad_max_cola', 'ocupacion_pct', 'espera_prom_min', 'servicio_camiones_h', 'despachados_hoy',
        'toneladas_hoy', 'lat', 'lng'],
      rows
    };
  }

  /* ------------------------------------------- 3. camiones en vivo (geo) */
  function buildGeoJSON(sim) {
    const feats = sim.trucks.map(t => {
      const m = D.MUNI_BY_ID[t.muniId];
      const p = D.PORT_BY_ID[t.portId];
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [+t.y.toFixed(5), +t.x.toFixed(5)] },
        properties: {
          id_camion: t.id,
          patente: t.plate,
          cosecha: D.CROP_BY_ID[t.crop].label,
          toneladas: t.tons,
          estado: t.status,
          municipio_origen: m.name,
          departamento: m.dept,
          provincia: m.prov,
          puerto_destino: p.name,
          minutos_en_sistema: Math.round((sim.absTime - t.depart) * 60)
        },
        _crop: t.crop,
        _portId: t.portId
      };
    });
    return {
      cols: ['patente', 'cosecha', 'toneladas', 'estado', 'municipio_origen', 'provincia', 'puerto_destino'],
      rows: feats.map(f => Object.assign({}, f.properties, { _geo: f, _crop: f._crop, _portId: f._portId })),
      geojson: {
        type: 'FeatureCollection',
        name: 'camiones_en_vivo',
        crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
        features: feats.map(f => ({ type: f.type, geometry: f.geometry, properties: f.properties }))
      }
    };
  }

  /* --------------------------------------- 4. producción municipal base */
  function buildMuni() {
    const rows = [];
    for (const m of D.MUNICIPALITIES) {
      for (const c of D.CROPS) {
        const t = m.prod[c.id] || 0;
        if (!t) continue;
        rows.push({
          municipio: m.name, departamento: m.dept, provincia: m.prov,
          cosecha: c.label, toneladas_campana_kt: t,
          lat: m.latlng[0], lng: m.latlng[1]
        });
      }
    }
    return { cols: ['municipio', 'departamento', 'provincia', 'cosecha', 'toneladas_campana_kt', 'lat', 'lng'], rows };
  }

  /* ------------------------------------------------------- serialización */
  function toCSV(cols, rows) {
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return cols.join(',') + '\n' + rows.map(r => cols.map(c => esc(r[c])).join(',')).join('\n');
  }

  function metadata() {
    return {
      dataset: 'puertos-gran-rosario-trafico-camiones',
      version: '0.1-demo',
      licencia: 'CC-BY 4.0',
      actualizacion: 'tiempo real (Demo Interactiva)',
      cobertura: {
        provincia: 'Santa Fe',
        municipios: D.MUNICIPALITIES.length,
        puertos: D.PORTS.length
      },
      geodesia: 'EPSG:4326 (WGS84)',
      campos: {
        cosecha: 'soja | maiz | trigo | sorgo | girasol | cebada',
        toneladas: 'toneladas declaradas por el camionero',
        espera_min: 'minutos de espera en cola',
        municipio_origen: 'municipio de origen de la carga',
        puerto_destino: 'puerto de destino',
        provincia: 'provincia de origen',
        estado: 'ruta | cola | descarga | retorno'
      }
    };
  }

  global.EXPORT = { buildResumen, buildColas, buildGeoJSON, buildMuni, toCSV, metadata };
})(typeof window !== 'undefined' ? window : globalThis);
