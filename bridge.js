// @ts-check
/**
 * OSM Turn Angles – bridge between the extension and the map script.
 *
 * Chrome runs this file in the "isolated world": it can use chrome.storage but
 * cannot see the map data. content.js is the opposite. This file sends the current
 * settings and the router table from settings.js to content.js (at start, on request
 * and on every change), using window.postMessage limited to this origin.
 *
 * The panel on the map can switch the router. content.js asks for that with a
 * 'save' message; only the router id is taken from it, and only if it is known.
 */
(() => {
  const sendSettings = () => {
    chrome.storage.sync.get(OTA_DEFAULTS, (stored) => {
      window.postMessage({ __ota: 'settings', settings: otaCleanSettings(stored), tables: otaTables() }, location.origin);
    });
  };

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'sync') sendSettings();
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    // content.js only starts once the map exists and then asks for the settings.
    if (msg.__ota === 'ready') sendSettings();
    if (msg.__ota === 'save' && OTA_ENGINES.some((e) => e.id === msg.engine)) chrome.storage.sync.set({ engine: msg.engine });
  });

  sendSettings();
})();
