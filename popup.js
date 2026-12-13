// @ts-check
/**
 * OSM Turn Angles – toolbar popup.
 *
 * Shows the settings and saves every change to chrome.storage.sync right away.
 * bridge.js notices the change and passes it to the map, so open iD tabs update
 * immediately. The router table and the settings check come from settings.js.
 */

const POPUP_TEXT = {
  de: {
    enabled: 'Abbiegewinkel anzeigen', engine: 'Winkelgrenzen von', names: 'Richtung neben den Kreis schreiben',
    paths: 'Auch Fuß-, Radwege und Pfade', panel: 'Übersicht auf der Karte', lang: 'Sprache',
    straight: 'geradeaus', slight: 'leicht', turn: 'links/rechts', sharp: 'scharf', uturn: 'wenden', never: 'nur auf demselben Weg',
    hint: 'Im Editor eine Straße auswählen. „?“ im Kreis: höchstens 0,5° von einer Grenze entfernt, Richtung unsicher.',
    footer: 'Gilt sofort in allen offenen iD-Tabs. Die Erweiterung zeigt nur an – sie ändert, speichert und lädt nie etwas zu OpenStreetMap hoch.',
  },
  en: {
    enabled: 'Show turn angles', engine: 'Angle limits of', names: 'Write the direction next to the circle',
    paths: 'Include footways, cycleways and paths', panel: 'Overview on the map', lang: 'Language',
    straight: 'straight on', slight: 'slight', turn: 'left/right', sharp: 'sharp', uturn: 'U-turn', never: 'same way only',
    hint: 'Select a road in the editor. “?” in a circle: within 0.5° of a limit, turn uncertain.',
    footer: 'Applies at once to all open iD tabs. The extension only displays – it never changes, saves or uploads anything to OpenStreetMap.',
  },
};

/** On/off switches; each id equals its settings key. @type {Array<'enabled'|'names'|'paths'|'panel'>} */
const SWITCHES = ['enabled', 'panel', 'names', 'paths'];

/**
 * Element by id, checked to be of the expected type (fails loudly if popup.html changes).
 * @template {HTMLElement} T
 * @param {string} id
 * @param {new () => T} type
 * @returns {T}
 */
function byId(id, type) {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`popup.html: #${id} missing or not a ${type.name}`);
  return el;
}

/** Rows "name – range" of a router's limits. @param {Engine} engine @param {'de'|'en'} lang @returns {Array<[string, string]>} */
function limitRows(engine, lang) {
  const words = POPUP_TEXT[lang];
  const n = (/** @type {number} */ v) => v.toLocaleString(lang, { maximumFractionDigits: 1 });
  const [straight, slight, turn, sharp] = engine.limits;
  /** @type {Array<[string, string]>} */
  const rows = [[words.straight, `0 – ${n(straight)}°`], [words.slight, `${n(straight)} – ${n(slight)}°`], [words.turn, `${n(slight)} – ${n(turn)}°`]];
  if (sharp > turn) rows.push([words.sharp, `${n(turn)} – ${n(sharp)}°`]);
  rows.push([words.uturn, sharp >= 180 ? words.never : sharp > 179 ? '180°' : `${n(sharp)} – 180°`]);
  return rows;
}

/** Draws the popup for the given settings. @param {Settings} s */
function render(s) {
  const words = POPUP_TEXT[s.lang];
  document.documentElement.lang = s.lang;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = /** @type {HTMLElement} */ (el).dataset.i18n;
    const value = key ? words[/** @type {keyof typeof words} */ (key)] : undefined;
    if (typeof value === 'string') el.textContent = value;
  }
  for (const key of SWITCHES) byId(key, HTMLInputElement).checked = s[key];
  for (const el of document.querySelectorAll('[data-needs]')) el.classList.toggle('disabled', !s.enabled);

  byId('engineList', HTMLDivElement).replaceChildren(...OTA_ENGINES.map((engine) => {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'engine';
    radio.value = engine.id;
    radio.checked = s.engine === engine.id;
    radio.addEventListener('change', () => save({ engine: engine.id }));
    label.append(radio, engine.label);
    return label;
  }));
  const chosen = OTA_ENGINES.find((e) => e.id === s.engine) ?? OTA_ENGINES[0];
  byId('limits', HTMLTableElement).replaceChildren(...limitRows(chosen, s.lang).map((cells) => {
    const row = document.createElement('tr');
    row.append(...cells.map((value) => { const cell = document.createElement('td'); cell.textContent = value; return cell; }));
    return row;
  }));
  byId(`lang-${s.lang}`, HTMLInputElement).checked = true;
}

/** Reads the settings from storage and draws the popup. */
function load() {
  chrome.storage.sync.get(OTA_DEFAULTS, (stored) => render(otaCleanSettings(stored)));
}

/** Stores a change (after the same check the map applies) and redraws. @param {Partial<Settings>} change */
function save(change) {
  chrome.storage.sync.get(OTA_DEFAULTS, (stored) => {
    chrome.storage.sync.set(otaCleanSettings({ ...stored, ...change }), load);
  });
}

for (const key of SWITCHES) {
  const box = byId(key, HTMLInputElement);
  box.addEventListener('change', () => save({ [key]: box.checked }));
}
for (const radio of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('input[name=lang]'))) {
  radio.addEventListener('change', () => save({ lang: radio.value === 'en' ? 'en' : 'de' }));
}

load();
