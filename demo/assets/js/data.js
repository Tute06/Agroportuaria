/* =============================================================================
   data.js — datasets de la Demo Interactiva "Puerto Digital · Gran Rosario"
   Datos SINTÉTICOS calibrados para parecer reales (no son oficiales).
   Puerto / municipio / crop / road network.
   ============================================================================= */
(function (global) {
  'use strict';

  /* ---------------------------------------------------------------- crops */
  const CROPS = [
    { id: 'soja',    label: 'Soja',    color: '#5fc46b', short: 'SO' },
    { id: 'maiz',    label: 'Maíz',    color: '#f3c13c', short: 'MZ' },
    { id: 'trigo',   label: 'Trigo',   color: '#ef8354', short: 'TR' },
    { id: 'sorgo',   label: 'Sorgo',   color: '#b57edc', short: 'SG' },
    { id: 'girasol', label: 'Girasol', color: '#f7e05c', short: 'GI' },
    { id: 'cebada',  label: 'Cebada',  color: '#8fa8bd', short: 'CB' }
  ];
  const CROP_IDS = CROPS.map(c => c.id);

  /* ------------------------------------------------- campaña (temporada) */
  // Día de simulación: 20/01/2026 — cosecha de soja en fullest de la campaña.
  const CAMPAIGN = {
    date: '2026-01-20',
    label: 'Cosecha 2025/26 · soja',
    // mix de carga por campanha (fracción del volumen)
    mix: { soja: 0.42, maiz: 0.16, trigo: 0.14, sorgo: 0.07, girasol: 0.08, cebada: 0.06 }
  };

  /* ------------------------------------------- perfil horario de llegadas */
  // Curva realista: arranque 04-05h, meseta 07-11h, valle 12-13h (almuerzo),
  // segunda meseta 14-17h, descenso. Se normaliza a 1 en el código.
  const ARRIVAL_PROFILE = [
    0.8, 0.6, 0.5, 0.6, 1.2, 3.0, 5.5, 8.5, 10.5, 10.0, 9.0, 8.0,
    7.5, 8.0, 8.5, 9.0, 8.5, 7.0, 5.0, 3.5, 2.5, 2.0, 1.5, 1.0
  ];

  /* --------------------------------------------------------- municipios */
  // prod = producción estimada en miles de toneladas por campaña (sintético)
  const MUNICIPALITIES = [
    { id: 'rosario',     name: 'Rosario',            prov: 'Santa Fe',      dept: 'Rosario',        latlng: [-32.9468, -60.6393], prod: { soja: 300, maiz: 250, trigo: 200, sorgo: 100, girasol: 60,  cebada: 80 } },
    { id: 'pergamino',   name: 'Pergamino',          prov: 'Santa Fe',      dept: 'Caseros',        latlng: [-33.8945, -60.5730], prod: { soja: 2400, maiz: 900, trigo: 420, sorgo: 120, girasol: 180, cebada: 60 } },
    { id: 'cgomez',      name: 'Cañada de Gómez',    prov: 'Santa Fe',      dept: 'Cañada de Gómez',latlng: [-32.1594, -61.4736], prod: { soja: 1500, maiz: 800, trigo: 700, sorgo: 100, girasol: 150, cebada: 150 } },
    { id: 'venado',      name: 'Venado Tuerto',      prov: 'Santa Fe',      dept: 'General López',  latlng: [-33.7467, -61.9700], prod: { soja: 1200, maiz: 800, trigo: 600, sorgo: 200, girasol: 120, cebada: 120 } },
    { id: 'rufino',      name: 'Rufino',             prov: 'Santa Fe',      dept: 'Castellanos',    latlng: [-33.9167, -61.4167], prod: { soja: 900, maiz: 600, trigo: 500, sorgo: 180, girasol: 110, cebada: 120 } },
    { id: 'casilda',     name: 'Casilda',            prov: 'Santa Fe',      dept: 'Caseros',        latlng: [-33.0228, -61.1876], prod: { soja: 600, maiz: 350, trigo: 280, sorgo: 90,  girasol: 70,  cebada: 70 } },
    { id: 'armstrong',   name: 'Armstrong',          prov: 'Santa Fe',      dept: 'Melero',         latlng: [-32.8167, -61.8833], prod: { soja: 600, maiz: 300, trigo: 350, sorgo: 80,  girasol: 60,  cebada: 90 } },
    { id: 'murphy',      name: 'Murphy',             prov: 'Santa Fe',      dept: 'Castellanos',    latlng: [-33.1097, -61.1878], prod: { soja: 450, maiz: 280, trigo: 220, sorgo: 70,  girasol: 50,  cebada: 60 } },
    { id: 'sangenaro',   name: 'San Genaro',         prov: 'Santa Fe',      dept: 'Iriondo',        latlng: [-32.3667, -61.3667], prod: { soja: 420, maiz: 250, trigo: 250, sorgo: 70,  girasol: 60,  cebada: 60 } },
    { id: 'hughes',      name: 'Hughes',             prov: 'Santa Fe',      dept: 'General López',  latlng: [-33.7500, -60.7333], prod: { soja: 380, maiz: 280, trigo: 250, sorgo: 80,  girasol: 50,  cebada: 70 } },
    { id: 'wheelwright', name: 'Wheelwright',        prov: 'Santa Fe',      dept: 'Caseros',        latlng: [-33.5000, -61.0167], prod: { soja: 250, maiz: 200, trigo: 200, sorgo: 60,  girasol: 40,  cebada: 50 } },
    { id: 'tostado',     name: 'Tostado',            prov: 'Santa Fe',      dept: 'General López',  latlng: [-33.5833, -61.6667], prod: { soja: 300, maiz: 220, trigo: 200, sorgo: 60,  girasol: 50,  cebada: 50 } },
    { id: 'coronda',     name: 'Coronda',            prov: 'Santa Fe',      dept: 'Coronda',        latlng: [-31.9333, -60.9333], prod: { soja: 300, maiz: 200, trigo: 230, sorgo: 60,  girasol: 55,  cebada: 60 } },
    { id: 'elortondo',   name: 'Elortondo',          prov: 'Santa Fe',      dept: 'Iriondo',        latlng: [-32.0833, -61.0833], prod: { soja: 280, maiz: 170, trigo: 160, sorgo: 50,  girasol: 45,  cebada: 45 } },
    { id: 'salto_grande',name: 'Salto Grande',       prov: 'Santa Fe',      dept: 'Iriondo',        latlng: [-32.4333, -60.9833], prod: { soja: 320, maiz: 180, trigo: 160, sorgo: 50,  girasol: 45,  cebada: 45 } },
    { id: 'galvez',      name: 'Gálvez',             prov: 'Santa Fe',      dept: 'San Jerónimo',   latlng: [-31.9667, -61.1000], prod: { soja: 280, maiz: 160, trigo: 150, sorgo: 45,  girasol: 45,  cebada: 45 } },
    { id: 'firmat',      name: 'Firmat',             prov: 'Santa Fe',      dept: 'General López',  latlng: [-31.9756, -61.1289], prod: { soja: 200, maiz: 120, trigo: 130, sorgo: 40,  girasol: 35,  cebada: 40 } },
    { id: 'alcorta',     name: 'Alcorta',            prov: 'Santa Fe',      dept: 'Coronda',        latlng: [-31.5833, -60.9833], prod: { soja: 230, maiz: 130, trigo: 130, sorgo: 40,  girasol: 40,  cebada: 40 } },
    { id: 'chovet',      name: 'Chovet',             prov: 'Santa Fe',      dept: 'San Lorenzo',    latlng: [-32.6800, -60.9300], prod: { soja: 220, maiz: 140, trigo: 130, sorgo: 40,  girasol: 40,  cebada: 35 } },
    { id: 'teodelina',   name: 'Teodelina',          prov: 'Santa Fe',      dept: 'General López',  latlng: [-32.9000, -61.2833], prod: { soja: 200, maiz: 120, trigo: 120, sorgo: 35,  girasol: 35,  cebada: 35 } },
    { id: 'pjsj',        name: 'Pueblo San José',    prov: 'Santa Fe',      dept: 'Iriondo',        latlng: [-32.5903, -60.7437], prod: { soja: 150, maiz: 120, trigo: 110, sorgo: 40,  girasol: 40,  cebada: 35 } },
    { id: 'santafe',     name: 'Santa Fe',           prov: 'Santa Fe',      dept: 'La Capital',     latlng: [-31.6333, -60.7000], prod: { soja: 250, maiz: 300, trigo: 300, sorgo: 100, girasol: 80,  cebada: 100 } },
    { id: 'arribenos',   name: 'Arribeños',          prov: 'Córdoba',       dept: 'General San Martín', latlng: [-32.8306, -62.0958], prod: { soja: 300, maiz: 180, trigo: 150, sorgo: 50, girasol: 40, cebada: 40 } },
    { id: 'jposse',      name: 'Justiniano Posse',   prov: 'Córdoba',       dept: 'General San Martín', latlng: [-32.2514, -62.0650], prod: { soja: 250, maiz: 150, trigo: 130, sorgo: 45, girasol: 35, cebada: 35 } },
    { id: 'groca',       name: 'General Roca',       prov: 'Buenos Aires',  dept: 'General Alvear', latlng: [-32.8000, -61.0333], prod: { soja: 280, maiz: 160, trigo: 140, sorgo: 45, girasol: 40, cebada: 40 } }
  ];

  /* ------------------------------------------------------------- puertos */
  // weight  = peso relativo de atracción de camiones
  // mix     = composición de la carga que recibe el puerto
  // svc     =服务平台 throughput (camiones/hora)
  // maxQ    = capacidad máxima de cola antes de redireccionar
  const PORTS = [
    {
      id: 'sanlorenzo', name: 'Puerto San Lorenzo', short: 'San Lorenzo', type: 'export',
      prov: 'Santa Fe', latlng: [-32.7219, -60.7296], node: 'sanlorenzo',
      weight: 26, svc: 38, maxQ: 500, mix: { soja: .55, maiz: .20, trigo: .18, sorgo: .03, girasol: .02, cebada: .02 },
      reqs: ['CargaDeclarada: soja, maíz, trigo', 'Turno online obligatorio', 'Balanza: sí · turniquet 3', 'Ventana: 05:00–22:00']
    },
    {
      id: 'sanmartin', name: 'Puerto San Martín', short: 'San Martín', type: 'export',
      prov: 'Santa Fe', latlng: [-32.5596, -60.7419], node: 'sanmartin',
      weight: 20, svc: 30, maxQ: 400, mix: { soja: .50, maiz: .20, trigo: .20, sorgo: .04, girasol: .03, cebada: .03 },
      reqs: ['CargaDeclarada: soja, trigo, maíz', 'Turno online obligatorio', 'Turniquet 1 · balanza 2', 'Ventana: 05:00–21:00']
    },
    {
      id: 'rosario', name: 'Puerto de Rosario', short: 'Rosario', type: 'zonal',
      prov: 'Santa Fe', latlng: [-32.9560, -60.6330], node: 'rosario',
      weight: 24, svc: 45, maxQ: 350, mix: { soja: .35, maiz: .25, trigo: .20, sorgo: .08, girasol: .06, cebada: .06 },
      reqs: ['CargaDeclarada: todas', 'Turno online obligatorio', 'Muelle 2 · silo 4', 'Ventana: 00:00–24:00']
    },
    {
      id: 'malabrigo', name: 'Puerto Malabrigo', short: 'Malabrigo', type: 'export',
      prov: 'Santa Fe', latlng: [-32.5895, -60.8760], node: 'malabrigo',
      weight: 8, svc: 14, maxQ: 250, mix: { soja: .50, maiz: .20, trigo: .20, sorgo: .04, girasol: .03, cebada: .03 },
      reqs: ['CargaDeclarada: soja, maíz', 'Turno online obligatorio', 'Muelle único', 'Ventana: 06:00–20:00']
    },
    {
      id: 'cgomez', name: 'Planta Cañada de Gómez', short: 'Cañada de G.', type: 'molino',
      prov: 'Santa Fe', latlng: [-32.1720, -61.4820], node: 'cgomez',
      weight: 14, svc: 26, maxQ: 240, mix: { soja: .12, maiz: .30, trigo: .45, sorgo: .05, girasol: .04, cebada: .04 },
      reqs: ['CargaDeclarada: trigo, maíz', 'Molino:接收 hasta 28 t/ud', 'Ventana: 06:00–19:00']
    },
    {
      id: 'pergamino', name: 'Planta Pergamino', short: 'Pergamino', type: 'molino',
      prov: 'Santa Fe', latlng: [-33.9080, -60.5620], node: 'pergamino',
      weight: 10, svc: 26, maxQ: 200, mix: { soja: .40, maiz: .25, trigo: .20, sorgo: .06, girasol: .05, cebada: .04 },
      reqs: ['CargaDeclarada: soja, maíz, trigo', 'Ventana: 06:00–20:00']
    },
    {
      id: 'venado', name: 'Planta Venado Tuerto', short: 'Venado T.', type: 'molino',
      prov: 'Santa Fe', latlng: [-33.7570, -61.9620], node: 'venado',
      weight: 8, svc: 18, maxQ: 180, mix: { soja: .35, maiz: .30, trigo: .22, sorgo: .05, girasol: .04, cebada: .04 },
      reqs: ['CargaDeclarada: trigo, maíz', 'Ventana: 07:00–18:00']
    },
    {
      id: 'murphy', name: 'Centro de recepción Murphy', short: 'Murphy', type: 'centro',
      prov: 'Santa Fe', latlng: [-33.1130, -61.1800], node: 'murphy',
      weight: 6, svc: 14, maxQ: 140, mix: { soja: .45, maiz: .25, trigo: .18, sorgo: .05, girasol: .04, cebada: .03 },
      reqs: ['CargaDeclarada: todas', 'Playa de espera habilitada', 'Ventana: 06:00–19:00']
    },
    {
      id: 'rufino', name: 'Centro de recepción Rufino', short: 'Rufino', type: 'centro',
      prov: 'Santa Fe', latlng: [-33.9240, -61.4090], node: 'rufino',
      weight: 5, svc: 9, maxQ: 110, mix: { soja: .45, maiz: .25, trigo: .20, sorgo: .05, girasol: .03, cebada: .02 },
      reqs: ['CargaDeclarada: todas', 'Ventana: 07:00–17:00']
    },
    {
      id: 'casilda', name: 'Centro de recepción Casilda', short: 'Casilda', type: 'centro',
      prov: 'Santa Fe', latlng: [-33.0300, -61.1800], node: 'casilda',
      weight: 4.5, svc: 8, maxQ: 100, mix: { soja: .45, maiz: .25, trigo: .20, sorgo: .05, girasol: .03, cebada: .02 },
      reqs: ['CargaDeclarada: todas', 'Ventana: 07:00–17:00']
    },
    {
      id: 'coronda', name: 'Centro de recepción Coronda', short: 'Coronda', type: 'centro',
      prov: 'Santa Fe', latlng: [-31.9420, -60.9260], node: 'coronda',
      weight: 4, svc: 8, maxQ: 100, mix: { soja: .40, maiz: .28, trigo: .22, sorgo: .05, girasol: .03, cebada: .02 },
      reqs: ['CargaDeclarada: todas', 'Ventana: 07:00–17:00']
    },
    {
      id: 'sangenaro', name: 'Centro de recepción San Genaro', short: 'San Genaro', type: 'centro',
      prov: 'Santa Fe', latlng: [-32.3740, -61.3590], node: 'sangenaro',
      weight: 4, svc: 7, maxQ: 90, mix: { soja: .45, maiz: .25, trigo: .20, sorgo: .05, girasol: .03, cebada: .02 },
      reqs: ['CargaDeclarada: todas', 'Ventana: 07:00–17:00']
    },
    {
      id: 'elortondo', name: 'Centro de recepción Elortondo', short: 'Elortondo', type: 'centro',
      prov: 'Santa Fe', latlng: [-32.0900, -61.0760], node: 'elortondo',
      weight: 3.5, svc: 6, maxQ: 80, mix: { soja: .45, maiz: .25, trigo: .20, sorgo: .05, girasol: .03, cebada: .02 },
      reqs: ['CargaDeclarada: todas', 'Ventana: 07:00–17:00']
    },
    {
      id: 'tostado', name: 'Centro de recepción Tostado', short: 'Tostado', type: 'centro',
      prov: 'Santa Fe', latlng: [-33.5900, -61.6600], node: 'tostado',
      weight: 3.5, svc: 6, maxQ: 80, mix: { soja: .45, maiz: .25, trigo: .20, sorgo: .05, girasol: .03, cebada: .02 },
      reqs: ['CargaDeclarada: todas', 'Ventana: 07:00–17:00']
    },
    {
      id: 'armstrong', name: 'Centro de recepción Armstrong', short: 'Armstrong', type: 'centro',
      prov: 'Santa Fe', latlng: [-32.8230, -61.8760], node: 'armstrong',
      weight: 3.5, svc: 6, maxQ: 80, mix: { soja: .45, maiz: .25, trigo: .20, sorgo: .05, girasol: .03, cebada: .02 },
      reqs: ['CargaDeclarada: todas', 'Ventana: 07:00–17:00']
    }
  ];

  /* --------------------------------------------------------------- nodos */
  // Nodos del grafo viario (coordenadas aproximadas de los centros).
  const NODES = {
    rosario:       [-32.9468, -60.6393],
    pjsj:          [-32.5903, -60.7437],
    chovet:        [-32.6800, -60.9300],
    sangenaro:     [-32.3667, -61.3667],
    tostado:       [-33.5833, -61.6667],
    wheelwright:   [-33.5000, -61.0167],
    pergamino:     [-33.8945, -60.5730],
    hughes:        [-33.7500, -60.7333],
    rojas:         [-34.0833, -60.6167],
    cgomez:        [-32.1594, -61.4736],
    casilda:       [-33.0228, -61.1876],
    venado:        [-33.7467, -61.9700],
    rufino:        [-33.9167, -61.4167],
    armstrong:     [-32.8167, -61.8833],
    salto_grande:  [-32.4333, -60.9833],
    murphy:        [-33.1097, -61.1878],
    teodelina:     [-32.9000, -61.2833],
    elortondo:     [-32.0833, -61.0833],
    firmat:        [-31.9756, -61.1289],
    galvez:        [-31.9667, -61.1000],
    coronda:       [-31.9333, -60.9333],
    alcorta:       [-31.5833, -60.9833],
    santafe:       [-31.6333, -60.7000],
    sanlorenzo:    [-32.7573, -60.7409],
    sanmartin:     [-32.5636, -60.7436],
    malabrigo:     [-32.5872, -60.8694],
    arribenos:     [-32.8306, -62.0958],
    jposse:        [-32.2514, -62.0650],
    groca:         [-32.8000, -61.0333]
  };

  /* ------------------------------------------------------------ corredores */
  // Cada corredor: lista de puntos. Los puntos con id son nodos del grafo,
  // los que tienen id:null son sólo quiebres de la traza (curvas).
  const CORRIDORS = [
    { id: 'rn9', name: 'RN 9', kind: 'ruta', width: 4.2, pts: [
      ['rosario', null], [null, [-32.9100, -60.6700]], ['pjsj', null], [null, [-32.5100, -61.0400]],
      ['sangenaro', null], [null, [-32.9300, -61.2400]], ['tostado', null]
    ] },
    { id: 'rn9b', name: 'RN 9', kind: 'ruta', width: 4.2, pts: [
      ['tostado', null], [null, [-33.5400, -61.3200]], ['wheelwright', null], [null, [-33.7400, -60.7900]],
      ['pergamino', null], ['hughes', null], [null, [-33.9200, -60.6600]], ['rojas', null]
    ] },
    { id: 'exr11', name: 'Ex Ruta 11 / RP 21', kind: 'ruta', width: 4.0, pts: [
      ['rosario', null], [null, [-32.8600, -60.8000]], ['chovet', null], [null, [-32.5200, -61.0600]],
      [null, [-32.3000, -61.2600]], ['cgomez', null],
      [null, [-33.1500, -61.1200]], [null, [-33.5200, -60.8600]], ['pergamino', null]
    ] },
    { id: 'rn14', name: 'RN 14', kind: 'ruta', width: 4.2, pts: [
      ['rosario', null], [null, [-32.9600, -60.9200]], ['casilda', null], [null, [-33.3800, -61.6400]],
      ['venado', null], [null, [-33.9000, -61.7200]], ['rufino', null]
    ] },
    { id: 'rp4', name: 'RP 4', kind: 'ruta', width: 3.4, pts: [
      ['casilda', null], [null, [-32.9600, -61.4800]], ['armstrong', null], [null, [-33.2800, -61.7800]],
      ['venado', null]
    ] },
    { id: 'rp178', name: 'RP 178', kind: 'ruta', width: 3.4, pts: [
      ['rosario', null], [null, [-33.1200, -60.8300]], ['salto_grande', null], [null, [-33.1400, -61.0400]],
      ['murphy', null], [null, [-33.0400, -61.1600]], ['casilda', null]
    ] },
    { id: 'rn11', name: 'RN 11', kind: 'ruta', width: 4.2, pts: [
      ['rosario', null], [null, [-32.3000, -60.9600]], ['elortondo', null], [null, [-32.0200, -61.0500]],
      ['firmat', null], ['galvez', null], ['coronda', null], [null, [-31.7500, -60.9600]], ['alcorta', null],
      [null, [-31.6600, -60.8000]], ['santafe', null]
    ] },
    { id: 'af', name: 'Autopista Rosario–Santa Fe', kind: 'autopista', width: 5.0, pts: [
      ['rosario', null], [null, [-32.8700, -60.6700]], ['sanlorenzo', null], [null, [-32.6500, -60.7200]],
      ['sanmartin', null], [null, [-32.1800, -60.7000]], ['santafe', null]
    ] },
    { id: 'ribera', name: 'RP 43 (camino de ribera)', kind: 'ruta', width: 3.0, pts: [
      ['rosario', null], [null, [-32.8300, -60.7000]], ['sanlorenzo', null], ['sanmartin', null],
      [null, [-32.6100, -60.8100]], ['malabrigo', null], [null, [-32.7000, -60.8900]], ['rosario', null]
    ] },
    { id: 'rural_arribenos', name: 'Camino rural', kind: 'rural', width: 2.2, pts: [
      ['armstrong', null], [null, [-32.8200, -61.9600]], ['arribenos', null]
    ] },
    { id: 'rural_jposse', name: 'Camino rural', kind: 'rural', width: 2.2, pts: [
      ['cgomez', null], [null, [-32.2400, -61.6000]], ['jposse', null]
    ] },
    { id: 'rural_groca', name: 'Camino rural', kind: 'rural', width: 2.2, pts: [
      ['wheelwright', null], [null, [-33.1500, -61.0200]], ['groca', null]
    ] },
    { id: 'rural_teodelina', name: 'Camino rural', kind: 'rural', width: 2.2, pts: [
      ['wheelwright', null], [null, [-33.1800, -61.1600]], ['teodelina', null]
    ] }
  ];

  /* ---------------------------------------------- accesos a puerto (curvas) */
  // Trazado del camino de acceso: son los cuellos de botella del sistema.
  const ACCESS_PATHS = {
    rosario:     [['rosario', null], [null, [-32.9480, -60.6455]], [null, [-32.9520, -60.6390]], [null, [-32.9560, -60.6330]]],
    sanlorenzo:  [['sanlorenzo', null], [null, [-32.7420, -60.7370]], [null, [-32.7330, -60.7330]], [null, [-32.7219, -60.7296]]],
    sanmartin:   [['sanmartin', null], [null, [-32.5620, -60.7460]], [null, [-32.5596, -60.7419]]],
    malabrigo:   [['malabrigo', null], [null, [-32.5870, -60.8720]], [null, [-32.5895, -60.8760]]],
    cgomez:      [['cgomez', null], [null, [-32.1640, -61.4790]], [null, [-32.1720, -61.4820]]],
    pergamino:   [['pergamino', null], [null, [-33.9010, -60.5680]], [null, [-33.9080, -60.5620]]],
    venado:      [['venado', null], [null, [-33.7510, -61.9660]], [null, [-33.7570, -61.9620]]],
    murphy:      [['murphy', null], [null, [-33.1110, -61.1840]], [null, [-33.1130, -61.1800]]],
    rufino:      [['rufino', null], [null, [-33.9200, -61.4130]], [null, [-33.9240, -61.4090]]],
    casilda:     [['casilda', null], [null, [-33.0260, -61.1840]], [null, [-33.0300, -61.1800]]],
    coronda:     [['coronda', null], [null, [-31.9350, -60.9330]], [null, [-31.9420, -60.9260]]],
    sangenaro:   [['sangenaro', null], [null, [-32.3700, -61.3630]], [null, [-32.3740, -61.3590]]],
    elortondo:   [['elortondo', null], [null, [-32.0860, -61.0800]], [null, [-32.0900, -61.0760]]],
    tostado:     [['tostado', null], [null, [-33.5860, -61.6640]], [null, [-33.5900, -61.6600]]],
    armstrong:   [['armstrong', null], [null, [-32.8190, -61.8800]], [null, [-32.8230, -61.8760]]]
  };

  /* -------------------------------------------------------------- ríos */
  // Traza aproximada del Paraná y sus tributarios: sirve de base vectorial
  // offline (no depende de los mosaicos de OSM).
  const RIVERS = [
    {
      id: 'parana', name: 'Río Paraná', width: 10, color: '#143246',
      pts: [
        [-31.30, -60.52], [-31.48, -60.62], [-31.66, -60.71], [-31.85, -60.78],
        [-32.05, -60.82], [-32.25, -60.84], [-32.43, -60.81], [-32.56, -60.77],
        [-32.64, -60.75], [-32.72, -60.72], [-32.80, -60.69], [-32.90, -60.64],
        [-32.96, -60.61], [-33.06, -60.63], [-33.22, -60.70], [-33.42, -60.79],
        [-33.62, -60.88], [-33.82, -60.97], [-34.00, -61.05]
      ]
    },
    {
      id: 'salado', name: 'Río Salado', width: 5, color: '#15334a',
      pts: [[-31.90, -60.98], [-32.12, -60.94], [-32.32, -60.88], [-32.48, -60.82], [-32.58, -60.78]]
    },
    {
      id: 'ludueña', name: 'Río Ludueña', width: 5, color: '#15334a',
      pts: [[-32.05, -60.92], [-32.30, -60.82], [-32.55, -60.75], [-32.80, -60.70], [-33.02, -60.65]]
    },
    {
      id: 'carcaraña', name: 'Río Carcarañá', width: 5, color: '#15334a',
      pts: [[-33.30, -61.25], [-33.12, -61.08], [-32.92, -60.93], [-32.68, -60.81], [-32.50, -60.76]]
    },
    {
      id: 'salado_norte', name: 'Río Salado (alto)', width: 4, color: '#143047',
      pts: [[-33.10, -60.40], [-32.95, -60.55], [-32.85, -60.72], [-32.80, -60.88]]
    }
  ];

  /* -------------------------------------------------- parámetros de simulación */
  const SIM_DEFAULTS = {
    trucksPerDay: 5000,        // volumen en pico de campaña (pedido del usuario)
    spacingKm: 0.026,         // separación entre camiones en cola (~26 m)
    truckCapacityT: [18, 32],  // rango de carga por camión (t)
    maxTrucks: 7000,
    startHour: 4              // arranque de la jornada simulada
  };

  global.APP_DATA = {
    CROPS, CROP_IDS, CAMPAIGN, ARRIVAL_PROFILE, MUNICIPALITIES, PORTS,
    NODES, CORRIDORS, ACCESS_PATHS, RIVERS, SIM_DEFAULTS,
    CROP_BY_ID: CROPS.reduce((a, c) => (a[c.id] = c, a), {}),
    MUNI_BY_ID: MUNICIPALITIES.reduce((a, m) => (a[m.id] = m, a), {}),
    PORT_BY_ID: PORTS.reduce((a, p) => (a[p.id] = p, a), {})
  };
})(typeof window !== 'undefined' ? window : globalThis);
