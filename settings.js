// @ts-check
/**
 * OSM Turn Angles – shared settings and the table of routers.
 *
 * Loaded before popup.js (toolbar popup) and before bridge.js (isolated world),
 * which both use these definitions directly. content.js (page world) can NOT: Chrome
 * does not share variables between scripts injected into the page world. bridge.js
 * therefore sends the cleaned settings and this table to content.js.
 */

/**
 * @typedef {object} Settings
 * @property {boolean} enabled   Show turn angles at all.
 * @property {string} engine     Whose limits are used on the map (id in OTA_ENGINES).
 * @property {boolean} names     Write the turn name next to each circle.
 * @property {boolean} paths     Include footways, cycleways, paths and steps.
 * @property {boolean} panel     Show the panel with the list of turns.
 * @property {'de'|'en'} lang    Language of popup and panel.
 */

/**
 * Upper limits in degrees of deviation from straight on, each inclusive:
 * [straight, slight, normal turn, sharp]; anything above the last one is a U-turn.
 * Two equal last values mean: no separate "sharp".
 *
 * Read from the routers' source code on 2026-12-13 (master branches):
 *  - osrm        include/guidance/turn_instruction.hpp, getTurnDirection()
 *                (180 = straight there; U-turn only at exactly 180 degrees deviation)
 *  - graphhopper core/…/routing/InstructionsHelper.java, calculateSign()
 *                (0.2 / 0.8 / 1.8 rad; a U-turn is recognised by the edge, not by angle)
 *  - valhalla    src/baldr/turn.cc, make_turn_type_lut() (whole degrees)
 *  - osmand      OsmAnd-java/…/router/RouteResultPreparation.java, getTurnByAngle()
 *                ("slight" is only announced at forks there, otherwise straight on up to 45)
 *  - standard    middle value of the first three for straight and slight (11.46 → 11, 44.5 → 45);
 *                no "sharp"; U-turn from 160 as in Valhalla, the only one with such an angle
 * @typedef {{ id: string, label: string, limits: readonly [number, number, number, number] }} Engine
 * @type {ReadonlyArray<Engine>}
 */
const OTA_ENGINES = [
  { id: 'standard', label: 'Standard', limits: [11, 45, 160, 160] },
  { id: 'osrm', label: 'OSRM', limits: [20, 40, 120, 179.9999] },
  { id: 'graphhopper', label: 'GraphHopper', limits: [11.46, 45.84, 103.13, 180] },
  { id: 'valhalla', label: 'Valhalla', limits: [10, 44, 135, 159] },
  { id: 'osmand', label: 'OsmAnd', limits: [5, 45, 120, 150] },
];

/** Default settings, used until the user changes something. @type {Readonly<Settings>} */
const OTA_DEFAULTS = Object.freeze({
  enabled: true, engine: 'standard', names: false, paths: false, panel: true, lang: 'de',
});

/**
 * Turns whatever came out of storage or a message into valid Settings.
 * @param {unknown} input
 * @returns {Settings}
 */
function otaCleanSettings(input) {
  /** @type {Record<string, unknown>} */
  const s = input && typeof input === 'object' ? /** @type {Record<string, unknown>} */ (input) : {};
  /** @param {'enabled'|'names'|'paths'|'panel'} key */
  const bool = (key) => (typeof s[key] === 'boolean' ? /** @type {boolean} */ (s[key]) : OTA_DEFAULTS[key]);
  return {
    enabled: bool('enabled'),
    engine: OTA_ENGINES.find((e) => e.id === s.engine)?.id ?? OTA_DEFAULTS.engine,
    names: bool('names'),
    paths: bool('paths'),
    panel: bool('panel'),
    lang: s.lang === 'en' ? 'en' : 'de',
  };
}

/** The table content.js needs, as a plain object for postMessage. */
function otaTables() {
  return { engines: OTA_ENGINES };
}
