# Architecture and extension points

## Startup and frame loop

The game opens at public/index.html. The game uses deferred classic scripts in document order. Three.js exposes THREE. The track module creates the AP namespace. Other scripts attach their public entry points inside closures. Preserve this order when adding a module.

The menu reads geo/track.json for its outline. Starting a session loads the city and fonts. Only WebGL loads terrain and its satellite texture. The first launch builds a reusable world. On subsequent launches the world is reused and the session is new. The tour and driver views share a renderer, camera and meshes. A tab blur pauses active driving. The browser frame loop limits elapsed time to 150 ms and subdivides driving into steps of at most 1/90 s. Conditions, timing and player state belong to the simulation. The renderer reads them each frame. The Web Audio engine synthesizes the engine, lights and impact cues.

## Simulation

- **track.js** converts metre samples to a periodic racing path and a clamped pit path. A node stores x, z, y, forward direction, grade, half-width w, curvature k and longitudinal distance s. The speed profile uses peak local curvature, available grip and a backwards braking pass. Rain reduces grip.
- **engine.js** owns Session. The player accelerates, steers and brakes with selectable assistance. Lateral offset and yaw are relative to the path. In Esperta the car moves along its own heading in world coordinates before projecting back onto the path for timing and collisions. Longitudinal distance is cumulative across laps. Negative distances represent the starting grid. The lap index advances at multiples of the main path length. The pit lane maps pit progress onto the bypassed distance, holds the car for three seconds and rejoins the main route. The last lap closes the entry. The shared pitRules object defines the stop position and limiter zone. A car leaving the pits stays out of collision resolution until it has enough space.
- Qualifying ends after 600 seconds of simulation. Pass the ordered car IDs into the race constructor to keep the grid and start with fresh tyres. Solo timing keeps per-lap traces at roughly 10 Hz. Replay interpolates time, distance, offset and yaw. Weather and assistance determine the browser storage key.
- **field.js** defines six sestieri and two numbered seats per team. Session assigns stable car IDs to starting slots independently of the chosen car. A signed wrapped gap distinguishes physical neighbours from race position. Drivers sample a racing line from current and upcoming curvature, estimate safe following speed, choose an available passing side and hold it briefly. They make room when alongside, avoid stopped cars and adjust for rain. The controller plans before integrating opponents, bounds lateral motion, then resolves contacts laterally for up to three passes and separates any remaining queue longitudinally. Finished rivals leave the live scene. The result panel records finish times or distance remaining when the player crosses.
- UI code reads AP.grid and Session.rivals for colours, car numbers and order. To change the field, edit teams and grid together, review the physical grid length in render/circuit.js and update the traffic tests and UI copy.

## Rendering

- **geometry.js** builds tiled canvas materials and spatially batches static geometry. **city.js** samples the terrain, projects the satellite texture, triangulates roofs, extrudes walls and adds paving. **landmarks.js** models the three bridges, raised Lungotronto, Porta Tufilla and the Intervineas campanile. **trees.js** paints foliage textures for paired vertical planes and the Canvas fallback. The compact surface vertices share the terrain grid. Building clearance is baked before playback.
- **circuit.js** builds the racing strips, barriers, garages, starting slots and lights. **car.js** constructs the meshes in metres. The car points along local −Z. Detailed player and lighter rival variants share geometry routines. Wheels, steering and brake lamps are animated separately. No external model or sound file is required.
- **world.js** creates WebGL lights, sky shader, weather, scene, cameras, vehicle transforms and distance culling. **software.js** projects the same sampled paths onto Canvas with simplified scenery when WebGL context creation fails.
- **ui/game.js** manages menu, loading, tour, race, pause and results. The menu translates static labels and game messages in place. Local storage keys are prefixed with cento27-. **ui/audio.js** owns the oscillator graph.

## Checks

Tests use built-in Node assertions. The scene test constructs real Three.js geometry with a stubbed GPU renderer. The controls test uses simulated DOM, time, canvas and fetch interfaces. They exercise logic and resource references without testing browser pixels, real GPU shader compilation, physical input or speaker output. The HTTP probe in scripts/serve.mjs checks the actual build, including binary assets. The development server is intended for local use only.
