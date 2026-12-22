import * as maplibregl from './vendor/maplibre-gl.mjs';

maplibregl.setWorkerUrl(new URL('./vendor/maplibre-gl-worker.mjs', import.meta.url).href);

const BINS = ['#6b0f1f', '#8b1a26', '#aa2a2c', '#c44130', '#d75c3a', '#e4784a', '#ed9562', '#f2b182', '#f3cba6', '#f0e0c9',
  '#dbe5dd', '#bbd9d9', '#97c8d1', '#72b4c8', '#519dbf', '#3984b3', '#2b6aa3', '#24508e', '#1f3874', '#1a2257'];
const NONE = '#c9c7c1';
const TRANSPARENCY = 60;
const COUNTRY = [[34.2, 29.45], [35.92, 33.35]];
const START = [[34.45, 31.75], [35.15, 32.4]];
const TILES = 'https://tiles.openfreemap.org/planet';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
};
const inkOn = hex => {
  const [r, g, b] = [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.27 ? '#1d1b18' : '#ffffff';
};
const num = n => n.toLocaleString('he-IL');
const signed = v => '\u2066' + (v < 0 ? '−' : '') + Math.abs(v).toFixed(3) + '\u2069';
const pctText = u => Math.floor(u.pct) + '%';
const title = u => u.kind === 'area' || (u.kind === 'none' && !u.solo) ? `${u.name}, אזור ${u.area}` : u.name;

let units, byId, meta, map, selected = null, filter = null;

const getJSON = async path => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
};

async function start() {
  let topo;
  [units, meta, topo] = await Promise.all(
    ['data/units.json', 'data/meta.json', 'data/areas.topo.json'].map(getJSON));
  byId = new Map(units.map(u => [u.id, u]));
  const perTown = new Map();
  for (const u of units) perTown.set(u.town, [...(perTown.get(u.town) || []), u]);
  for (const list of perTown.values()) {
    const split = list.length > 1;
    for (const u of list) { u.solo = !split; u.whole = split && (u.kind === 'town' || u.kind === 'locality'); }
  }

  const layer = name => topojson.feature(topo, topo.objects[name]);
  const geo = { units: layer('units'), towns: layer('towns'), labels: layer('labels'), points: layer('points'), land: layer('land') };
  const landFeatures = geo.land.features || [geo.land];
  geo.land = { type: 'FeatureCollection', features: landFeatures };
  for (const f of geo.units.features) {
    const u = byId.get(f.properties.id);
    if (!u.whole) u.bbox = bounds(f.geometry);
    f.id = u.id;
    f.properties = { id: u.id, kind: u.kind, bin: u.bin ?? -1, solo: !!u.solo, whole: u.whole };
  }
  for (const f of geo.towns.features) {
    for (const u of perTown.get(f.properties.town)) u.bbox ??= bounds(f.geometry);
  }
  geo.points.features = geo.points.features.filter(f => {
    const u = byId.get(f.properties.id);
    f.properties = { label: u.kind === 'none' ? '' : pctText(u) };
    return u.kind !== 'none' && !u.solo && !u.whole;
  });
  for (const f of geo.labels.features) {
    const list = perTown.get(f.properties.town);
    f.properties.label = list[0].name;
    f.properties.pct = (list[0].solo || list[0].whole) && list[0].kind !== 'none' ? pctText(list[0]) : '';
    f.properties.pop = list[0].whole ? list[0].pop : list.reduce((s, u) => s + (u.pop || 0), 0);
  }

  const panelPad = innerWidth > 760 ? { right: 400, left: 20, top: 20, bottom: 20 } : { top: 130, bottom: 220, left: 10, right: 10 };
  map = new maplibregl.Map({
    container: 'map', bounds: START, fitBoundsOptions: { padding: panelPad }, minZoom: 5.5, maxZoom: 17,
    maxBounds: [[27, 26], [43, 36.5]], dragRotate: false, pitchWithRotate: false, touchPitch: false,
    attributionControl: false, fadeDuration: 0, style: style(geo),
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'גבולות ונתונים: הלמ״ס' }), 'bottom-left');
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-left');
  map.addImage('hatch', hatch(), { pixelRatio: 2 });
  map.on('mousemove', hover);
  map.on('mouseout', () => { $('tip').hidden = true; });
  map.on('click', e => { const u = at(e.point); select(u && u.id); });
  map.on('error', e => { if (e.sourceId !== 'streets') console.error(e.error); });
  window.statsMap = { map, units, meta, select };
  if (!map.loaded()) await new Promise(r => map.once('load', r));
  legend(); search(); chrome(panelPad);
  $('status').hidden = true;
  fromHash();
  addEventListener('hashchange', fromHash);
}

function bounds(g) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = c => typeof c[0] === 'number'
    ? (b[0] = Math.min(b[0], c[0]), b[1] = Math.min(b[1], c[1]), b[2] = Math.max(b[2], c[0]), b[3] = Math.max(b[3], c[1]))
    : c.forEach(walk);
  walk(g.coordinates);
  return b;
}

function style(geo) {
  const source = data => ({ type: 'geojson', data, tolerance: 0.2 });
  return {
    version: 8,
    sources: {
      land: source(geo.land), units: source(geo.units), towns: source(geo.towns), labels: source(geo.labels), points: source(geo.points),
      streets: { type: 'vector', url: TILES },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#e6e3db' } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#f5f2ea' } },
      { id: 'water', type: 'fill', source: 'streets', 'source-layer': 'water', paint: { 'fill-color': '#d3dee2' } },
      { id: 'road', type: 'line', source: 'streets', 'source-layer': 'transportation', minzoom: 9,
        filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], true, ['secondary', 'tertiary'], ['>=', ['zoom'], 11.5], ['minor', 'service'], ['>=', ['zoom'], 13], false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#6b665b', 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'],
          9, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 0.8, 0.3],
          16, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 8, ['secondary', 'tertiary'], 5, 'minor', 3, 1.2]] } },
      { id: 'fill', type: 'fill', source: 'units', paint: {
        'fill-color': ['match', ['get', 'bin'], ...BINS.flatMap((c, i) => [i, c]), NONE],
        'fill-opacity': 1 - TRANSPARENCY / 100, 'fill-antialias': false } },
      { id: 'hatch', type: 'fill', source: 'units', filter: ['get', 'whole'],
        paint: { 'fill-pattern': 'hatch', 'fill-opacity': 0.5 } },
      { id: 'unit-line', type: 'line', source: 'units', filter: ['!', ['get', 'whole']], paint: {
        'line-color': '#ffffff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 10, 0.75],
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.3, 14, 1.6] } },
      { id: 'town-line', type: 'line', source: 'towns', paint: {
        'line-color': '#1d1b18', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.15, 10, 0.6],
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.3, 14, 1.8] } },
      ...['units', 'towns'].flatMap(source => [['halo', '#fff', 7], ['pick', '#111', 3.5]].map(([name, color, width]) => (
        { id: `${name}-${source}`, type: 'line', source, filter: ['boolean', false], paint: { 'line-color': color, 'line-width': width } }))),
      { id: 'road-label', type: 'symbol', source: 'streets', 'source-layer': 'transportation_name', minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:he'], ['get', 'name']], 'text-font': ['sans-serif'], 'text-size': 12 },
        paint: { 'text-color': '#1d1b18', 'text-halo-color': '#fff', 'text-halo-width': 1.4 } },
      { id: 'pct-label', type: 'symbol', source: 'points', minzoom: 12,
        layout: { 'text-field': ['get', 'label'], 'text-font': ['sans-serif'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12, 15, 18] },
        paint: { 'text-color': '#1d1b18', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } },
      { id: 'town-pct-label', type: 'symbol', source: 'labels', minzoom: 12, filter: ['!=', ['get', 'pct'], ''],
        layout: { 'text-field': ['concat', ['get', 'label'], '\n', ['get', 'pct']], 'text-font': ['sans-serif'], 'text-size': 15, 'text-max-width': 100 },
        paint: { 'text-color': '#1d1b18', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } },
      { id: 'town-label', type: 'symbol', source: 'labels', maxzoom: 12,
        filter: ['>=', ['get', 'pop'], ['step', ['zoom'], 30000, 8.5, 10000, 10, 1500, 11, 0]],
        layout: { 'text-field': ['get', 'label'], 'text-font': ['sans-serif'], 'text-size': ['interpolate', ['linear'], ['get', 'pop'], 0, 12, 200000, 17], 'text-padding': 6, 'text-max-width': 100,
          'symbol-sort-key': ['-', 0, ['get', 'pop']] },
        paint: { 'text-color': '#1d1b18', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } },
    ],
  };
}

function hatch() {
  const n = 16, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if ((x + y) % n < 3) data[(y * n + x) * 4 + 3] = 200;
  return { width: n, height: n, data };
}

const at = point => {
  const hit = map.getLayer('fill') && map.queryRenderedFeatures(point, { layers: ['fill'] })[0];
  return hit && byId.get(hit.properties.id);
};

function hover(e) {
  const u = at(e.point), tip = $('tip');
  map.getCanvas().style.cursor = u ? 'pointer' : '';
  tip.hidden = !u;
  if (!u) return;
  tip.replaceChildren(el('b', { textContent: title(u) }),
    u.kind === 'none' ? 'אין מדד' : `מעל ${pctText(u)}`);
  const left = e.point.x > innerWidth / 2;
  tip.style.left = left ? '' : e.point.x + 16 + 'px';
  tip.style.right = left ? innerWidth - e.point.x + 16 + 'px' : '';
  tip.style.top = Math.min(e.point.y + 14, innerHeight - 70) + 'px';
}

function select(id, fly) {
  const u = id == null ? null : byId.get(id);
  selected = u || null;
  for (const l of ['halo', 'pick']) {
    map.setFilter(`${l}-units`, ['==', ['get', 'id'], u && !u.whole ? u.id : -1]);
    map.setFilter(`${l}-towns`, ['==', ['get', 'town'], u && u.whole ? u.town : -1]);
  }
  card(u);
  const mark = document.querySelector('.mark');
  mark.hidden = !u || u.kind === 'none';
  if (!mark.hidden) mark.style.left = u.pct + '%';
  history.replaceState(null, '', u ? '#u-' + u.id : location.pathname + location.search);
  if (u && fly) {
    const wide = innerWidth > 760;
    map.fitBounds(u.bbox, { maxZoom: 14.2, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900,
      padding: wide ? { right: 420, left: 60, top: 80, bottom: 80 } : { top: innerHeight * 0.5, bottom: 230, left: 30, right: 30 } });
  }
}

function card(u) {
  const box = $('card');
  box.hidden = !u;
  if (!u) return;
  const close = el('button', { className: 'close', type: 'button', textContent: '×', ariaLabel: 'סגירה' });
  close.onclick = () => select(null);
  const place = u.part_of || (u.council ? `מועצה אזורית ${u.council}` : u.whole ? '' : u.hoods);
  box.replaceChildren(el('header', {}, el('div', {}, el('h2', { textContent: title(u) }),
    place ? el('p', { className: 'place', textContent: place }) : null), close));
  if (u.kind === 'none') {
    box.append(el('p', { textContent: 'אין מדד' }));
  } else {
    const pct = el('div', { className: 'pct' }, el('strong', { textContent: pctText(u) }), 'נמוכים ממנו');
    pct.style.background = BINS[u.bin];
    pct.style.color = inkOn(BINS[u.bin]);
    box.append(
      pct,
      u.whole ? el('p', { textContent: 'ערך לכל היישוב, אין נתונים לפי אזור' }) : '',
      facts([['דירוג', u.kind === 'town' ? '' : `${num(u.below + 1)} מתוך ${num(meta.units)}`], ['ערך מדד', signed(u.value)], ['אשכול', u.cluster], ['תושבים', num(u.pop)], ['רחובות', u.whole ? '' : u.streets]]));
    return;
  }
  if (u.streets) box.append(facts([['רחובות', u.streets]]));
}
const facts = list => el('dl', {}, ...list.filter(([, v]) => v !== '').flatMap(([k, v]) =>
  [el('dt', { textContent: k }), el('dd', { textContent: v })]));

function legend() {
  const box = $('bins');
  BINS.forEach((color, i) => {
    const label = `אחוזון ${i * 5} עד ${i * 5 + 5}`;
    const b = el('button', { type: 'button', title: label, ariaLabel: label, ariaPressed: 'false' });
    b.style.background = color;
    b.onclick = () => {
      filter = filter === i ? null : i;
      box.classList.toggle('filtered', filter !== null);
      [...box.children].forEach((o, n) => { o.ariaPressed = String(n === filter); });
      paint();
    };
    box.append(b);
  });
}

function paint() {
  const o = 1 - $('transparency').value / 100;
  const dim = v => (filter === null ? v : ['case', ['==', ['get', 'bin'], filter], v, v * 0.1]);
  $('transparency-value').value = $('transparency').value + '%';
  map.setPaintProperty('fill', 'fill-opacity', dim(o));
  map.setPaintProperty('hatch', 'fill-opacity', dim(0.5));
}

function search() {
  const q = $('q'), list = $('results');
  const norm = s => s.replace(/["'`״׳]/g, '').replace(/[-־,.()]/g, ' ').replace(/\s+/g, ' ').trim();
  const index = units.map(u => ({ u, name: norm(`${u.name} ${u.area}`), hoods: norm(u.hoods), streets: norm(u.streets) }));
  const run = () => {
    const words = norm(q.value).split(' ').filter(Boolean);
    list.hidden = !words.length;
    if (!words.length) return;
    const found = [];
    for (const r of index) {
      let score = 0;
      const ok = words.every(w => {
        const starts = s => s.startsWith(w) || s.includes(' ' + w);
        const s = r.name === w || r.name.startsWith(w + ' ') ? 8 : starts(r.name) ? 5 : starts(r.hoods) ? 3 : starts(r.streets) ? 1 : 0;
        score += s;
        return s;
      });
      if (ok) found.push([score + (r.u.kind === 'none' ? -2 : 0), r.u]);
    }
    found.sort((a, b) => b[0] - a[0] || (b[1].pop || 0) - (a[1].pop || 0));
    const seen = new Set();
    const hits = found.filter(([, u]) => !u.whole || (!seen.has(u.town) && seen.add(u.town)));
    list.replaceChildren(...hits.slice(0, 40).map(([, u]) => {
      const b = el('button', { type: 'button' }, el('span', { textContent: title(u) }),
        el('small', { textContent: (!u.whole && (u.hoods || u.streets)) || (u.council && 'מועצה אזורית ' + u.council) || '' }),
        el('span', { className: 'n', textContent: u.kind === 'none' ? '–' : pctText(u) }));
      b.onclick = () => { list.hidden = true; q.value = ''; select(u.id, true); };
      return el('li', {}, b);
    }));
    if (!hits.length) list.append(el('li', { className: 'empty', textContent: 'לא נמצא' }));
    if (hits.length > 40) list.append(el('li', { className: 'empty', textContent: `40 מתוך ${num(hits.length)}` }));
  };
  q.addEventListener('input', run);
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') list.querySelector('button')?.click();
    if (e.key === 'Escape') { q.value = ''; run(); }
  });
}

function chrome(padding) {
  $('home').onclick = () => map.fitBounds(COUNTRY, { padding, duration: 700 });
  $('about-open').onclick = () => $('about').showModal();
  $('transparency').value = TRANSPARENCY;
  $('transparency').oninput = paint;
  paint();
}

function fromHash() {
  const id = Number((location.hash.match(/^#u-(\d+)$/) || [])[1]);
  if (id && byId.has(id) && selected?.id !== id) select(id, true);
}

start().catch(e => {
  console.error(e);
  $('status').hidden = false;
  $('status').textContent = 'המפה לא נטענה';
});
