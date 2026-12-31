# Ascoli GP · Circuito delle Cento Torri

A browser racing game by [Fabio Mariani](https://fabiomariani.github.io/), [Giulio Bonelli](https://github.com/g95g95) and [Andrea Libbi](https://github.com/andlll) set in Ascoli Piceno, Italy. Use **EN** or **IT** on the main menu to switch between English and Italian. Italian is the default. The game saves the selection in the browser.

Drive a 3,525.89 m fictional circuit. From Corso Vittorio Emanuele the route runs past Porta Tufilla and Lungotronto, crosses the historic centre, turns at Porta Romana and returns via Via Dino Angelini, Piazza Roma, Via XX Settembre and Piazza Arringo. Access the pit lane from Via Dante Alighieri onto Viale Alcide De Gasperi. This is a closed-course game with adapted geometry. Never use it as a driving route.

[Street circuit design, FIA references and in-game views (Italian)](docs/CIRCUITO.md)

## Start here

Use Node.js 18.18 or newer and npm 9 or newer. The repository includes Three.js, fonts, static assets and all generated map data. The only npm dependency is [ws](https://github.com/websockets/ws), for the multiplayer rooms: `npm ci` downloads it once. Without it you can still build and play alone, offline. No API keys, cloud services, Python or GPU-specific SDKs are needed for the game.

From the project directory run

```sh
npm ci
npm run build
npm start
```

Open [the game](http://127.0.0.1:8080/) in a modern browser. Use HTTP because the game loads JSON with fetch. Ctrl+C stops the server. If the port is occupied, set PORT in your shell before starting. Racing and touring require a browser with WebGL enabled.

## Play

- Choose **Gara → Condizioni → Variabile** for changing weather in qualifying and the race. Cloud cover changes before rain starts and the road dries gradually after a shower. Standing water reduces grip and keeps the moving DRS flap closed. The first front can arrive after 110–370 seconds. Each transition lasts 45–80 seconds, followed by 260–500 seconds of stable weather. Variable races have their own records.
- Press **B** or tap **BOX** to request a stop. The radio confirms the call with “Box, box”. Press again to cancel and hear “Stay out, stay out”. The sound switch also mutes the radio.
- A commentator follows the race and qualifying in the language of the game. Your engineer speaks over the team radio, always in English. Turn either off in **Impostazioni**, in the first section, **Audio e voci**, also during a pause.

- Choose **Modalità → Gara** and set 1–12 laps, a sestiere, a race number (1–99, default 1) and optional qualifying and tyre wear on the home screen. Two cars represent each of the six sestieri. Without qualifying, the 11 rivals shuffle and you start 12th. All 12 cars begin ten-minute qualifying in their bays. Complete the out lap to start the clock for your first flying lap. Softs give one peak lap, hards two and wets three on a wet track. The qualifying bar shows how much of that window remains. You can keep setting times on fading tyres or request fresh ones. The session ranks the fastest valid laps, including flying laps started before the flag.
- Pick starting tyres at your own pace. The countdown begins after selection. Choose again at each pit stop. Red softs offer peak dry grip, white hards last longer, and blue wets work best in standing water. With tyre wear enabled, nominal life is four, seven and six laps respectively. Slides, lockups and overheating accelerate wear. Temperature and track water affect grip in every mode. The telemetry shows compound, temperature in °C and active aids or slipping.
- The tyre menu opens at the 60 km/h sign after the pit entry bend. The clock keeps running. Service starts once you stop on your marks and confirm your choice. Allow three seconds plus repairs and any wait for passing traffic. At END 60 the car accelerates automatically at the pace allowed by the bends and traffic. A three-second countdown hands control back at the end of the solid white line. Each team has two adjacent bays. The AI follows the same route. Pit traffic queues in the fast lane. The crew waits for a safe opening before releasing each car. The initial merge remains contact-free until clear of traffic. Cars can make contact on track in qualifying.
- Set **Danni** to assenti, parziali or reali in time trial, qualifying and racing. Impacts then cost grip and top speed in proportion to the speed lost, and the telemetry panel shows the damage. A pit stop repairs the car but lasts up to five seconds longer. At reali a broken suspension arm or drive shaft means retirement. The slow-motion radio sequence leads straight to your result. With damage enabled, impacts also bend the car where it is hit. The wings crumple, the bodywork dents and the wheels fold in. Rivals bend in the same way. A light touch springs back, the cockpit keeps its shape and the dents stay until a pit stop. The shape does not change how the car drives: only **Danni** does.
- **Flags** apply to local races and qualifying. Slow down and hold position under yellow. A double yellow also invalidates a qualifying lap. Green means the incident has cleared. Under blue, make room for a faster car on the next safe straight. Under red, choose restart tyres before the countdown. Qualifying pauses and resumes from the pits. Races use a standing restart in the last known order, with retired cars excluded.
- Hard impacts break parts of your car and of the rivals. Without the front wing it understeers, without the rear wing it oversteers and has no DRS, and a broken suspension arm pulls it to one side. At parziali a pit stop repairs everything, with up to five extra seconds in all. At reali the drive shafts can break too, and a broken arm or shaft ends the race of that car. A rival goes to the pits for a lost wing at the next lap, or parks at the edge of the road when it retires. The parts come off and scatter on the road with carbon shards. They are only for show: no car can hit them. In multiplayer everyone sees the same broken parts, and a driver who retires follows the standings until the end.
- **Prova a tempo** starts in your bay. Cross the start line after the out lap to begin timing. Return to the pits to try a different compound. Pit laps and out laps never count towards records. The quickest valid lap plays back as a translucent ghost. Clear weather and sunset share records, rain has its own. Cuts and resets invalidate solo and qualifying laps.
- **Sport** is the initial simcade profile, with progressive throttle for short touch inputs. You steer and brake with ABS, traction and moderate stability control. **Assistita** offers arcade steering, automatic braking and a lift when closing on traffic. Steer to pick a lane. **Esperta** removes all three electronic aids. With analog steering the car still countersteers and eases the throttle by itself when the rear steps out. Keys are on or off, so in Sport and Esperta the car limits the steering to what the tyres hold and softens the throttle in a slide. Turn either help off in **Impostazioni**, under **Tastiera**: a key held at full lock can then spin the car. Hold Shift to reduce throttle or brake to 55%. On touchscreens slide up from either pedal to ease off progressively.
- Paved run-offs have less grip. Going beyond the white line with all four tyres invalidates the lap. In a race, rejoining with an advantage can earn a warning or a two- or five-second time penalty. See the [track limits rationale](docs/CIRCUITO.md).
- The gearbox starts in automatic in Assistita and Sport, sequential in Esperta. Toggle **Cambio sequenziale** on the home screen. Each profile remembers your choice. The car starts in first gear. The limiter holds the car at the top of each gear, and a gear that is too high costs drive. Shift at the limiter to match the automatic gearbox, so records stay comparable. The gearbox refuses a downshift that takes the revs more than 2% over the limiter. Off the throttle, engine braking slows the car in both modes, more in a low gear.
- The telemetry panel shows shift lights and revs, G-forces, gear, speed, throttle and brake, DRS and tyre life. On phones the compact panel prioritises the shift lights, gear and speed. The map shows each sector time in seconds. Purple marks the fastest sector in the session, green your best so far and yellow a slower split than your personal best. Grey marks a sector still to be timed or an invalid split. In qualifying these times move to a TV-style card with the lap in progress, the time to beat and its driver, and the time left in the session. A finished lap stays on the card for five seconds with its gap to the time to beat. In a race a TV-style tower lists every car with its position, three-letter sestiere code and number, interval to the car ahead and tyre. BOX marks a car in the pits and OUT a retired one. Multiplayer rooms show the names of the drivers instead. A purple stopwatch marks the fastest lap and a yellow tab your penalty seconds. Small screens keep the leader and the cars around you. At the chequered flag, your time freezes. The car drives itself for 3.2 seconds before results show the winning time and gaps in seconds. The two DRS zones are Via Dino Angelini and the start straight. The DRS box turns green when the DRS is available. White transverse lines and black lettering on paired white boards mark activation. Braking closes the flap until the next activation line. The finish line leaves it open. In a race the DRS needs a completed lap and a car less than a second ahead at the start of the zone. Rain disables it.
- Follow another car closely on a straight to use its slipstream: the car ahead cuts your drag. The tow is strongest in line and fades to the side and with distance: about 25% less drag at 10 m and 6% at 60 m. The air behind the car ahead also costs downforce, more at high speed. In fast corners it costs grip: about 6% at 200 km/h and 9% at 250 km/h, 10 m behind. On a straight it costs braking.
- Choose **Sereno**, **Tramonto** or **Pioggia**. The rain setting changes grip and braking. Click **Esplora in 3D** to scrub along the track, drag the view or start a flyover.

| Action | Key |
| --- | --- |
| Accelerate | W or ↑ |
| Brake | S, ↓ or Space |
| Steer | A/D or ←/→ |
| Change view | C |
| Request or cancel a stop before pit entry, except on the final race lap | B |
| Select soft, hard or wet tyres when prompted | 1, 2, 3 |
| Open/close the DRS in a zone | E or tap the DRS box |
| Shift up with the sequential gearbox | X or right mouse button |
| Shift down with the sequential gearbox | Z or left mouse button |
| Reverse from rest, including at full steering lock | Hold brake for 0.6 s and keep holding to reverse |
| Reset to the centre line with a two-second time penalty | R |
| Toggle sound | M |
| Pause | Esc or P |

A standard gamepad uses the left stick for steering, RT and LT for throttle and brake, RB and LB to shift up and down. Add `?physics` for live handling data. See [measurements and phone checks](docs/HANDLING.md).

Touch controls appear on small or touch screens. The steering strip is analog: the further your thumb is from its centre, the more the car steers, and the ends give full lock. One thumb slides between GAS and FRENO without leaving the screen. With the sequential gearbox, the − paddle on the left and the + paddle on the right shift down and up, also in tilt mode. On phones with a motion sensor, the **Accelerometro** switch on the home screen replaces the strip with tilt steering. Turn the phone like a steering wheel. The way you hold it during the countdown, or when you resume from a pause, is straight ahead, so you can play upright, leaning back or lying down. **Sensibilità** sets full lock at 36°, 26° or 18° of turn. Add `?fps` to the address to show the frame rate under the lap timer, or `?bench` for the [performance test](docs/ARCHITECTURE.md#performance-test). Settings and best times are stored per browser origin. The CT27 physics update uses separate records and ghost laps. Previous records remain in browser storage.

## Multiplayer

Choose **Multigiocatore** on the main menu, enter a name and create a room for 2 to 12 drivers. **Copia invito** gives a link that opens the game with the code filled in. The host sets laps, weather, tyre wear and damage and starts the race. Driving assistance, gearbox, tilt steering and camera remain personal. The race cannot be paused. If the connection drops, the race goes on and the place is kept for 30 seconds.

The button appears only when the page comes from `npm start` or `npm run dev`, because the rooms live in that server. GitHub Pages has no server and shows the single-player game. The page and the rooms share one port, so a Cloudflare Tunnel hostname that points to `http://127.0.0.1:PORT` carries both with no extra settings. For a temporary public address run `cloudflared tunnel --url http://127.0.0.1:8080`.

To fill a room for a test, run `npm run bots -- --url ws://127.0.0.1:8080/rooms --code ABCD --count 10`. Add `--lag 40 --jitter 25` to simulate a slower network. Read [multiplayer](docs/MULTIPLAYER.md) for the design, the protocol and the limits.

## Contributing

Read [AGENTS.md](AGENTS.md) for branch selection, integration and release steps. Target `main` for the static game and `develop` for multiplayer, including its browser client. Split shared features from networking before submitting a pull request.

## Build and publish

The source lives on **main**. Publish the contents of **dist** at the root of **gh-pages** for [Ascoli GP](https://ascoligp.github.io/). The build recreates **dist** each time. Keep local modeling files under the ignored **modeling** directory, outside the two web roots.

| Command | Purpose |
| --- | --- |
| npm run dev | Serve the editable public and src directories. Reload the page after saving. |
| npm run build | Clean dist and copy the site and readable JS modules into it. |
| npm start | Serve dist on loopback. Set `HOST=0.0.0.0` to open it to the local network, for example to try a phone. |
| npm test | Exercise simulation, traffic, scene construction, controls, rooms, netcode and local assets. |
| npm run bots | Drive bots in a multiplayer room and print cadence, latency and traffic. |
| npm run verify | Build, run the suite, launch an ephemeral HTTP server, GET every build file, compare bytes and shut down. |
| node scripts/check-pages.mjs | After verification, check a clean main checkout and its static build before releasing. This command never pushes. |
| node tools/phone/lab.cjs | Fake phone, simulated: a virtual driver with human reaction time drives laps with each input device and prints lap time, wall hits and steering noise. |
| node tools/phone/browser.mjs | Fake phone in headless Edge or Chrome: a phone screen, touches and motion sensor events check the strip, the pedals and tilt steering, and save screenshots in out/phone. Add --show to drive the emulated phone by hand. |

For a quick manual check, start a race, confirm 12/12 without qualifying on the grid, follow another car through the first turns, change camera, pause, resume and request a stop. Inspect the Arringo return in the flyover. Repeat on a touch device before releasing a change to the layout or rendering.

## Where to edit

| Directory | Contents |
| --- | --- |
| src/simulation | Track sampling, physics, standings, teams and opponent decisions |
| src/render | Procedural car, scenery, textures, circuit, 3D cameras and software renderer |
| src/ui | Game flow, controls, timing and Web Audio |
| src/net | Multiplayer wire format, connection and clock, prediction of the other cars |
| server | Multiplayer rooms |
| public | HTML, CSS, local vendor library, artwork, fonts and geographic exports |
| tools/geo | Optional Python and Node rebuild pipeline and source snapshots |
| tools/net | Multiplayer bots and load test |
| tools/phone | Fake phone to measure and check phone steering without a phone |
| scripts | Portable build and HTTP launcher, using Node built-ins |
| test | Deterministic checks that run on Node |
| docs | Architecture, geographic workflow, provenance, credits and limitations |

Read [architecture](docs/ARCHITECTURE.md), [multiplayer](docs/MULTIPLAYER.md), [geodata and editing](docs/GEOGRAPHY.md) and [sources and licensing](docs/SOURCES.md).

## Scope and next improvements

The track centreline, street network and many footprints derive from OpenStreetMap. The skyline, heights, road widths, track furniture, vegetation and building finishes include estimates. Most buildings have simplified façades. The current model is stylised. Satellite and elevation pixels cannot resolve shop fronts or kerbs.

The CT27 uses cannon-es with a rigid chassis and four compliant tyre colliders. Each contact supplies a measured normal load for the corresponding tyre. The simulation runs at 90 Hz. Opponents retain their lighter track-based controllers. AI drivers choose compounds based on water, stint length and wear. They may defend a line or commit to a pass. Records and ghosts for this version use separate storage keys. There is no fuel model. The CPU fallback simplifies buildings, lighting and aerial views. The bundled Three.js r160 classic build emits a deprecation warning.

Next priorities are manual reference checks at road level, surveyed landmark heights, a detailed cathedral façade, more detailed elevation and road cross-sections, real-device visual regression tests.
