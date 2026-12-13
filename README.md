# OSM Turn Angles

*Deutsch weiter unten.*

## English

Chrome extension for the OpenStreetMap editor **iD** on `openstreetmap.org`. Select a road, and
every road continuing at its junctions gets a circle with the angle and the turn a router would
announce: straight on, slight left/right, left/right, sharp left/right, U-turn.
**It only displays** and never changes, saves or uploads anything.

| Deviation from straight on | straight | slight | left/right | sharp | U-turn |
|---|---|---|---|---|---|
| Standard | to 11° | to 45° | to 160° | – | above |
| [OSRM](https://github.com/Project-OSRM/osrm-backend/blob/master/include/guidance/turn_instruction.hpp) | to 20° | to 40° | to 120° | below 180° | 180° |
| [GraphHopper](https://github.com/graphhopper/graphhopper/blob/master/core/src/main/java/com/graphhopper/routing/InstructionsHelper.java) | to 11.5° | to 45.8° | to 103.1° | above | same road only |
| [Valhalla](https://github.com/valhalla/valhalla/blob/master/src/baldr/turn.cc) | to 10° | to 44° | to 135° | to 159° | from 160° |
| [OsmAnd](https://github.com/osmandapp/OsmAnd/blob/master/OsmAnd-java/src/main/java/net/osmand/router/RouteResultPreparation.java) | to 5° | to 45° | to 120° | to 150° | above |

OsmAnd announces "slight" only at forks, otherwise straight on up to 45°.

Limits read from the source code on 2026-12-13. *Standard* is the middle value of OSRM, GraphHopper and Valhalla
(U-turn from Valhalla). It is always listed in the panel; a router can be chosen in addition, and
differences show in yellow. Each router also measures the direction of a road differently: GraphHopper
to the next point, Valhalla 15–24 m ahead, OsmAnd to the first point from 10 m on, OSRM with its own rules; the standard uses the next point at least 3 m away. OSRM also ignores
roads closed to cars, so where only such a road joins, it sees no junction.

- Yellow circle with "?": within 0.5° of a limit, so the turn is uncertain. Half transparent: not allowed for cars and so not valid for routing, shown for information only. The panel gives the reason: one-way street, no access (`access`, `vehicle`, `motor_vehicle`, `motorcar` = `no`, `private` …) or turn restriction (relation, including unsaved edits). "≈": road only partly loaded.
- **Legend** (fold-out in the panel): the ranges of the chosen router as a dial, and what each mark means.
- ⇄ reverses the direction of travel at junctions in the middle of the selected road.
- Not considered: time-limited bans (`:conditional`), turn restrictions via another way, and the routers' later rules (merged carriageways, "keep left",
  suppressed instructions).

**Install:** download, unpack, open `chrome://extensions`, switch on developer mode, *Load unpacked*,
choose the folder with `manifest.json`, reload iD.

## Deutsch

Chrome-Erweiterung für den OpenStreetMap-Editor **iD** auf `openstreetmap.org`. Straße auswählen:
Jede an ihren Kreuzungen weiterführende Straße bekommt einen Kreis mit Winkel und der Richtung, die
ein Router ansagen würde. **Nur Anzeige**, ändert, speichert und lädt nie etwas hoch.

Grenzwerte siehe Tabelle oben, am 2026-12-13 aus dem Quellcode gelesen. *Standard* ist der mittlere
Wert von OSRM, GraphHopper und Valhalla (Wenden wie Valhalla) und steht immer in der Übersicht; ein Router lässt sich
zusätzlich wählen, Abweichungen erscheinen gelb. Auch die Messung der Richtung ist je Router
nachgebildet: GraphHopper bis zum nächsten Punkt, Valhalla 15–24 m voraus, OsmAnd bis zum ersten Punkt ab 10 m, OSRM nach eigenen Regeln;
der Standard nimmt den nächsten Punkt ab 3 m. Für Autos gesperrte Wege kennt OSRM nicht; mündet nur
so einer ein, ist dort für OSRM keine Kreuzung. OsmAnd sagt „leicht“ nur an Gabelungen an, sonst bis 45° geradeaus.

- Gelber Kreis mit „?“: höchstens 0,5° von einer Grenze, die Richtung ist also unsicher. Halbtransparent: mit dem Auto nicht erlaubt und fürs Routing nicht gültig, nur zur Information. Den Grund nennt die Übersicht: Einbahnstraße, gesperrte Zufahrt (`access`, `vehicle`, `motor_vehicle`, `motorcar` = `no`, `private` …) oder Abbiegeverbot (Relation, auch ungespeicherte Änderungen). „≈“: nur teilweise geladen.
- **Legende** (in der Übersicht ausklappbar): Bereiche des gewählten Routers als Winkelkreis und die Bedeutung aller Zeichen.
- ⇄ kehrt die Fahrtrichtung an Kreuzungen im Verlauf der gewählten Straße um.
- Nicht berücksichtigt: zeitlich begrenzte Verbote (`:conditional`), Abbiegeverbote über einen Zwischenweg und spätere Regeln der Router (zusammengefasste Fahrbahnen,
  „links halten“, unterdrückte Ansagen).

**Installation:** herunterladen, entpacken, `chrome://extensions` öffnen, Entwicklermodus
einschalten, *Entpackte Erweiterung laden*, Ordner mit `manifest.json` wählen, iD neu laden.

## License / Lizenz

[MIT](LICENSE)
