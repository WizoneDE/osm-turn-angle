// @ts-check
/**
 * OSM Turn Angles – map script (runs in the page's own "MAIN" world).
 *
 * WHAT IT DOES
 *   For the road selected in the OpenStreetMap editor iD, it measures the angle to every
 *   road that continues at its junctions and says what a router would call the turn:
 *   straight on, slight left/right, left/right, (sharp left/right,) U-turn. The result is
 *   drawn as a coloured circle on each continuing road and listed in a panel.
 *
 *   Routers differ in two things: the limits between the turns (table in settings.js)
 *   and how far along a road they look to find its direction (measureXxx below). Both
 *   are reproduced. The standard is always listed; a router can be chosen in addition.
 *
 *   The extension only displays. It NEVER changes, saves or uploads anything.
 *
 * WHERE THE DATA COMES FROM
 *   iD attaches its data to its SVG elements (d3 data binding), readable as `__data__`:
 *   the way (id, tags, node ids) on each drawn line, node coordinates on the invisible
 *   hover targets of each line segment and on the drawn vertices. Only scripts in the
 *   page's own world see that property, hence `world: "MAIN"`. Only roads near the
 *   visible map are known; a measurement cut short by that is marked with "≈".
 *
 * SETTINGS
 *   bridge.js forwards them from chrome.storage with window.postMessage. They are
 *   checked here, as any page script could send such a message.
 */
(() => {
  'use strict';

  // ===========================================================================
  // Types (JSDoc, checked with `tsc --checkJs`)
  // ===========================================================================

  /** @typedef {Record<string, string>} Tags */
  /** @typedef {[number, number]} Point  [longitude, latitude] in degrees (or [x, y] on screen). */
  /** @typedef {{ id: string, tags: Tags, nodes: string[] }} Way */
  /** @typedef {{ way: Way, index: number, step: 1 | -1 }} Arm  A road leaving a node: position in the way and direction. */
  /** @typedef {Map<string, Arm[]>} Network  Arms per node id. */
  /** @typedef {{ points: Point[], cut: boolean }} Course  cut: ended because the next node is not loaded. */
  /** @typedef {'straight'|'slight_left'|'slight_right'|'left'|'right'|'sharp_left'|'sharp_right'|'uturn'} Turn */
  /** @typedef {'standard'|'osrm'|'graphhopper'|'valhalla'|'osmand'} EngineId */
  /** @typedef {{ angle: number, turn: Turn, near: boolean, cut: boolean }} Result
   *   angle: deviation from straight on, -180 … 180, positive = right. near: close to a limit. */
  /** @typedef {{ bearing: number, cut: boolean }} Measured  Bearing from the node along the arm, 0 = north, clockwise. */
  /** @typedef {{ node: string, incoming: Arm, outgoing: Arm[] }} Junction */
  /** @typedef {{ tags: Tags, members: Array<{ id: string, role?: string }> }} Relation */
  /** @typedef {'oneway'|'access'|'restriction'} Block  Why a car may not go there. */
  /** @typedef {{ enabled: boolean, engine: EngineId, names: boolean, paths: boolean, panel: boolean, lang: 'de'|'en' }} Settings */

  // ===========================================================================
  // Language
  // ===========================================================================

  const TEXT = {
    de: {
      title: 'Abbiegewinkel', drag: 'Ziehen zum Verschieben', collapse: 'Einklappen', expand: 'Ausklappen',
      select: 'Eine Straße auswählen.', one: 'Nur eine Straße auswählen.', noRoad: 'Keine Straße (Fuß- und Radwege: im Popup einschalten).',
      zoom: 'Weiter hineinzoomen.', none: 'Keine Kreuzung im Bild.',
      reverse: 'Fahrtrichtung an Kreuzungen im Verlauf umkehren', blocks: { oneway: 'Einbahnstraße', access: 'Zufahrt gesperrt', restriction: 'Abbiegeverbot' }, noRelations: 'Abbiegeverbote noch nicht lesbar (Karte kurz bewegen).', cut: 'Straße nur teilweise geladen, Winkel ungenau',
      legend: 'Legende', showLegend: 'Legende ein- und ausblenden', limitsOf: 'Bereiche von', sameWay: 'nur gleicher Weg',
      pairs: ['geradeaus', 'leicht', 'links / rechts', 'scharf', 'wenden'],
      nearText: 'Höchstens 0,5° von einer Grenze entfernt: Richtung unsicher, der Pfeil zeigt die gemessene.',
      fadedText: 'Halbtransparent: mit dem Auto nicht erlaubt, also fürs Routing nicht gültig. Nur zur Information; der Grund steht in der Liste (Einbahnstraße, gesperrte Zufahrt wie access=no oder private, Abbiegeverbot).',
      letterText: 'Kreuzung, wie in der Liste oben.',
      differsText: 'Gelbe Schrift: Der gewählte Router urteilt anders als der Standard.',
      cutText: 'Straße nur teilweise geladen, Winkel ungenau.',
      osmandText: 'OsmAnd sagt „leicht“ nur an Gabelungen an, sonst bis 45° geradeaus.',
      limitsText: 'Nicht ausgewertet: zeitlich begrenzte Verbote (:conditional) und Abbiegeverbote über einen Zwischenweg (via = Weg).',
      turns: {
        straight: 'geradeaus', slight_left: 'leicht links', slight_right: 'leicht rechts', left: 'links', right: 'rechts',
        sharp_left: 'scharf links', sharp_right: 'scharf rechts', uturn: 'wenden',
      },
    },
    en: {
      title: 'Turn angles', drag: 'Drag to move', collapse: 'Collapse', expand: 'Expand',
      select: 'Select a road.', one: 'Select only one road.', noRoad: 'Not a road (footways and cycleways: switch on in the popup).',
      zoom: 'Zoom in further.', none: 'No junction in view.',
      reverse: 'Reverse the direction of travel at junctions along the way', blocks: { oneway: 'one-way street', access: 'no access', restriction: 'turn restriction' }, noRelations: 'Turn restrictions not readable yet (move the map a little).', cut: 'Road only partly loaded, angle inexact',
      legend: 'Legend', showLegend: 'Show or hide the legend', limitsOf: 'Ranges of', sameWay: 'same way only',
      pairs: ['straight on', 'slight', 'left / right', 'sharp', 'U-turn'],
      nearText: 'Within 0.5° of a limit: turn uncertain, the arrow shows the measured one.',
      fadedText: 'Half transparent: not allowed for cars, so not valid for routing. For information only; the list gives the reason (one-way street, no access such as access=no or private, turn restriction).',
      letterText: 'Junction, as in the list above.',
      differsText: 'Yellow text: the chosen router disagrees with the standard.',
      cutText: 'Road only partly loaded, angle inexact.',
      osmandText: 'OsmAnd announces “slight” only at forks, otherwise straight on up to 45°.',
      limitsText: 'Not evaluated: time-limited bans (:conditional) and turn restrictions via another way (via = way).',
      turns: {
        straight: 'straight on', slight_left: 'slight left', slight_right: 'slight right', left: 'left', right: 'right',
        sharp_left: 'sharp left', sharp_right: 'sharp right', uturn: 'U-turn',
      },
    },
  };

  /** Symbol, circle colour and text colour per turn: left green, right blue, the further the darker. @type {Record<Turn, readonly [string, string, string]>} */
  const LOOK = {
    straight: ['↑', '#ffffff', '#000000'],
    slight_left: ['↖', '#a6f08a', '#000000'],
    left: ['←', '#3cb80a', '#000000'],
    sharp_left: ['↙', '#1f6b06', '#ffffff'],
    slight_right: ['↗', '#9cc9ff', '#000000'],
    right: ['→', '#3f8cff', '#000000'],
    sharp_right: ['↘', '#1746a0', '#ffffff'],
    uturn: ['↶', '#6a3df0', '#ffffff'],
  };
  /** Circle close to a limit. */
  const NEAR_COLOR = '#ffe23d';
  /** Degrees from a limit that count as close: a tiny shift of a node could change the turn. */
  const NEAR = 0.5;

  // ===========================================================================
  // Settings and router table
  // ===========================================================================

  /** Limits per router, same as in settings.js; replaced by the table bridge.js sends. @type {Array<{ id: EngineId, label: string, limits: number[] }>} */
  let engines = [
    { id: 'standard', label: 'Standard', limits: [11, 45, 160, 160] },
    { id: 'osrm', label: 'OSRM', limits: [20, 40, 120, 179.9999] },
    { id: 'graphhopper', label: 'GraphHopper', limits: [11.46, 45.84, 103.13, 180] },
    { id: 'valhalla', label: 'Valhalla', limits: [10, 44, 135, 159] },
    { id: 'osmand', label: 'OsmAnd', limits: [5, 45, 120, 150] },
  ];
  const ENGINE_IDS = engines.map((e) => e.id);
  const engineOf = (/** @type {EngineId} */ id) => engines.find((e) => e.id === id) ?? engines[0];

  /** Takes over the table from the settings message if it is complete. @param {unknown} input */
  function setTables(input) {
    const rows = /** @type {any} */ (input)?.engines;
    if (!Array.isArray(rows)) return;
    const clean = ENGINE_IDS.map((id) => rows.find((r) => r?.id === id))
      .filter((r) => r && typeof r.label === 'string' && Array.isArray(r.limits) && r.limits.length === 4 && r.limits.every(Number.isFinite));
    if (clean.length === ENGINE_IDS.length) engines = clean.map((r) => ({ id: r.id, label: r.label.slice(0, 30), limits: r.limits }));
  }

  /** Same check as otaCleanSettings in settings.js, for the page world. @param {unknown} input @returns {Settings} */
  function checkSettings(input) {
    const s = /** @type {any} */ (input && typeof input === 'object' ? input : {});
    const bool = (/** @type {string} */ key, /** @type {boolean} */ fallback) => (typeof s[key] === 'boolean' ? s[key] : fallback);
    return {
      enabled: bool('enabled', true),
      engine: ENGINE_IDS.includes(s.engine) ? s.engine : 'standard',
      names: bool('names', false),
      paths: bool('paths', false),
      panel: bool('panel', true),
      lang: s.lang === 'en' ? 'en' : 'de',
    };
  }

  // ===========================================================================
  // Geometry on longitude/latitude
  // ===========================================================================

  const RAD = Math.PI / 180;
  const EARTH = 6371008;

  /** Difference b − a in metres [east, north]; exact enough for the few hundred metres used here. @param {Point} a @param {Point} b @returns {Point} */
  const metres = (a, b) => [(b[0] - a[0]) * RAD * EARTH * Math.cos(((a[1] + b[1]) / 2) * RAD), (b[1] - a[1]) * RAD * EARTH];
  /** @param {Point} a @param {Point} b */
  const distance = (a, b) => Math.hypot(...metres(a, b));
  /** 0 = north, clockwise. @param {Point} a @param {Point} b */
  const bearing = (a, b) => { const [x, y] = metres(a, b); return (Math.atan2(x, y) / RAD + 360) % 360; };
  /** @param {Point} a @param {Point} b @param {number} t @returns {Point} */
  const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  /** Angle in -180 < x ≤ 180. @param {number} a */
  const signed = (a) => { const x = ((a % 360) + 360) % 360; return x > 180 ? x - 360 : x; };
  /** @param {Point[]} points */
  const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0);

  /** Point at `dist` metres along the line; its last point if the line is shorter. @param {Point[]} points @param {number} dist @returns {Point} */
  function pointAt(points, dist) {
    let left = dist;
    for (let i = 1; i < points.length; i++) {
      const d = distance(points[i - 1], points[i]);
      if (d > 0 && d >= left) return between(points[i - 1], points[i], left / d);
      left -= d;
    }
    return points[points.length - 1];
  }

  /** Nearest point to p on the segment a–b, computed in degrees as OSRM does. @param {Point} a @param {Point} b @param {Point} p */
  function project(a, b, p) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
    if (!len) return a;
    return between(a, b, Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)));
  }

  /** Greatest distance of the points from the segment a–b, in metres. @param {Point[]} points @param {Point} a @param {Point} b */
  const maxDeviation = (points, a, b) => points.reduce((max, p) => Math.max(max, distance(project(a, b, p), p)), 0);

  // ===========================================================================
  // Road network around the selection
  // ===========================================================================

  const ROADS = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
    'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service', 'road', 'track', 'busway']);
  const PATHS = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'steps', 'bridleway', 'corridor']);

  const isRoundabout = (/** @type {Tags} */ tags) => tags.junction === 'roundabout' || tags.junction === 'circular';

  /** One-way for cars: 1 along the way, -1 against it, 0 both. @param {Tags} tags @returns {0 | 1 | -1} */
  function onewayOf(tags) {
    const v = tags.oneway;
    if (v === 'yes' || v === '1' || v === 'true') return 1;
    if (v === '-1' || v === 'reverse') return -1;
    if (v === 'no' || v === '0' || v === 'false') return 0;
    return isRoundabout(tags) || tags.highway === 'motorway' || tags.highway === 'motorway_link' ? 1 : 0;
  }

  /** @param {Way[]} ways @returns {Network} */
  function networkOf(ways) {
    /** @type {Network} */
    const net = new Map();
    for (const way of ways) {
      way.nodes.forEach((node, index) => {
        let arms = net.get(node);
        if (!arms) net.set(node, arms = []);
        if (index > 0) arms.push({ way, index, step: -1 });
        if (index < way.nodes.length - 1) arms.push({ way, index, step: 1 });
      });
    }
    return net;
  }

  const same = (/** @type {Arm} */ a, /** @type {Arm} */ b) => a.way.id === b.way.id && a.index === b.index && a.step === b.step;

  /** Ways a router joins into one edge where nothing else meets. @param {Tags} a @param {Tags} b */
  const alike = (a, b) => ['highway', 'name', 'ref', 'oneway', 'junction', 'lanes'].every((k) => a[k] === b[k]);

  /** Further than any router looks. */
  const MAX_COURSE = 300;

  /**
   * The line of a road from a node to the next junction.
   * @param {Arm} arm
   * @param {Network} net
   * @param {Map<string, Point>} locs
   * @param {'never'|'alike'|'always'} join  Go on into the next way where a way ends without a junction.
   * @returns {Course}
   */
  function courseOf(arm, net, locs, join) {
    let { way, index, step } = arm;
    const first = locs.get(way.nodes[index]);
    if (!first) return { points: [], cut: true };
    const points = [first];
    let length = 0;
    while (length < MAX_COURSE) {
      index += step;
      const node = way.nodes[index];
      const loc = locs.get(node);
      if (!loc) return { points, cut: true };
      const last = points[points.length - 1];
      // Nodes on the same spot have no direction.
      if (loc[0] !== last[0] || loc[1] !== last[1]) { length += distance(last, loc); points.push(loc); }
      const arms = net.get(node) ?? [];
      if (arms.length !== 2) break;
      if (index + step >= 0 && index + step < way.nodes.length) continue;
      const here = { way, index, step: /** @type {1 | -1} */ (-step) };
      const next = arms.find((a) => !same(a, here));
      if (join === 'never' || !next || next.way.id === way.id || (join === 'alike' && !alike(next.way.tags, way.tags))) break;
      ({ way, index, step } = next);
    }
    return { points, cut: false };
  }

  /**
   * The junctions of a way, each with the road one comes from and all continuing roads.
   * At its ends one leaves the way; at junctions along it one travels in its direction
   * (or against it with `reverse`). One-way roads are only left in their direction.
   * @param {Way} way
   * @param {Network} net
   * @param {boolean} reverse
   * @returns {Junction[]}
   */
  function junctionsOf(way, net, reverse) {
    const last = way.nodes.length - 1;
    const closed = last > 0 && way.nodes[0] === way.nodes[last];
    const oneway = onewayOf(way.tags);
    /** @type {Junction[]} */
    const list = [];
    way.nodes.forEach((node, index) => {
      const arms = net.get(node) ?? [];
      const isEnd = !closed && (index === 0 || index === last);
      if ((closed && index === 0) || arms.length < (isEnd ? 2 : 3)) return;
      /** Direction of travel along the way at this node. */
      const travel = isEnd ? (index === 0 ? -1 : 1) : oneway || (reverse ? -1 : 1);
      if (isEnd && oneway === -travel) return;
      const at = closed && index === last && travel === -1 ? 0 : index;
      const incoming = { way, index: at, step: /** @type {1 | -1} */ (-travel) };
      list.push({ node, incoming, outgoing: arms.filter((a) => !same(a, incoming)) });
    });
    return list;
  }

  /** Values that keep cars out. Others such as destination or customers allow it for some trips. */
  const NO_ACCESS = new Set(['no', 'private', 'agricultural', 'forestry', 'emergency', 'emergency_vehicle', 'military', 'official', 'restricted',
    'psv', 'bus', 'taxi', 'foot']);

  /** May a car use the way in this direction? The most specific key decides, as in the routers. @param {Tags} tags @param {1 | -1} step */
  function carAccess(tags, step) {
    const direction = step === 1 ? 'forward' : 'backward';
    for (const key of ['motorcar', 'motor_vehicle', 'vehicle', 'access']) {
      const value = tags[`${key}:${direction}`] ?? tags[key];
      if (value) return !value.split(';').every((v) => NO_ACCESS.has(v.trim()));
    }
    return tags.highway !== 'busway';
  }

  /** The turn a relation forbids or prescribes for cars, e.g. "no_left_turn"; '' = none. @param {Tags} tags */
  function carRestriction(tags) {
    if (!/^restriction(:(motorcar|motor_vehicle|vehicle))?$/.test(tags.type || '')) return '';
    if ((tags.except || '').split(';').some((v) => ['motorcar', 'motor_vehicle', 'vehicle'].includes(v.trim()))) return '';
    return tags['restriction:motorcar'] ?? tags['restriction:motor_vehicle'] ?? tags['restriction:vehicle'] ?? tags.restriction ?? '';
  }

  /**
   * Do turn restrictions with this node as "via" forbid the turn? A no_… relation forbids
   * its "to" ways, an only_… relation all others.
   * @param {Relation[]} relations  Relations of the way one comes from.
   * @param {string} from @param {string} node @param {string} to
   */
  function isRestricted(relations, from, node, to) {
    let only = false, named = false;
    for (const { tags, members } of relations) {
      const value = carRestriction(tags);
      const has = (/** @type {string} */ role, /** @type {string} */ id) => members.some((m) => m.role === role && m.id === id);
      if (!value || !has('from', from) || !has('via', node)) continue;
      // Straight on along the same way is no U-turn.
      if (value.startsWith('no_') && has('to', to) && !(value === 'no_u_turn' && from === to)) return true;
      if (value.startsWith('only_')) { only = true; named ||= has('to', to); }
    }
    return only && !named;
  }

  /**
   * Why a turn is not valid for routing, null = allowed. Checked for cars; where a path is
   * involved only what also keeps pedestrians and cyclists out.
   * @param {Arm} from @param {Arm} to @param {Relation[]} relations
   * @returns {Block | null}
   */
  function blockOf(from, to, relations) {
    const tags = to.way.tags;
    const onPath = PATHS.has(from.way.tags.highway), toPath = PATHS.has(tags.highway);
    if ((toPath || !onPath) && onewayOf(tags) === -to.step) return 'oneway';
    if (onPath || toPath) {
      const allowed = ['foot', 'bicycle'].some((key) => ['yes', 'designated', 'permissive'].includes(tags[key]));
      return ['no', 'private'].includes(tags.access) && !allowed ? 'access' : null;
    }
    if (!carAccess(tags, to.step)) return 'access';
    return isRestricted(relations, from.way.id, from.way.nodes[from.index], to.way.id) ? 'restriction' : null;
  }

  // ===========================================================================
  // Direction of a road at a junction, as each router measures it
  // ===========================================================================

  /**
   * roads: the ways shown; all: paths too; osrm: the ways OSRM's car profile keeps.
   * @typedef {{ roads: Network, all: Network, osrm: Network, locs: Map<string, Point> }} Data
   */

  /** @param {Way[]} ways  All ways with a known highway value. @param {boolean} withPaths @param {Map<string, Point>} locs @returns {Data} */
  function dataOf(ways, withPaths, locs) {
    return {
      roads: networkOf(ways.filter((w) => withPaths || ROADS.has(w.tags.highway))),
      all: networkOf(ways),
      osrm: networkOf(ways.filter((w) => inOsrm(w.tags))),
      locs,
    };
  }

  const OSRM_ALLOWED = new Set(['yes', 'motorcar', 'motor_vehicle', 'vehicle', 'permissive', 'designated', 'hov']);
  const OSRM_DENIED = new Set(['no', 'agricultural', 'forestry', 'emergency', 'psv', 'taxi', 'share_taxi', 'minibus', 'bus', 'foot',
    'emergency_vehicle', 'restricted', 'military', 'official']);

  /**
   * Is the way part of OSRM's network (profiles/car.lua)? Others are dropped on import, so
   * for OSRM there is no junction where only such a way joins, and the road runs on.
   * @param {Tags} tags
   */
  function inOsrm(tags) {
    const access = tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access ?? '';
    if (OSRM_DENIED.has(access) || tags.service === 'emergency_access') return false;
    if (tags.highway === 'service' && access === 'private') return false;
    const hasSpeed = ROADS.has(tags.highway) && !['track', 'road', 'busway'].includes(tags.highway);
    return hasSpeed || OSRM_ALLOWED.has(access);
  }

  /**
   * Standard: the direction at the junction itself, to the next point of the road. Points
   * closer than 3 m are skipped, they are mostly mapping details.
   * @param {Arm} arm @param {Data} data @returns {Measured | null}
   */
  function measureStandard(arm, data) {
    const { points, cut } = courseOf(arm, data.roads, data.locs, 'always');
    if (points.length < 2) return null;
    const target = points.find((p) => distance(points[0], p) >= 3);
    return { bearing: bearing(points[0], target ?? points[points.length - 1]), cut: cut && !target };
  }

  /** Douglas-Peucker. @param {Point[]} points @param {number} tolerance @returns {Point[]} */
  function simplify(points, tolerance) {
    if (points.length < 3) return points;
    const first = points[0], last = points[points.length - 1];
    let max = 0, at = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = distance(project(first, last, points[i]), points[i]);
      if (d > max) { max = d; at = i; }
    }
    if (max <= tolerance) return [first, last];
    return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
  }

  /**
   * GraphHopper: the next point of the road (InstructionsHelper.getPointForOrientationCalculation),
   * after the import has simplified its line with 0.5 m tolerance (OSMReaderConfig).
   * @param {Arm} arm @param {Data} data @returns {Measured | null}
   */
  function measureGraphhopper(arm, data) {
    const { points, cut } = courseOf(arm, data.roads, data.locs, 'never');
    if (points.length < 2) return null;
    return { bearing: bearing(points[0], simplify(points, 0.5)[1]), cut };
  }

  /**
   * Valhalla: point 15 m along the road, 24 m on motorways and trunk roads, 21 m on
   * primary to tertiary, half of it on paths (graphconstants.h, GetOffsetForHeading);
   * whole degrees (triplegbuilder.cc, SetHeadings).
   * @param {Arm} arm @param {Data} data @returns {Measured | null}
   */
  function measureValhalla(arm, data) {
    const { points, cut } = courseOf(arm, data.all, data.locs, 'never');
    if (points.length < 2) return null;
    const highway = (arm.way.tags.highway || '').replace('_link', '');
    const offset = PATHS.has(highway) ? 7.5 : highway === 'motorway' || highway === 'trunk' ? 24 : ['primary', 'secondary', 'tertiary'].includes(highway) ? 21 : 15;
    return { bearing: Math.round(bearing(points[0], pointAt(points, offset))) % 360, cut: cut && lengthOf(points) < offset };
  }

  /**
   * OsmAnd: the first point of the way 10 m ahead, also past other junctions but not into the
   * next way (RouteDataObject.directionRoute). It adds up the distances of all points from
   * the node, not from point to point; followed here as it is.
   * @param {Arm} arm @param {Data} data @returns {Measured | null}
   */
  function measureOsmand({ way, index, step }, data) {
    const node = data.locs.get(way.nodes[index]);
    if (!node) return null;
    /** @type {Point | null} */
    let target = null;
    for (let i = index + step, total = 0; i >= 0 && i < way.nodes.length && total < 10; i += step) {
      const loc = data.locs.get(way.nodes[i]);
      if (!loc) return target && { bearing: bearing(node, target), cut: true };
      target = loc;
      total += distance(node, loc);
    }
    return target && distance(node, target) > 0 ? { bearing: bearing(node, target), cut: false } : null;
  }

  // --- OSRM: src/extractor/intersection/coordinate_extractor.cpp, followed step by step ---

  const LANE = 3.25;

  /** Lane count as in profiles/lib/guidance.lua. @param {Tags} tags */
  function osrmLanes(tags) {
    const n = (/** @type {string} */ key) => (/^\d+$/.test(tags[key] || '') ? Number(tags[key]) : 0);
    return n('lanes') || n('lanes:forward') + n('lanes:backward');
  }

  /**
   * TrimCoordinatesToLength with a length cache. As in OSRM the cache holds the length of
   * each single segment, so the line is only cut where one segment alone is long enough.
   * @param {Point[]} points @param {number} wanted @param {number[]} cache @returns {Point[]}
   */
  function osrmTrim(points, wanted, cache) {
    if (cache[cache.length - 1] < wanted) {
      const out = points.slice(0, cache.length);
      const n = out.length, d = distance(out[n - 2], out[n - 1]);
      if (d > 0) out[n - 1] = between(out[n - 2], out[n - 1], Math.min(1, cache[cache.length - 1] / d));
      return out;
    }
    let before = 0;
    for (let i = 1; i < points.length; i++) {
      const next = cache[i];
      if (next >= wanted) {
        const t = next > before ? Math.max(0, Math.min(1, (wanted - before) / (next - before))) : 1;
        return [...points.slice(0, i), between(points[i - 1], points[i], t)];
      }
      before = next;
    }
    return points;
  }

  /** Moves the direction base → head to the node (GetCorrectedCoordinate). @param {Point} node @param {Point} base @param {Point} head @returns {Point} */
  function osrmCorrect(node, base, head) {
    if (distance(base, head) < 2) return head;
    return [head[0] - 0.9 * (base[0] - node[0]), head[1] - 0.9 * (base[1] - node[1])];
  }

  /** Regression line through samples every metre, up to 40 m. @param {Point[]} points @returns {[Point, Point]} */
  function osrmRegression(points) {
    const total = Math.min(40, lengthOf(points));
    const samples = Array.from({ length: Math.floor(total) + 1 }, (_, i) => pointAt(points, i));
    const front = points[0], back = points[points.length - 1];
    if (samples.length < 2) return [front, back];
    const range = (/** @type {0|1} */ k) => Math.max(...samples.map((p) => p[k])) - Math.min(...samples.map((p) => p[k]));
    // Steep lines are computed with the axes swapped.
    const u = range(1) > 2 * range(0) ? 1 : 0, v = u ? 0 : 1;
    const mean = (/** @type {0|1} */ k) => samples.reduce((sum, p) => sum + p[k], 0) / samples.length;
    const mu = mean(u), mv = mean(v);
    const slope = samples.reduce((sum, p) => sum + (p[u] - mu) * (p[v] - mv), 0) / samples.reduce((sum, p) => sum + (p[u] - mu) ** 2, 0);
    const at = (/** @type {number} */ x) => /** @type {Point} */ (u ? [mv + slope * (x - mu), x] : [x, mv + slope * (x - mu)]);
    const a = at(mu - 0.01), b = at(mu + 0.01);
    return [project(a, b, front), project(a, b, back)];
  }

  /** IsDirectOffset: the first bit only leads from the middle of the road to the lane. @param {Point[]} points @param {number} straightIndex @param {number} straightLength @param {number} total @param {number[]} segments @param {number} lanes */
  function osrmIsOffset(points, straightIndex, straightLength, total, segments, lanes) {
    const from = Math.max(1, straightIndex);
    if (from + 1 >= points.length) return false;
    const offset = segments.slice(0, from + 1).reduce((a, b) => a + b, 0);
    if (offset - 0.5 * Math.floor(lanes) * LANE >= LANE || total < 16) return false;
    if (total - Math.max(straightLength, segments[1]) < 0.1 * total) return false;
    const long = segments.findIndex((d, i) => i >= from && d >= 30);
    const end = Math.min(points.length, (long < 0 ? segments.length : long) + 1);
    return maxDeviation(points.slice(from, end), points[from], points[end - 1]) < 0.5 * LANE;
  }

  /** IsCurve: the road bends evenly to one side. @param {Point[]} points @param {number[]} segments @param {number} total @param {number} width */
  function osrmIsCurve(points, segments, total, width) {
    const n = points.length, front = points[0], back = points[n - 1];
    if (Math.abs(signed(bearing(points[n - 2], back) - bearing(front, points[1]))) <= 20) return false;
    const ccw = (/** @type {Point} */ p) => (back[0] - front[0]) * (p[1] - front[1]) - (back[1] - front[1]) * (p[0] - front[0]) > 0;
    if (points.slice(2, -1).some((p) => ccw(p) !== ccw(points[1]))) return false;
    // The distance from the line front–back grows up to one point, then shrinks.
    const away = points.map((p) => distance(project(front, back, p), p));
    let top = 1;
    while (top + 1 < n && away[top + 1] >= away[top]) top++;
    for (let i = top + 2; i < n; i++) if (away[i] > away[i - 1]) return false;
    const toTop = segments.slice(0, top + 1).reduce((a, b) => a + b, 0);
    if ((toTop <= 0.35 * total || away[top] < Math.max(0.3 * width, 0.5 * LANE)) && total > 10) return false;
    // No long straight part, no change of direction.
    const bends = points.slice(2).map((p, i) => signed(bearing(points[i + 1], p) - bearing(points[i], points[i + 1])));
    let straight = Math.max(0, segments[1] - width), wasStraight = false;
    for (let i = 1; i < bends.length; i++) {
      const before = bends[i - 1], now = bends[i];
      if (Math.abs(before) > 25 && Math.abs(now) > 25 && before > 0 !== now > 0) return false;
      const isStraight = Math.abs(now) < 5;
      const next = segments[i + 1];
      if (isStraight) {
        straight += next;
        if (wasStraight && straight > 0.3 * total) return false;
      } else if (straight > 0.3 * total) return false;
      else straight = next;
      wasStraight = isStraight;
    }
    return total > 2 * width;
  }

  /** The point OSRM aims at (ExtractRepresentativeCoordinate). @param {Point[]} line @param {Tags} tags @param {number} lanesHere  Most lanes of any road at the junction, 0 = unknown. @returns {Point} */
  function osrmTarget(line, tags, lanesHere) {
    const node = line[0], highway = tags.highway || '';
    if (line.length <= 2) return line[line.length - 1];
    if (isRoundabout(tags)) return pointAt(line, 2);
    // Service roads, tracks and paths ("may_be_ignored"): simply 10 m.
    if (!ROADS.has(highway) || highway === 'service' || highway === 'track' || highway === 'road' || highway === 'busway') return pointAt(line, 10);

    const lanes = (/^(motorway|trunk)/.test(highway) ? 2.5 : highway === 'primary' ? 1.5 : 1) * (lanesHere || 2);
    const width = lanes * LANE;
    if (distance(line[0], line[1]) > width + 10) return line[1];

    const ahead = 40 + width;
    let segments = [0];
    for (let i = 1, sum = 0; i < line.length && sum < ahead; i++) { const d = distance(line[i - 1], line[i]); sum += d; segments.push(d); }
    let points = osrmTrim(line, ahead, segments);
    segments[segments.length - 1] = Math.min(segments[segments.length - 1], ahead);
    const total = segments.reduce((a, b) => a + b, 0);
    const back = points[points.length - 1];
    if (points.length === 2 || total <= 2) return back;
    if (maxDeviation(points, node, back) < 0.5 * LANE) return distance(node, back) < 0.01 ? pointAt(points, 2) : back;

    let index = 2, straight = segments[1];
    for (; index < points.length; index++) {
      if (maxDeviation(points.slice(0, index), node, points[index]) >= 0.25 * LANE) break;
      straight += segments[index];
    }
    if (straight >= width + 10) return pointAt(points, 5);

    const line1 = osrmRegression(points);
    if (maxDeviation(points, ...line1) < 0.35 * LANE) return osrmCorrect(node, project(...line1, node), project(...line1, back));

    if (osrmIsOffset(points, index - 1, straight, total, segments, lanes)) {
      const at = Math.max(1, index - 1);
      return osrmCorrect(node, points[at], points[at + 1]);
    }
    if (osrmIsCurve(points, segments, total, width)) {
      points = osrmTrim(points, 6, segments);
      segments = segments.slice(0, points.length);
      segments[segments.length - 1] = distance(points[points.length - 2], points[points.length - 1]);
      const head = points[points.length - 1];
      points = osrmTrim(points, 4, segments);
      return osrmCorrect(node, points[points.length - 1], head);
    }

    const skip = 0.8 * width;
    if (total >= skip + 2 && lengthOf(points) > 0.8 * skip) {
      const rest = [pointAt(points, 0.8 * skip)];
      for (let i = 1, sum = 0; i < points.length; i++) { sum += distance(points[i - 1], points[i]); if (sum > 0.8 * skip) rest.push(points[i]); }
      const line2 = osrmRegression(rest);
      if (maxDeviation(rest, ...line2) < 0.5 * LANE) return osrmCorrect(node, ...line2);
    }
    return pointAt(points, 10);
  }

  /** @param {Arm} arm @param {Data} data @returns {Measured | null} */
  function measureOsrm(arm, data) {
    const net = inOsrm(arm.way.tags) ? data.osrm : data.roads;
    const { points, cut } = courseOf(arm, net, data.locs, 'alike');
    if (points.length < 2) return null;
    const arms = data.osrm.get(arm.way.nodes[arm.index]) ?? [];
    // Where only two roads meet: the first point more than 1 m away (GetCoordinateCloseToTurn).
    const target = arms.length <= 2
      ? points.find((p) => distance(points[0], p) > 1) ?? points[points.length - 1]
      : osrmTarget(points, arm.way.tags, Math.max(...arms.map((a) => osrmLanes(a.way.tags))));
    return { bearing: bearing(points[0], target), cut: cut && lengthOf(points) < 60 };
  }

  /** @type {Record<EngineId, (arm: Arm, data: Data) => Measured | null>} */
  const MEASURE = { standard: measureStandard, osrm: measureOsrm, graphhopper: measureGraphhopper, valhalla: measureValhalla, osmand: measureOsmand };

  // ===========================================================================
  // From angle to turn
  // ===========================================================================

  /** @param {EngineId} id @param {number} angle  Deviation from straight on, positive = right. @returns {Turn} */
  function turnOf(id, angle) {
    const [straight, slight, turn, sharp] = engineOf(id).limits;
    const size = Math.abs(angle), side = angle < 0 ? 'left' : 'right';
    if (size <= straight) return 'straight';
    if (size <= slight) return `slight_${side}`;
    if (size <= turn) return side;
    return size <= sharp ? `sharp_${side}` : 'uturn';
  }

  /** Close to a limit between two turns? Limits at 180° separate nothing. @param {EngineId} id @param {number} angle */
  const isNear = (id, angle) => engineOf(id).limits.some((limit) => {
    // Valhalla has whole degrees: between 44 and 45 the limit lies at 44.5.
    const border = id === 'valhalla' ? limit + 0.5 : limit;
    return limit < 179 && Math.abs(Math.abs(angle) - border) <= NEAR;
  });

  /** What the router makes of the way from one arm into another. @param {EngineId} id @param {Arm} from @param {Arm} to @param {Data} data @returns {Result | null} */
  function evaluate(id, from, to, data) {
    const a = MEASURE[id](from, data), b = MEASURE[id](to, data);
    if (!a || !b) return null;
    const angle = signed(b.bearing - a.bearing - 180);
    return { angle, turn: turnOf(id, angle), near: isNear(id, angle), cut: a.cut || b.cut };
  }

  /**
   * The ranges of a router for the legend, from straight on to U-turn: [turns, from, to].
   * Without a "sharp" of its own that row is left out. `to` is null where no angle makes
   * the turn (GraphHopper's U-turn).
   * @param {EngineId} id
   * @returns {Array<{ turns: Turn[], pair: number, from: number, to: number | null }>}
   */
  function rangesOf(id) {
    const [straight, slight, turn, sharp] = engineOf(id).limits;
    /** @type {ReturnType<typeof rangesOf>} */
    const rows = [
      { turns: ['straight'], pair: 0, from: 0, to: straight },
      { turns: ['slight_left', 'slight_right'], pair: 1, from: straight, to: slight },
      { turns: ['left', 'right'], pair: 2, from: slight, to: turn },
    ];
    if (sharp > turn) rows.push({ turns: ['sharp_left', 'sharp_right'], pair: 3, from: turn, to: Math.min(180, Math.round(sharp * 100) / 100) });
    rows.push({ turns: ['uturn'], pair: 4, from: Math.round(sharp * 100) / 100, to: sharp >= 180 ? null : 180 });
    return rows;
  }

  // ===========================================================================
  // Everything above is pure and tested with Node (dev/test.js)
  // ===========================================================================

  if (typeof module !== 'undefined') {
    module.exports = {
      setTables, checkSettings, distance, bearing, signed, pointAt, simplify, onewayOf, networkOf, dataOf, inOsrm, courseOf, junctionsOf, carAccess, isRestricted, blockOf,
      osrmTarget, osrmRegression, turnOf, isNear, rangesOf, evaluate, MEASURE, TEXT, LOOK, getEngines: () => engines,
    };
    return;
  }

  // ===========================================================================
  // Page: only in the iD editor, only once
  // ===========================================================================

  if (!/^\/(id|edit)(\/|$)/.test(location.pathname)) return;
  const win = /** @type {Window & { __otaLoaded?: boolean }} */ (window);
  if (win.__otaLoaded) return;
  win.__otaLoaded = true;

  let settings = checkSettings(null);
  let started = false;
  const text = () => TEXT[settings.lang];

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object' || msg.__ota !== 'settings') return;
    settings = checkSettings(msg.settings);
    setTables(msg.tables);
    if (started) scheduleRedraw();
  });

  // iD is a single-page app: start once its map layer exists.
  const waitForMap = setInterval(() => {
    if (document.querySelector('.layer-osm')) { clearInterval(waitForMap); start(); }
  }, 1000);

  // ===========================================================================
  // Reading iD's map
  // ===========================================================================

  /** Ways with a drawn line; tunnels are in .covered, not in .lines. */
  const LINES = '.main-map .layer-osm.lines path.way.line.stroke, .main-map .layer-osm.covered path.way.line.stroke';

  function readMap() {
    /** @type {Map<string, Way>} */
    const ways = new Map();
    /** @type {Map<string, Way>} */
    const selected = new Map();
    for (const path of document.querySelectorAll(LINES)) {
      const way = /** @type {any} */ (path).__data__;
      if (!way || typeof way.id !== 'string' || !way.tags || !Array.isArray(way.nodes)) continue;
      if (path.classList.contains('selected')) selected.set(way.id, way);
      if (ROADS.has(way.tags.highway) || PATHS.has(way.tags.highway)) ways.set(way.id, way);
    }
    return { ways, selected: [...selected.values()] };
  }

  /** Node coordinates from the hover targets of the line segments and from the vertices (also while one is dragged). */
  function readLocations() {
    /** @type {Map<string, Point>} */
    const locs = new Map();
    for (const path of document.querySelectorAll('.main-map .layer-touch.lines path.way')) {
      for (const node of /** @type {any} */ (path).__data__?.properties?.nodes ?? []) if (Array.isArray(node?.loc)) locs.set(node.id, node.loc);
    }
    for (const g of document.querySelectorAll('.main-map .layer-osm g.vertex')) {
      const node = /** @type {any} */ (g).__data__;
      if (Array.isArray(node?.loc)) locs.set(node.id, node.loc);
    }
    return locs;
  }

  /**
   * Longitude/latitude → position in iD's map layer. Taken from two drawn vertices far
   * apart, whose coordinates and screen positions are both known: unlike the URL this is
   * right at every moment, also while the map moves.
   * @returns {{ toLayer: (p: Point) => Point, pixelsPerMetre: number } | null}
   */
  function readProjection() {
    const mercator = (/** @type {number} */ lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
    /** @type {Array<{ x: number, y: number, lon: number, lat: number }>} */
    const refs = [];
    for (const g of document.querySelectorAll('.main-map .layer-osm g.vertex')) {
      const loc = /** @type {any} */ (g).__data__?.loc;
      const m = /translate\(\s*(-?[\d.]+(?:e-?\d+)?)[\s,]+(-?[\d.]+(?:e-?\d+)?)/.exec(g.getAttribute('transform') || '');
      if (Array.isArray(loc) && m) refs.push({ x: Number(m[1]), y: Number(m[2]), lon: loc[0], lat: loc[1] });
    }
    if (refs.length < 2) return null;
    const by = (/** @type {(r: typeof refs[0]) => number} */ f) => [refs.reduce((a, b) => (f(b) < f(a) ? b : a)), refs.reduce((a, b) => (f(b) > f(a) ? b : a))];
    const [a, b] = [by((r) => r.x + r.y), by((r) => r.x - r.y)].sort(([p, q], [r, s]) => Math.hypot(s.x - r.x, s.y - r.y) - Math.hypot(q.x - p.x, q.y - p.y))[0];
    const span = Math.hypot(b.lon - a.lon, mercator(b.lat) - mercator(a.lat));
    if (!span) return null;
    const scale = Math.hypot(b.x - a.x, b.y - a.y) / span;
    const my = mercator(a.lat);
    return {
      toLayer: ([lon, lat]) => [a.x + (lon - a.lon) * scale, a.y - (mercator(lat) - my) * scale],
      pixelsPerMetre: scale / (RAD * EARTH * Math.cos(a.lat * RAD)),
    };
  }

  // --- Relations: they are not drawn, so no element carries them. iD's graph has them,
  // including unsaved edits. iD asks the graph for geometry while drawing; a wrapper around
  // two of its reading methods notes which graph that was. It is only read, never changed.

  /** @type {any} */ let lastGraph = null;
  /** The graph of the latest drawing (iD also keeps graphs of earlier states). @type {any} */ let drawnGraph = null;

  /** @returns {boolean}  Done (or not possible). */
  function watchGraph() {
    const iD = /** @type {any} */ (window).iD;
    if (!iD) return false;
    const proto = iD.coreGraph?.prototype;
    for (const name of ['transient', 'childNodes']) {
      const original = proto?.[name];
      if (typeof original !== 'function') continue;
      proto[name] = function (/** @type {any[]} */ ...args) {
        lastGraph = this;
        return original.apply(this, args);
      };
    }
    return true;
  }
  const waitForGraph = setInterval(() => { if (watchGraph()) clearInterval(waitForGraph); }, 50);

  /** Relations the way belongs to; null = not readable. @param {Way} way @returns {Relation[] | null} */
  function relationsOf(way) {
    try {
      if (!drawnGraph?.hasEntity(way.id)) return null;
      return drawnGraph.parentRelations(way).filter((/** @type {any} */ r) => r?.tags && Array.isArray(r.members));
    } catch { return null; }
  }

  // ===========================================================================
  // Circles on the map
  // ===========================================================================
  // One <g> as last child of iD's OSM layer, above lines, vertices and road names (SVG has
  // no z-index, only the order counts) and without pointer events. Styles are set through element.style: openstreetmap.org's Content
  // Security Policy forbids style attributes, and iD's own CSS beats SVG attributes.

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const RADIUS = 14;
  /** Below about zoom 16 junctions are too small. */
  const MIN_SCALE = 0.6;

  /** @type {SVGGElement | null} */
  let layer = null;
  let redrawPending = false;
  let reverse = false;

  /** @param {string} name @param {Record<string, string | number>} attrs @param {Record<string, string>} [style] @param {string} [content] */
  function svg(name, attrs, style = {}, content = '') {
    const node = /** @type {SVGElement} */ (document.createElementNS(SVG_NS, name));
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    for (const [k, v] of Object.entries(style)) node.style.setProperty(k, v, 'important');
    if (content) node.textContent = content;
    return node;
  }

  function ensureLayer() {
    const host = document.querySelector('.main-map .data-layer.osm');
    if (!host) return null;
    if (!layer) layer = /** @type {SVGGElement} */ (svg('g', { class: 'ota-turns' }, { 'pointer-events': 'none' }));
    if (host.lastElementChild !== layer) host.append(layer);
    return layer;
  }

  /** Position `dist` pixels along a line on screen, straight on past its end. @param {Point[]} line @param {number} dist @returns {Point} */
  function along(line, dist) {
    let left = dist;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d && (d >= left || i === line.length - 1)) return between(a, b, left / d);
      left -= d;
    }
    return line[line.length - 1];
  }

  /** A circle with up to two short lines of text. @param {Point} at @param {number} r @param {string} fill @param {string} color @param {string[]} lines @param {boolean} faded */
  function circle(at, r, fill, color, lines, faded) {
    const g = svg('g', { transform: `translate(${at[0].toFixed(1)},${at[1].toFixed(1)})` }, faded ? { opacity: '.45' } : {});
    g.append(svg('circle', { r }, { fill, stroke: '#000', 'stroke-width': '1.2px' }));
    lines.forEach((line, i) => {
      g.append(svg('text', { y: lines.length === 1 ? 4 : i ? 9 : -1 },
        { fill: color, stroke: 'none', font: `700 ${i || lines.length === 1 ? 10 : 11}px/1 system-ui,sans-serif`, 'text-anchor': 'middle' }, line));
    });
    return g;
  }

  /** @typedef {{ arm: Arm, block: Block | null, standard: Result, shown: Result }} Row  shown: result of the chosen router. */
  /** @typedef {{ letter: string, junction: Junction, at: Point, rows: Row[] }} Shown */

  /** @param {Shown[]} list @param {Data} data @param {(p: Point) => Point} toLayer */
  function drawCircles(list, data, toLayer) {
    /** Occupied places: [x, y, radius]. @type {Array<[number, number, number]>} */
    const taken = list.map(({ at }) => [at[0], at[1], 8]);
    const isFree = (/** @type {Point} */ p) => taken.every(([x, y, r]) => Math.hypot(x - p[0], y - p[1]) >= r + RADIUS + 1);
    /**
     * First free place along the arm: on the road itself if possible, also closer to the
     * junction on a short one; only then straight on past its end.
     * @param {Arm} arm @returns {Point | null}
     */
    const place = (arm) => {
      const line = courseOf(arm, data.roads, data.locs, 'always').points.map(toLayer);
      const length = line.slice(1).reduce((sum, b, i) => sum + Math.hypot(b[0] - line[i][0], b[1] - line[i][1]), 0);
      const steps = Array.from({ length: 27 }, (_, i) => 24 + 6 * i);
      const onRoad = steps.filter((d) => d <= length);
      for (const d of [...onRoad.filter((x) => x >= 40), ...onRoad.filter((x) => x < 40).reverse(), ...steps.filter((x) => x > length)]) {
        const p = along(line, d);
        if (isFree(p)) { taken.push([p[0], p[1], RADIUS]); return p; }
      }
      return null;
    };
    /** @type {SVGElement[]} */
    const out = [];
    for (const { rows } of list) {
      for (const { arm, block, shown } of rows) {
        const p = place(arm);
        if (!p) continue;
        const [symbol, fill, color] = LOOK[shown.turn];
        const g = circle(p, RADIUS, shown.near ? NEAR_COLOR : fill, shown.near ? '#000' : color,
          [shown.near ? `${symbol}?` : symbol, `${Math.round(Math.abs(shown.angle))}°`], !!block);
        g.setAttribute('data-turn', shown.turn);
        if (block) g.setAttribute('data-block', block);
        if (settings.names) {
          g.append(svg('text', { x: RADIUS + 4, y: 4 }, {
            fill: '#000', stroke: '#fff', 'stroke-width': '3px', 'paint-order': 'stroke', font: '600 12px/1 system-ui,sans-serif', 'text-anchor': 'start',
          }, text().turns[shown.turn]));
        }
        out.push(g);
      }
    }
    // The junctions with the letters of the panel.
    for (const { at, letter } of list) out.push(circle(at, 8, '#e8ffff', '#000', [letter], false));
    return out;
  }

  function redraw() {
    redrawPending = false;
    const { ways, selected } = readMap();
    const target = ensureLayer();
    /** @param {string} message */
    const nothing = (message) => { target?.replaceChildren(); updatePanel(message, []); };
    if (!settings.enabled) { nothing(''); return; }
    if (selected.length !== 1) { nothing(selected.length ? text().one : text().select); return; }
    const way = selected[0];
    // A selected path brings the other paths with it.
    const withPaths = settings.paths || PATHS.has(way.tags.highway);
    if (!ways.has(way.id)) { nothing(text().noRoad); return; }
    const projection = readProjection();
    if (!target || !projection || projection.pixelsPerMetre < MIN_SCALE) { nothing(text().zoom); return; }

    /** @type {Data} */
    const data = dataOf([...ways.values()], withPaths, readLocations());
    const map = /** @type {Element} */ (document.querySelector('.main-map')).getBoundingClientRect();
    const matrix = target.getScreenCTM();
    const relations = relationsOf(way);
    /** @type {Shown[]} */
    const list = [];
    for (const junction of junctionsOf(way, data.roads, reverse)) {
      const loc = data.locs.get(junction.node);
      if (!loc || !matrix) continue;
      const at = projection.toLayer(loc);
      const s = new DOMPoint(at[0], at[1]).matrixTransform(matrix);
      if (s.x < map.left || s.x > map.right || s.y < map.top || s.y > map.bottom) continue;
      /** @type {Row[]} */
      const rows = [];
      for (const arm of junction.outgoing) {
        const standard = evaluate('standard', junction.incoming, arm, data);
        const shown = evaluate(settings.engine, junction.incoming, arm, data);
        if (standard && shown) rows.push({ arm, block: blockOf(junction.incoming, arm, relations ?? []), standard, shown });
      }
      if (!rows.length) continue;
      rows.sort((a, b) => a.standard.angle - b.standard.angle);
      list.push({ letter: String.fromCharCode(65 + (list.length % 26)), junction, at, rows });
    }
    target.replaceChildren(...drawCircles(list, data, projection.toLayer));
    updatePanel(list.length ? '' : text().none, list, relations !== null);
  }

  function scheduleRedraw() {
    if (redrawPending) return;
    redrawPending = true;
    requestAnimationFrame(redraw);
  }

  // ===========================================================================
  // Panel
  // ===========================================================================

  /** @type {HTMLDivElement | null} */
  let panel = null;
  const PANEL_STORE = 'osm-turn-angles';
  /** @type {{ pos: { x: number, y: number } | null, collapsed: boolean, legend: boolean }} */
  const panelState = { pos: null, collapsed: false, legend: false };
  try {
    const saved = JSON.parse(localStorage.getItem(PANEL_STORE) || '{}');
    if (Number.isFinite(saved?.pos?.x) && Number.isFinite(saved?.pos?.y)) panelState.pos = { x: saved.pos.x, y: saved.pos.y };
    panelState.collapsed = saved?.collapsed === true;
    panelState.legend = saved?.legend === true;
  } catch { /* unreadable – keep the defaults */ }
  const savePanelState = () => {
    try { localStorage.setItem(PANEL_STORE, JSON.stringify(panelState)); } catch { /* storage full or blocked */ }
  };

  /** @param {string} tag @param {string} css @param {Array<Node | string>} children */
  function html(tag, css, ...children) {
    const node = document.createElement(tag);
    node.style.cssText = css;
    node.append(...children);
    return node;
  }

  /** @param {string} label @param {string} title @param {string} css @param {() => void} onClick */
  function button(label, title, css, onClick) {
    const node = /** @type {HTMLButtonElement} */ (html('button', `border:0;font:inherit;color:inherit;cursor:pointer;height:auto;${css}`, label));
    node.type = 'button';
    node.title = title;
    node.addEventListener('click', onClick);
    return node;
  }

  /** Name of a road for the list. @param {Tags} tags */
  const roadName = (tags) => [tags.ref, tags.name].filter(Boolean).join(' ') || tags.highway;

  /** Keeps the panel inside the window, at its stored place. */
  function placePanel() {
    if (!panel || !panelState.pos) return;
    panel.style.left = `${Math.max(0, Math.min(panelState.pos.x, window.innerWidth - panel.offsetWidth))}px`;
    panel.style.top = `${Math.max(0, Math.min(panelState.pos.y, window.innerHeight - panel.offsetHeight))}px`;
    panel.style.right = panel.style.bottom = 'auto';
  }

  /** "↖ leicht links 25,3°" @param {Result} r @param {boolean} differs */
  function resultCell(r, differs) {
    const [symbol, fill, color] = LOOK[r.turn];
    const angle = Math.abs(r.angle).toLocaleString(settings.lang, { maximumFractionDigits: 1 });
    const cell = html('td', `padding:1px 8px 1px 0;white-space:nowrap;${differs ? `color:${NEAR_COLOR};font-weight:600` : ''}`,
      html('span', `display:inline-block;width:16px;margin-right:4px;border-radius:3px;text-align:center;background:${fill};color:${color}`, symbol),
      `${text().turns[r.turn]} ${r.cut ? '≈' : ''}${angle}°${r.near ? ' ?' : ''}`);
    if (r.cut) cell.title = text().cut;
    return cell;
  }

  /** @param {string} message @param {Shown[]} list @param {boolean} [complete]  Turn restrictions could be read. */
  function updatePanel(message, list, complete = true) {
    if (!settings.enabled || !settings.panel) { panel?.remove(); panel = null; return; }
    if (!panel) {
      panel = /** @type {HTMLDivElement} */ (html('div', [
        // Bottom right, left of iD's map controls and above its footer.
        'position:fixed', 'right:56px', 'bottom:46px', 'z-index:1000', 'width:max-content', 'max-width:min(460px,calc(100vw - 8px))',
        'max-height:calc(100vh - 110px)', 'overflow:auto', 'box-sizing:border-box', 'padding:6px 8px', 'border-radius:6px',
        'background:rgba(20,20,20,.88)', 'color:#fff', 'font:12px/1.4 system-ui,sans-serif', 'user-select:none',
      ].join(';')));
      panel.className = 'ota-panel';
      document.body.append(panel);
    }
    const t = text();
    const handle = html('span', 'flex:1;cursor:move;touch-action:none', `⠿ ${t.title}`);
    handle.title = t.drag;
    handle.addEventListener('pointerdown', startDrag);
    const header = html('div', 'display:flex;gap:6px;align-items:center;font-weight:600', handle,
      button('⇄', t.reverse, `padding:0 5px;border-radius:4px;background:${reverse ? '#3f8cff' : 'rgba(255,255,255,.15)'}`, () => { reverse = !reverse; scheduleRedraw(); }),
      button(panelState.collapsed ? '▸' : '▾', panelState.collapsed ? t.expand : t.collapse, 'padding:0 2px;background:none', () => {
        panelState.collapsed = !panelState.collapsed;
        savePanelState();
        scheduleRedraw();
      }));
    const scroll = panel.scrollTop;
    panel.replaceChildren(header);
    if (!panelState.collapsed) {
      const chooser = html('div', 'display:flex;flex-wrap:wrap;gap:3px;margin:5px 0', ...engines.map((e) => {
        const on = e.id === settings.engine;
        const node = button(e.label, '', `padding:2px 7px;border-radius:4px;background:${on ? '#fff' : 'rgba(255,255,255,.15)'};${on ? 'color:#000;font-weight:600' : ''}`, () => {
          settings.engine = e.id;
          // bridge.js stores it, so it is kept and the popup agrees.
          window.postMessage({ __ota: 'save', engine: e.id }, location.origin);
          scheduleRedraw();
        });
        node.setAttribute('aria-pressed', String(on));
        return node;
      }));
      panel.append(chooser);
      if (message) panel.append(html('div', 'opacity:.8', message));
      else panel.append(panelTable(list));
      if (!complete) panel.append(html('div', `color:${NEAR_COLOR}`, t.noRelations));
      const toggle = button(`${panelState.legend ? '▾' : '▸'} ${t.legend}`, t.showLegend, 'display:block;margin-top:6px;padding:0;background:none;font-weight:600', () => {
        panelState.legend = !panelState.legend;
        savePanelState();
        scheduleRedraw();
      });
      toggle.setAttribute('aria-expanded', String(panelState.legend));
      panel.append(toggle);
      if (panelState.legend) panel.append(legend());
    }
    panel.scrollTop = scroll;
    placePanel();
  }

  /** The standard is always listed, the chosen router next to it; differences in yellow. @param {Shown[]} list */
  function panelTable(list) {
    const extra = settings.engine !== 'standard';
    const table = html('table', 'border-collapse:collapse;font-variant-numeric:tabular-nums');
    const head = (/** @type {string} */ label) => html('td', 'padding:0 8px 0 0;opacity:.7', label);
    if (extra) table.append(html('tr', '', head(''), head(''), head(engineOf('standard').label), head(engineOf(settings.engine).label)));
    for (const { letter, rows } of list) {
      rows.forEach(({ arm, block, standard, shown }, i) => {
        const name = html('td', 'padding:1px 8px 1px 0;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', roadName(arm.way.tags));
        name.title = `${roadName(arm.way.tags)} (${arm.way.id})`;
        if (block) name.append(html('div', 'font-size:10px;line-height:1.2', `⊘ ${text().blocks[block]}`));
        const row = html('tr', `${block ? 'opacity:.55;' : ''}${i ? '' : 'border-top:1px solid rgba(255,255,255,.25)'}`,
          html('td', 'padding:1px 8px 1px 0;font-weight:700', i ? '' : letter), name, resultCell(standard, false));
        if (extra) row.append(resultCell(shown, shown.turn !== standard.turn));
        table.append(row);
      });
    }
    return table;
  }

  /** Dial of the chosen router: straight on at the top, every range in the colour of its circle. */
  function legendDial() {
    const width = 190, height = 144, c = width / 2, cy = height / 2, r = 58;
    const at = (/** @type {number} */ deg, /** @type {number} */ dist) => [c + dist * Math.sin(deg * RAD), cy - dist * Math.cos(deg * RAD)].map((v) => v.toFixed(1)).join(',');
    const dial = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'ota-dial' }, { flex: 'none' });
    /** @param {number} a @param {number} b @param {Turn} turn */
    const sector = (a, b, turn) => dial.append(svg('path', { d: `M${c},${cy}L${at(a, r)}A${r},${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(b, r)}Z`, 'data-turn': turn },
      { fill: LOOK[turn][1], stroke: '#222', 'stroke-width': '1px' }));
    /** @param {number} deg @param {Turn} turn */
    const arrow = (deg, turn) => {
      const [x, y] = at(deg, r * 0.72).split(',').map(Number);
      dial.append(svg('text', { x, y: y + 5 }, { fill: LOOK[turn][2], font: '700 13px/1 system-ui,sans-serif', 'text-anchor': 'middle' }, LOOK[turn][0]));
    };
    const ranges = rangesOf(settings.engine).filter((row) => row.to !== null && row.to - row.from > 0.1);
    for (const { turns, from, to } of ranges) {
      const end = /** @type {number} */ (to);
      if (turns[0] === 'straight') sector(-end, end, 'straight');
      else if (turns[0] === 'uturn') sector(from, 360 - from, 'uturn');
      else { sector(-end, -from, turns[0]); sector(from, end, turns[1]); }
    }
    for (const { turns, from, to } of ranges) {
      const middle = (from + /** @type {number} */ (to)) / 2;
      if (turns.length === 1) arrow(turns[0] === 'uturn' ? 180 : 0, turns[0]);
      else { arrow(-middle, turns[0]); arrow(middle, turns[1]); }
      if (turns[0] === 'uturn' || /** @type {number} */ (to) >= 179) continue;
      for (const side of [-1, 1]) {
        const [x, y] = at(side * /** @type {number} */ (to), r + 5).split(',').map(Number);
        dial.append(svg('text', { x, y: y + 4, class: 'ota-limit' }, { fill: '#fff', font: '400 10px/1 system-ui,sans-serif', 'text-anchor': side < 0 ? 'end' : 'start' }, `${degrees(/** @type {number} */ (to))}°`));
      }
    }
    return dial;
  }

  const degrees = (/** @type {number} */ v) => v.toLocaleString(settings.lang, { maximumFractionDigits: 1 });

  /** What the circles mean: ranges of the chosen router, then the special marks. */
  function legend() {
    const t = text();
    const chip = (/** @type {string} */ symbol, /** @type {string} */ fill, /** @type {string} */ color, css = '') => html('span',
      `display:inline-block;min-width:16px;box-sizing:border-box;margin-right:3px;border-radius:8px;text-align:center;background:${fill};color:${color};${css}`, symbol);
    const ranges = html('table', 'border-collapse:collapse;font-variant-numeric:tabular-nums');
    for (const { turns, pair, from, to } of rangesOf(settings.engine)) {
      const span = to === null ? t.sameWay : to - from < 0.1 ? `${degrees(to)}°` : `${degrees(from)}–${degrees(to)}°`;
      ranges.append(html('tr', '',
        html('td', 'padding:1px 4px 1px 0;white-space:nowrap', ...turns.map((turn) => chip(...LOOK[turn]))),
        html('td', 'padding:1px 8px 1px 0', t.pairs[pair]), html('td', 'padding:1px 0', span)));
    }
    const marks = html('table', 'border-collapse:collapse;margin-top:4px');
    /** @param {Node} sign @param {string} meaning */
    const mark = (sign, meaning) => marks.append(html('tr', 'vertical-align:top', html('td', 'padding:2px 6px 2px 0;white-space:nowrap', sign), html('td', 'padding:2px 0', meaning)));
    mark(chip('↖?', NEAR_COLOR, '#000', 'padding:0 3px'), t.nearText);
    mark(chip('→', LOOK.right[1], '#000', 'opacity:.45'), t.fadedText);
    mark(chip('A', '#e8ffff', '#000'), t.letterText);
    if (settings.engine !== 'standard') mark(html('span', `color:${NEAR_COLOR};font-weight:600`, 'Abc'), t.differsText);
    mark(html('span', 'font-weight:600', '≈'), t.cutText);
    const box = html('div', 'margin-top:3px;max-width:440px',
      html('div', 'opacity:.8', `${t.limitsOf} ${engineOf(settings.engine).label}`),
      html('div', 'display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px', legendDial(), ranges),
      marks, html('div', 'margin-top:4px;opacity:.8', (settings.engine === 'osmand' ? `${t.osmandText} ` : '') + t.limitsText));
    box.className = 'ota-legend';
    return box;
  }

  /** @param {PointerEvent} down */
  function startDrag(down) {
    if (!panel) return;
    down.preventDefault();
    const box = panel.getBoundingClientRect();
    const dx = down.clientX - box.left, dy = down.clientY - box.top;
    // On window, as a redraw replaces the handle.
    const onMove = (/** @type {PointerEvent} */ move) => { panelState.pos = { x: Math.round(move.clientX - dx), y: Math.round(move.clientY - dy) }; placePanel(); };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      savePanelState();
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
  }

  // ===========================================================================
  // Start, once iD's map exists
  // ===========================================================================

  function start() {
    started = true;
    // Redraw whenever iD changes the map: lines and vertices move ('d', 'transform') or
    // the selection changes ('class'). Our own changes are ignored, or it would never end.
    new MutationObserver((records) => {
      const graph = lastGraph;
      const ours = (/** @type {Node} */ node) => !!(layer?.contains(node) || panel?.contains(node));
      const onlyOurs = (/** @type {MutationRecord} */ r) => ours(r.target)
        || (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every(ours));
      if (records.every(onlyOurs)) return;
      // Right after iD has drawn, so this is the graph it has drawn from.
      if (graph) drawnGraph = graph;
      scheduleRedraw();
    }).observe(document.querySelector('.main-map') ?? document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['d', 'transform', 'class'] });
    window.addEventListener('resize', () => placePanel());
    window.postMessage({ __ota: 'ready' }, location.origin);
    scheduleRedraw();
  }
})();
