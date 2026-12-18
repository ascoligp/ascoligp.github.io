# Ascoli GP · Circuito delle Cento Torri

A browser racing game by [Fabio Mariani](https://fabiomariani.github.io/) set in Ascoli Piceno, Italy. Use **EN** or **IT** on the main menu to switch between English and Italian. Italian is the default. The game saves the selection in the browser.

Drive a 3,486.29 m fictional circuit. From Corso Vittorio Emanuele the route runs past Porta Tufilla and Lungotronto, crosses the historic centre, turns at Porta Romana and returns via Via Dino Angelini, Piazza Roma, Via XX Settembre and Piazza Arringo. Access the Jolly pit lane from Via Dante Alighieri onto Viale Alcide De Gasperi. This is a closed-course game with adapted geometry. Never use it as a driving route.

## Start here

Use Node.js 18.18 or newer and npm 9 or newer. The game has no npm runtime dependencies. The repository includes Three.js, fonts, static assets and all generated map data. You can install, build and play offline. No API keys, cloud services, Python or GPU-specific SDKs are needed for the game.

From the project directory run

```sh
npm ci --offline
npm run build
npm start
```

Open [the game](http://127.0.0.1:8080/) in a modern browser. Use HTTP because the game loads JSON with fetch. Ctrl+C stops the server. If the port is occupied, set PORT in your shell before starting. Use a current WebGL-capable browser for 3D. A simpler Canvas renderer is available without WebGL.

## Play

- Click **Modalità → Gara** for a three-lap race. The player starts tenth as Ascoli #27, with #28 as teammate. Ascoli, Tronto, Sibilla, Castellano and Vettore each field two fictional cars. Open the classification at the finish to see the order at that instant.
- **Prova a tempo** is a solo lap. The default **Assistita** mode lets you hold the accelerator as a starting point. Sport reduces assistance. Esperta gives you manual steering and braking.
- Choose **Sereno**, **Tramonto** or **Pioggia**. The rain setting changes grip and braking. Click **Esplora in 3D** to scrub along the track, drag the view or start a flyover.

| Action | Key |
| --- | --- |
| Accelerate | W or ↑ |
| Brake | S, ↓ or Space |
| Steer | A/D or ←/→ |
| Change view | C |
| Request/cancel automatic pit stop before the entry on laps 1–2 | B |
| Reset to the centre line with a two-second time penalty | R |
| Toggle sound | M |
| Pause | Esc or P |

Touch controls appear on small or touch screens. Settings and best times are stored per browser origin. Ten-car race records use a separate key. Existing solo records from the Arringo layout are imported on first use.

## Build and publish

The source lives on **main**. Publish the contents of **dist** at the root of **gh-pages** for [Ascoli GP](https://ascoligp.github.io/). The build recreates **dist** each time. Keep local modeling files under the ignored **modeling** directory, outside the two web roots.

| Command | Purpose |
| --- | --- |
| npm run dev | Serve the editable public and src directories. Reload the page after saving. |
| npm run build | Clean dist and copy the site and readable JS modules into it. |
| npm start | Serve dist on loopback. |
| npm test | Exercise simulation, traffic, scene construction, controls and local assets. |
| npm run verify | Build, run the suite, launch an ephemeral HTTP server, GET every build file, compare bytes and shut down. |

For a quick manual check, start a race, confirm 10/10 on the grid, follow another car through the first turns, change camera, pause, resume and request a stop. Inspect the Arringo return in the flyover. Repeat on a touch device before releasing a change to the layout or rendering.

## Where to edit

| Directory | Contents |
| --- | --- |
| src/simulation | Track sampling, physics, standings, teams and opponent decisions |
| src/render | Procedural car, scenery, textures, circuit, 3D cameras and software renderer |
| src/ui | Game flow, controls, timing and Web Audio |
| public | HTML, CSS, local vendor library, artwork, fonts and geographic exports |
| tools/geo | Optional Python and Node rebuild pipeline and source snapshots |
| scripts | Portable build and HTTP launcher, using Node built-ins |
| test | Deterministic checks that run on Node |
| docs | Architecture, geographic workflow, provenance, credits and limitations |

Read [architecture](docs/ARCHITECTURE.md), [geodata and editing](docs/GEOGRAPHY.md) and [sources and licensing](docs/SOURCES.md).

## Scope and next improvements

The track centreline, street network and many footprints derive from OpenStreetMap. The skyline, heights, road widths, track furniture, vegetation and building finishes include estimates. Most buildings have simplified façades. The current model is stylised. Satellite and elevation pixels cannot resolve shop fronts or kerbs.

The driving model uses track-relative motion and approximate contact resolution. AI cars use the main route and have no tyre, fuel or team strategy. Race position is on-track order. Reset penalties affect the timer. The CPU fallback simplifies buildings, lighting and aerial views. The bundled Three.js r160 classic build emits a deprecation warning.

Next priorities are manual reference checks at road level, surveyed landmark heights, a detailed cathedral façade, more detailed elevation and road cross-sections, AI pit strategy and real-device visual regression tests.
