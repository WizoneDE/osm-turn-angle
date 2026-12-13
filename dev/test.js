// Tests for the angle logic in ../content.js and the settings: node dev/test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const api = require('../content.js');
// settings.js is a plain browser script (its names are globals there); run it and pick them up.
const tables = vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '..', 'settings.js'), 'utf8')}
;({ OTA_ENGINES, OTA_DEFAULTS, otaCleanSettings, otaTables })`, {});
let fail = 0;
const eq = (name, got, want) => { const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) { fail++; console.log('FAIL', name, '\n   got ', a, '\n   want', b); } };

// The fallback table in content.js is the one in settings.js.
eq('gleiche Tabelle', api.getEngines(), tables.OTA_ENGINES);
api.setTables({ engines: [{ id: 'osrm', label: 'x', limits: [1] }] });
eq('unvollständige Tabelle abgelehnt', api.getEngines(), tables.OTA_ENGINES);
eq('Einstellungen', [tables.otaCleanSettings({ engine: 'evil', names: 'yes', lang: 'fr' }), api.checkSettings({ engine: 'evil', names: 'yes' })], [tables.OTA_DEFAULTS, tables.OTA_DEFAULTS]);

// Limits, right side; the left side mirrors it.
const T = (id, ...angles) => angles.map((a) => api.turnOf(id, a));
eq('Standard', T('standard', 0, 11, 12, 45, 46, 159, 161, 180), ['straight', 'straight', 'slight_right', 'slight_right', 'right', 'right', 'uturn', 'uturn']);
eq('OSRM', T('osrm', 20, 20.1, 40, 40.1, 120, 120.1, 179, 180), ['straight', 'slight_right', 'slight_right', 'right', 'right', 'sharp_right', 'sharp_right', 'uturn']);
eq('GraphHopper', T('graphhopper', 11.4, 11.5, 45.8, 45.9, 103.1, 103.2, 180), ['straight', 'slight_right', 'slight_right', 'right', 'right', 'sharp_right', 'sharp_right']);
eq('Valhalla', T('valhalla', 10, 11, 44, 45, 135, 136, 159, 160), ['straight', 'slight_right', 'slight_right', 'right', 'right', 'sharp_right', 'sharp_right', 'uturn']);
eq('OsmAnd', T('osmand', 4.9, 6, 44, 46, 119, 121, 149, 151), ['straight', 'slight_right', 'slight_right', 'right', 'right', 'sharp_right', 'sharp_right', 'uturn']);
eq('links', T('osrm', -30, -90, -150), ['slight_left', 'left', 'sharp_left']);
eq('Grenzfall', [api.isNear('standard', -45.4), api.isNear('standard', 46), api.isNear('osrm', 179.8), ...[43, 44, 45, 46].map((a) => api.isNear('valhalla', a))],
  [true, false, false, false, true, true, false]);

// Legend ranges agree with turnOf: the middle of each range gives the turn it names.
for (const { id } of tables.OTA_ENGINES) {
  for (const { turns, from, to } of api.rangesOf(id)) if (to !== null && to - from > 0.1) eq(`Legende ${id} ${turns[0]}`, api.turnOf(id, (from + to) / 2), turns[turns.length - 1]);
}
eq('Legende Wenden', tables.OTA_ENGINES.map(({ id }) => { const r = api.rangesOf(id).pop(); return [r.from, r.to]; }), [[160, 180], [180, 180], [180, null], [159, 180], [150, 180]]);

// A small map in metres around 50° N, 8° E.
const at = (x, y) => [8 + x / (111195 * Math.cos(50 * Math.PI / 180)), 50 + y / 111195];
const build = (nodes, ways) => {
  const list = Object.entries(ways).map(([id, [names, tags]]) => ({ id, nodes: names.split(' '), tags: { highway: 'residential', ...tags } }));
  return { list, data: api.dataOf(list, false, new Map(Object.entries(nodes).map(([k, [x, y]]) => [k, at(x, y)]))), way: (id) => list.find((w) => w.id === id) };
};
const turns = (m, id, engine = 'standard', reverse = false) => api.junctionsOf(m.way(id), m.data.roads, reverse)
  .map((j) => [j.node, ...j.outgoing.map((arm) => { const r = api.evaluate(engine, j.incoming, arm, m.data); return `${arm.way.id}:${r.turn}:${Math.round(r.angle)}`; }).sort()]);
const ENGINES = ['standard', 'osrm', 'graphhopper', 'valhalla', 'osmand'];

const cross = build({ s: [0, -100], o: [0, 0], n: [0, 100], w: [-100, 0], e: [100, 0], ne: [50, 87] },
  { S: ['s o'], N: ['o n'], W: ['w o'], E: ['o e'], X: ['o ne'] });
for (const e of ENGINES) eq(`Kreuzung ${e}`, turns(cross, 'S', e), [['o', 'E:right:90', 'N:straight:0', 'W:left:-90', 'X:slight_right:30']]);
eq('von Westen', turns(cross, 'W'), [['o', 'E:straight:0', 'N:left:-90', 'S:right:90', 'X:left:-60']]);

// Junction in the middle of the way: both directions.
const tee = build({ a: [0, -50], o: [0, 0], b: [0, 50], e: [50, 0] }, { M: ['a o b'], E: ['o e'] });
eq('T im Verlauf', turns(tee, 'M'), [['o', 'E:right:90', 'M:straight:0']]);
eq('T im Verlauf, Gegenrichtung', turns(tee, 'M', 'standard', true), [['o', 'E:left:-90', 'M:straight:0']]);

// One-way roads.
const ow = build({ a: [0, -50], o: [0, 0], b: [0, 50], e: [50, 0], c: [-50, -50] }, { M: ['a o', { oneway: 'yes' }], B: ['o b'], E: ['e o', { oneway: 'yes' }], C: ['c a'] });
eq('Einbahnstraße nur am Ende', turns(ow, 'M').map((j) => j[0]), ['o']);
eq('rückwärts getaggt', api.junctionsOf({ ...ow.way('M'), tags: { highway: 'residential', oneway: '-1' } }, ow.data.roads, false).map((j) => j.node), ['a']);
const arms = api.junctionsOf(ow.way('M'), ow.data.roads, false)[0].outgoing;
const from = api.junctionsOf(ow.way('M'), ow.data.roads, false)[0].incoming;
eq('Einfahrt verboten', arms.map((a) => [a.way.id, api.blockOf(from, a, [])]), [['B', null], ['E', 'oneway']]);

// Access for cars: the most specific key decides, also per direction.
eq('Zufahrt', [{}, { access: 'no' }, { access: 'private' }, { access: 'destination' }, { access: 'no', motor_vehicle: 'yes' }, { motor_vehicle: 'agricultural;forestry' },
  { vehicle: 'agricultural;destination' }, { 'motor_vehicle:forward': 'no' }, { 'motor_vehicle:backward': 'no' }, { highway: 'busway' }].map((t) => api.carAccess(t, 1)),
[true, false, false, true, true, false, true, false, true, false]);

// Turn restrictions: from S at o, to N, W, E, X.
const rel = (restriction, to, more = {}, via = 'o', f = 'S') => ({ tags: { type: 'restriction', restriction, ...more }, members: [{ id: f, role: 'from' }, { id: via, role: 'via' }, { id: to, role: 'to' }] });
const j0 = api.junctionsOf(cross.way('S'), cross.data.roads, false)[0];
const blocked = (...relations) => j0.outgoing.filter((a) => api.blockOf(j0.incoming, a, relations) === 'restriction').map((a) => a.way.id);
eq('no_left_turn', blocked(rel('no_left_turn', 'W')), ['W']);
eq('only_straight_on', blocked(rel('only_straight_on', 'N')), ['W', 'E', 'X']);
eq('zwei only', blocked(rel('only_straight_on', 'N'), rel('only_right_turn', 'E')), ['W', 'X']);
eq('andere Kreuzung, anderer Weg', blocked(rel('no_left_turn', 'W', {}, 's'), rel('no_left_turn', 'W', {}, 'o', 'N')), []);
eq('nicht für Pkw', blocked(rel('no_left_turn', 'W', { except: 'bus;motorcar' }), { ...rel('', 'W'), tags: { type: 'restriction', 'restriction:hgv': 'no_left_turn' } }), []);
eq('nur für Kfz', blocked({ ...rel('', 'W'), tags: { type: 'restriction', 'restriction:motor_vehicle': 'no_left_turn' } }), ['W']);
eq('zeitlich begrenzt', blocked({ ...rel('', 'W'), tags: { type: 'restriction', 'restriction:conditional': 'no_left_turn @ (Mo-Fr)' } }), []);
eq('geradeaus auf demselben Weg ist kein Wenden', api.isRestricted([rel('no_u_turn', 'S')], 'S', 'o', 'S'), false);
// Paths: car rules do not count, a closed path does.
const foot = (t) => ({ way: { id: 'P', nodes: ['o', 'p'], tags: { highway: 'footway', ...t } }, index: 0, step: 1 });
eq('Fußweg', [foot({ motor_vehicle: 'no' }), foot({ access: 'no' }), foot({ access: 'no', foot: 'yes' })].map((a) => api.blockOf(j0.incoming, a, [])), [null, 'access', null]);
eq('onewayOf', [{ oneway: 'no', highway: 'motorway' }, { highway: 'motorway' }, { junction: 'roundabout' }, {}].map(api.onewayOf), [0, 1, 1, 0]);

// Roundabout: closed way, the closing node counts once and only with the real neighbours.
const ring = build({ a: [0, -10], b: [10, 0], c: [0, 10], d: [-10, 0], x: [0, -60], y: [60, 0] },
  { R: ['a b c d a', { junction: 'roundabout' }], X: ['x a'], Y: ['b y'] });
eq('Kreisverkehr', api.junctionsOf(ring.way('R'), ring.data.roads, false).map((j) => [j.node, j.incoming.index, j.incoming.step, j.outgoing.length]), [['b', 1, -1, 2], ['a', 4, -1, 2]]);
eq('in den Kreisverkehr', turns(ring, 'X')[0][0], 'a');

// The routers look differently far: a 5 m stub straight on, then 45° to the right.
const bent = build({ s: [0, -100], o: [0, 0], k: [0, 5], n: [70, 75], w: [-100, 0] }, { S: ['s o'], N: ['o k n'], W: ['w o'] });
const bentAngle = (e) => Number(turns(bent, 'S', e)[0].find((x) => x.startsWith('N')).split(':')[2]);
eq('GraphHopper nimmt den nächsten Punkt', bentAngle('graphhopper'), 0);
eq('Standard: Richtung an der Kreuzung', bentAngle('standard'), 0);
eq('Valhalla 15 m', bentAngle('valhalla'), Math.round(Math.atan2(10 * Math.SQRT1_2, 5 + 10 * Math.SQRT1_2) * 180 / Math.PI));
eq('OsmAnd: erster Punkt ab 10 m', bentAngle('osmand'), Math.round(Math.atan2(70, 75) * 180 / Math.PI));
eq('OSRM sieht die Abbiegung', bentAngle('osrm') > 35, true);

// A ramp in a tight curve with a closed service road joining it (way 326138776, Montabaur):
// the ramp itself goes on almost straight; OSRM drops the closed way and sees no junction.
const curve = (tags) => build({ a: [-50, -14], b: [-12, -1.5], c: [-7.8, 0.4], d: [-3.3, 2.3], o: [0, 0], e: [2.8, -2.4], f: [5, -5.8], g: [7.5, -11.8], h: [8.3, -15.4], i: [8.7, -19.6], j: [8.1, -24], k: [6.4, -30], s: [0.5, 20] },
  { R: ['a b c d o e f g h i j k', { highway: 'motorway_link', oneway: 'yes' }], S: ['o s', { highway: 'service', ...tags }] });
const ahead = (m, e) => Math.abs(Number(turns(m, 'R', e)[0].find((x) => x.startsWith('R')).split(':')[2]));
eq('Kurve: Standard', ahead(curve({}), 'standard') < 10, true);
eq('Kurve: OSRM ohne gesperrten Weg', ahead(curve({ access: 'no', service: 'emergency_access' }), 'osrm') < 10, true);
eq('OSRM-Netz', [{ highway: 'service' }, { highway: 'service', access: 'no' }, { highway: 'service', access: 'private' }, { highway: 'residential', access: 'private' }, { highway: 'track' },
  { highway: 'track', motor_vehicle: 'yes' }, { highway: 'footway' }, { highway: 'service', access: 'no', motor_vehicle: 'destination' }].map(api.inOsrm), [true, false, false, true, false, true, false, true]);

// A road split into two ways goes on; a missing node marks the result as inexact.
const split = build({ s: [0, -100], o: [0, 0], k: [0, 2], n: [80, 2], w: [-100, 0] }, { S: ['s o'], N1: ['o k'], N2: ['k n'], W: ['w o'] });
eq('Standard über geteilte Wege', turns(split, 'S')[0].find((x) => x.startsWith('N1')), 'N1:right:89');
split.data.locs.delete('n');
eq('abgeschnitten', api.MEASURE.standard(api.junctionsOf(split.way('S'), split.data.roads, false)[0].outgoing[0], split.data).cut, true);
eq('Ende an geteiltem Weg', turns(build({ a: [0, 0], b: [0, 50], c: [50, 50] }, { A: ['a b'], B: ['b c'] }), 'A'), [['b', 'B:right:90']]);

// OSRM: regression on a steep and a flat noisy line.
for (const [name, dir, want] of [['steil', (d, e) => at(e, d), 0], ['flach', (d, e) => at(d, e), 90]]) {
  const [a, b] = api.osrmRegression([0, 10, 20, 30, 40].map((d, i) => dir(d, i % 2 ? 0.3 : -0.3)));
  eq(`Regression ${name}`, Math.abs(api.signed(api.bearing(a, b) - want)) < 1, true);
}
eq('vereinfachen', api.simplify([at(0, 0), at(5, 0.3), at(10, 0)], 0.5).length, 2);
// Texts and looks are complete.
for (const lang of ['de', 'en']) eq(`Texte ${lang}`, Object.keys(api.TEXT[lang].turns).sort(), Object.keys(api.LOOK).sort());

console.log(fail ? `${fail} Fehler` : 'alle Tests bestanden');
process.exit(fail ? 1 : 0);
