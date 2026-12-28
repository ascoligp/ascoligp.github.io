# CT27 handling and release measurements

## How to reproduce

Use Node 24, npm 11 and the committed geography. The checks run offline.

```sh
npm run verify
node tools/phone/lab.cjs --quick --laps 2 --seeds 3
node tools/phone/lab.cjs --quick --laps 2 --seeds 3 --wet
node tools/phone/lab.cjs --quick --pace 1
node tools/phone/browser.mjs
```

Omit --quick for more phone poses. For comparison, extract the previous simulation and control scripts outside the checkout and use the same measurement code.

```sh
old=$(mktemp -d)
git archive a314577 src/simulation src/ui/steer.js | tar -xf - -C "$old"
LAB_SOURCE="$old/src" node test/handling.cjs
LAB_SOURCE="$old/src" node tools/phone/lab.cjs --quick --laps 2 --seeds 3
LAB_SOURCE="$old/src" node tools/phone/lab.cjs --quick --laps 2 --seeds 3 --wet
```

## Four-contact release

Use `45cfe45` as the comparison revision with the lab commands above. Each row gives the average seconds per lap using the simulated phone strip with three seeds and two flying laps per seed.

| Profile | Previous dry | Current dry | Previous wet | Current wet |
| --- | ---: | ---: | ---: | ---: |
| Assistita | 99.4 | 100.1 | 122.1 | 122.2 |
| Sport | 115.7 | 115.6 | 140.0 | 138.6 |
| Esperta | 117.1 | 118.1 | 142.4 | 142.6 |

All 144 timed laps in the four-input test completed without penalties. There was one contact in dry Esperta using simulated 55° tilt at the cathedral approach. The full-power corner exit reached 0.023 rad of sideslip in Sport and 0.260 rad in Esperta, 0.011 rad since keys in Esperta countersteer too. The chassis test also checks the static load, loss of all four contacts, landing, load transfer and front wheel angles. Physical phone testing is still needed.

## Phone and stick steering, and keys in Esperta

With an analog input (touch strip, tilt, gamepad stick), and with keys in Esperta, the steering value is a requested path curvature, not a rack angle. `analogRange` limits it to 0.145 1/m and to 26 m/s² times the available grip. The front wheels follow it with 0.4 rad of correction for each rad/s of yaw error, which is also an automatic countersteer. The throttle target fades between 0.08 and 0.22 rad of rear slip. In Assistita an analog input moves the lane at 35% of the speed of a key. The front wheels never point more than 0.1 rad away from the direction in which the front axle travels: before this limit, steering with locked front wheels in Esperta wound the correction up to full lock and turned the car the other way. Keys in Assistita and Sport keep the plain rack, with identical results. Lifting the thumb from the strip leaves the input analog at zero.

Peak sideslip in Esperta on the straight at 2600 m, GAS at 100%, steering held for 0.5 s and then released, before → after (rad):

| Entry speed | Half steering | Full steering |
| --- | ---: | ---: |
| 17 m/s | 0.51 → 0.09 | 1.14 → 0.12 |
| 22 m/s | 0.41 → 0.08 | 0.99 → 0.15 |
| 28 m/s | 0.21 → 0.06 | 0.74 → 0.14 |

The lab driver, who knows the steering response, keeps the same lap times within 0.7 s. With the strip in dry Esperta it brushes the barriers once a lap, where it had no contact before. The correction is for a driver who steers by eye. It has not been measured on a physical phone. Abrupt movements still make it weave in Sport and Esperta.

A simulated driver who steers by eye, with 220 ms of reaction and three gains, drove 200 s in Esperta on dry asphalt, nine runs per row:

| Input | Session | Spins before | Spins after |
| --- | --- | ---: | ---: |
| Keys | time trial | 176 | 0 |
| Keys | race with AI | 175 | 0 |
| Keys | multiplayer room | 162 | 0 |

## Historical baseline and results before cannon-es

The old release cleared steering on release or reversal, prescribed yaw from curvature and replaced the heading on wall contact. Its assisted brake applied full pressure above a threshold. The original lab used the main path in the pit lane, inverted an obsolete controller, skipped the first timed lap and averaged absent results as zeros.

Hold only GAS in time trial from the initial bay for 240 s at 90 Hz with automatic gears, soft tyres and no rain. Count changes to lastImpact, with the same 0.47 s event window in both builds. RMS is distance from centre on the main path including the out lap. All six sessions had zero time penalty.

| Mode | Old hits | New hits | Old timed laps (s) | New timed laps (s) | RMS m old → new |
|---|---:|---:|---|---|---|
| Assistita | 0 | 0 | 96.13 | 99.58 | 0.37 → 0.29 |
| Sport | 169 | 9 | 72.98, 73.20 | none | 2.88 → 3.95 |
| Esperta | 174 | 9 | 74.18, 74.04 | none | 2.79 → 3.94 |

A driver ignoring the steering now stays near a wall at Matteotti. Fewer impacts in that experiment do not indicate better driver control.

### Flying laps

Each cell compares a314577 with this version. Same corrected lab, three seeds, two timed laps per seed and device, after the out lap. The driver predicts its position after 160 ms reaction and 60 ms hand response. It aims at 35% of the racing line offset and selects 84% of the reference speed in manual modes. Assistita manages speed itself. Esperta shifts sequentially. Steering requests are mapped to the corresponding release's rack. RMS measures deviation from the target line. Reversals count changes of direction exceeding 5% of normalized rack travel per km. These include thumb noise and deliberate turns.

| Mode | Device | Dry lap s | Dry RMS m | Dry reversals/km | Wet lap s | Wet RMS m |
|---|---|---|---|---|---|---|
| Assistita | Strip | 95.9 → 98.6 | .50 → .31 | 19.5 → 31.2 | 112.6 → 121.2 | .40 → .26 |
| Sport | Strip | 112.6 → 115.1 | .61 → .53 | 49.0 → 50.4 | 133.6 → 139.0 | .42 → .46 |
| Sport | Tilt 55° | 112.6 → 115.3 | .55 → .47 | 36.0 → 43.0 | 133.7 → 139.1 | .37 → .42 |
| Sport | Keys | 113.2 → 115.8 | .65 → .41 | 290.6 → 322.1 | 134.8 → 140.6 | .45 → .38 |
| Esperta | Strip | 115.3 → 116.4 | .54 → .53 | 45.6 → 51.3 | 142.0 → 141.6 | .35 → .42 |

All 144 timed laps per build across four devices, three modes and two surfaces finished with zero impacts and zero penalty. Dry Sport has tighter line tracking but more reversals, and wet Sport still has room for improvement on the phone. These are repeatability checks. The driver's different pedal policies make these times unsuitable for ranking the modes.

At pace 1 on dry asphalt, the Sport strip driver took 104.3 s with one contact. All four Esperta runs timed out. The ideal analog driver spun near 1884 m on the out lap. The virtual driver cannot plan a recovery from a spin. Treat this as a stress result, not a human lap-time target.

### Isolated manoeuvres

- The 44 ms key tap from a fast straight changed Sport heading by 0.179° and Esperta by 0.199°.
- The four-second Sport slalom at 30, 60 and 120 simulated FPS produced identical positions and velocity, with yaw rate between −0.203 and +0.199 rad/s. A 900 ms stall consumed 13 ticks with a fractional remainder. This measures simulation consistency, not GPU throughput.
- Assistita took 2.43 s through stations 275–310 at Matteotti, peak offset 0.53 m. The two mirrored wall impacts from 40 m/s left 33.01 m/s longitudinal speed and opposite yaw rates of 2.24 rad/s.
- Combined braking and steering from 44 m/s left Sport at 31.84 m/s dry and 33.22 m/s wet after 50 ticks. A rear slide seeded at −3 m/s with 0.6 rad/s yaw recovered below 0.01 m/s lateral speed after half a second with countersteer. Under sustained power after a turn, slip reached 0.032 rad in Sport and 0.354 rad in Esperta at tick 70.

## Next checks on a real phone

Use landscape and try Sport with the strip first. Brake before Matteotti, release gradually by sliding upwards and unwind the steering before full throttle. Repeat with tilt at medium sensitivity, holding still through the lights and after resuming. Compare a wet lap on wets, a slow assisted drive and sequential Expert with the paddles. Check sensor permission, vibration, tyre sound and camera visibility near barriers. Use ?physics for the rack angle, lateral speed, yaw rate, grip multiplier and active aids. Use ?fps to check frame delivery separately. Physical phone comfort, controller hardware and sustained thermal performance require a real device.
