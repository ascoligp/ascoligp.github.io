# CT27 handling and release measurements

## How to reproduce

Use Node 24, npm 11 and the committed geography. The checks run offline.

```sh
npm run verify
node tools/phone/lab.cjs --quick --laps 2 --seeds 3
node tools/phone/lab.cjs --quick --laps 2 --seeds 3 --wet
node tools/phone/lab.cjs --quick --pace 1
node tools/phone/browser.mjs
node tools/keyboard.cjs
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

All 144 timed laps in the four-input test completed without penalties. There was one contact in dry Esperta using simulated 55° tilt at the cathedral approach. The full-power corner exit reached 0.023 rad of sideslip in Sport and 0.260 rad in Esperta. The chassis test also checks the static load, loss of all four contacts, landing, load transfer and front wheel angles. Physical phone testing is still needed.

## Spin release

Measured on flat open asphalt from `ff6ba31`, dry softs at 90 °C, Sport with keys. The slide is the peak body angle.

| Manoeuvre | Before | After |
| --- | ---: | ---: |
| Full key while lifting, 200 km/h | 7° | spin |
| Full key on power for 4 s, 150 km/h | 7° | spin |
| Full key for 1 s on power, then released, 150 km/h | 7° | 9° |
| 60% steering on power, 110 km/h | 3° | 3° |
| Radius after 0.6 s of full brake and full key from 180 km/h | 67 m | 57 m |

A front tyre force now acts at 40% of the front track (`scrub`), and Sport stability control yields to a key held at full lock. The simulated driver of the lab keeps its Sport lap times within 0.1 s in the dry, with no contacts or penalties. In Sport, touch, tilt and stick remain assisted and do not spin from full lock alone.

## Phone and stick steering

For forward driving in Assistita and Sport, touch, tilt and stick request a curvature capped at 0.145 1/m and 26 m/s² times available grip. Yaw feedback uses 0.4 in Assistita and 0.256 in Sport. The throttle target fades between 0.08 and 0.22 rad of rear slip. In Assistita the strip moves the requested lane at 35% of key speed. Releasing it returns the analog request to zero.

Analog inputs in Esperta use the same curvature request with yaw feedback 0.4 and the same throttle fade, because it has no traction or stability control. Reverse uses the regular rack in all modes. The phone lab accounts for these different steering mappings.

## Keyboard steering

A key is on or off. As a plain rack it reaches full lock in about 0.2 s, beyond what the front tyres hold, then snaps back. In Esperta the full throttle also spins the rear, and the full brake locks the front wheels so the car goes straight on. The understeer level barely changes this.

In forward driving in Sport and Esperta, keys now request a curvature within the same limits as the strip. The front wheels stay within 0.14 rad of their direction of travel, the request builds in about 0.4 s and unwinds in a third of a second, and yaw feedback of 0.4 countersteers. The throttle eases in a rear slide as in Sport. In Esperta the brake eases by up to 60% while a wheel is locked. A released key only catches a slide, so a bent wheel still pulls to its side. Assistita, reverse, strip, tilt and stick are unchanged.

The settings panel has one row for each half of this help, on by default and available during a session. **Sterzo da tastiera** (`keySteer`): Diretto is the plain rack, Graduale the limited request with countersteer. **Gas e freno da tastiera** (`keyPedals`): Diretti keeps the pedals raw, Dosati eases them. With both on direct a key held at full lock can spin the car, in Sport too, as measured under "Spin release". The rows are hidden on phones with a motion sensor.

`node tools/keyboard.cjs` drives with on/off inputs, a 0.2 s delay and presses of at least 0.09 s. Four starts of 100 s for each pace (85% and 95% of the reference speed), Minimo, dry softs. Hits and spins are per km, compared with 9ef463a. Add `--steer 0` or `--pedals 0` to turn one setting off.

| Profile | Hits | Spins | Average km/h |
| --- | ---: | ---: | ---: |
| Sport, 85% | 7.28 → 1.53 | 0 → 0 | 87 → 100 |
| Sport, 95% | 6.25 → 2.02 | 0 → 0.08 | 98 → 107 |
| Esperta, 85% | 26.16 → 1.99 | 7.81 → 0.09 | 53 → 100 |
| Esperta, 95% | 27.21 → 2.86 | 9.42 → 0 | 52 → 107 |

The phone lab driver taps keys faster and more precisely than a person. Its lap with keys is now slower, 115.9 to 117.9 s in Sport and 118.9 to 121.2 s in Esperta, with no contacts in either version. Analog laps are identical. A test on a real keyboard is still needed.

## Understeer setting

The settings panel scales the lever arm that turns front wheel drag into yaw (`scrub`). **Realistico** uses the full front track, so the loaded outside tyre pushes the nose wide at full lock and under braking. **Ridotto** uses 40% and **Minimo** none. Pass `--understeer 0`, `1` or `2` to the phone lab for the three levels.

Measured on flat open asphalt, dry softs at 90 °C, Sport. Each cell is the turn radius.

| Manoeuvre | Realistico | Ridotto | Minimo |
| --- | ---: | ---: | ---: |
| 0.6 s of full brake and full key from 180 km/h | 68 m | 57 m | 50 m |
| 0.6 s of full brake and full strip from 180 km/h | 127 m | 117 m | 102 m |
| 1.5 s of full key on power from 110 km/h | 43 m | 40 m | 36 m |
| 60% strip on power from 110 km/h | 86 m | 85 m | 85 m |

In the lab with three seeds and two laps, Realistico and Minimo stay within 0.1 s per lap in Assistita and Sport, dry and wet, without contacts. In dry Esperta, Minimo is up to 0.7 s slower with keys. Records and ghosts are therefore shared between the levels.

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
