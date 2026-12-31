# Fisica, comandi di guida e danni

Vale per l'auto del giocatore. Gli avversari usano un modello ridotto in `field.js` ([gara](gara.md)) ma leggono le stesse costanti `AP.vehicle.car`: cambiarle sposta anche il loro passo.

| File | Cosa contiene | Nomi da cercare |
| --- | --- | --- |
| `src/simulation/vehicle.js` | Costanti dell'auto, profili Assistita/Sport/Esperta, sterzo, pilota automatico, muri | `car`, `profiles`, `understeer`, `keys`, `commands`, `pilot`, `recover`, `project`, `wall`, `advance` |
| `src/simulation/chassis.js` | Forze sulle quattro ruote, ABS, trazione, stabilità, sospensioni | `integrate`, `suspension`, `sample`, `esc`, `reserve` |
| `src/simulation/breakage.js` | Quali parti si rompono e che cosa costano | `parts`, `strike`, `effects`, `margin`, `terminal` |
| `src/simulation/body.js` | Deformazione della carrozzeria, solo visiva | `hit`, `solve`, `step` |
| `src/ui/steer.js` | Accelerometro, striscia touch e gamepad trasformati in sterzo | `tilt`, `strip`, `wheel`, `gamepad`, `locks` |

## Dove intervenire

- **Una sola modalità di guida:** `profiles` (0 Assistita, 1 Sport, 2 Esperta): `stability`, `reserve` (trazione), `abs`, `rate`, `analog`, `pedal`.
- **Tutte le modalità:** `car`. `bias` è la quota di freno davanti, `escBrake` la forza del controllo di stabilità, `frontSlope` e `rearSlope` la risposta delle gomme.
- **Sottosterzo e testacoda:** livelli in `understeer` (`scrub`); in frenata contano anche `reserve` per asse ed `esc` in `integrate`, che in Sport cede a chi tiene un tasto a fondo sullo sterzo diretto (`insist`). Il controsterzo automatico in `commands` vale per i comandi analogici in tutte le modalità e per i tasti in Sport ed Esperta.
- **Tastiera:** costanti in `keys`, lette da `commands`. Le impostazioni `keySteer` e `keyPedals` (0 diretto, 1 aiuto) le spengono una per una. Prova con `node tools/keyboard.cjs`, che usa tasti acceso/spento: il laboratorio in `tools/phone` li preme con troppa precisione.
- **Aderenza di gomme, usura, scia e danni:** `grip` della sessione in `engine.js`.

## Trappole

- Le costanti sono accelerazioni (m/s²), non forze. Imbardata e scivolamento positivi verso destra.
- `body.js` non cambia la guida: gli effetti passano da `p.damage` e `p.broken`.
- I record sono condivisi fra i livelli di sottosterzo. Se cambi i tempi sul giro in modo sensibile valuta nuove chiavi `times-ct27-v3` e `ghost-ct27-v3-` in `ui/game.js`.

## Test

`handling`, `chassis` e `dynamics` per la guida, `steer` e `gearbox` per i comandi, `breakage` e `body` per gli urti. Per misurare l'effetto sul giro: `node tools/phone/lab.cjs --quick --laps 2 --seeds 3`, anche con `--wet`. Misure di riferimento: [HANDLING.md](../HANDLING.md). Formule e unità: "CT27 dynamics and tuning" in [ARCHITECTURE.md](../ARCHITECTURE.md).
