# Gara, qualifiche, box, bandiere e avversari

La `Session` tiene tutto lo stato di una sessione e avanza a passi fissi di 1/90 s. Non conosce schermo né suoni: `ui/game.js` e `render/world.js` leggono i suoi campi. Il giocatore è `run.player`, i rivali `run.rivals`, tutti insieme `run.cars`.

| File | Cosa contiene | Nomi da cercare |
| --- | --- | --- |
| `src/simulation/engine.js` | Sessione, giri e tempi, gomme, usura, meteo, DRS, scia, marce, sosta, tagli e penalità, fantasma | `Session`, `step`, `timing`, `judgeLimits`, `updateDrs`, `updateAero`, `drivePit`, `beginService`, `servicePose`, `tyreChange`, `weatherStep`, `tyres`, `gearTops` |
| `src/simulation/field.js` | Sestieri, griglia, guida degli avversari, contatti fra auto | `teams`, `grid`, `racingLine`, `plan`, `advance`, `gap` |
| `src/simulation/flags.js` | Bandiere, sospensione e ripartenza | `review`, `suspend`, `tickSuspension`, `blueTarget`, `cautionSpeed` |

## Come si compone un passo

`frame` accumula il tempo e chiama `step`: bandiere (`review`), meteo, giocatore (`driveRoad` oppure `drivePit`), avversari (`AP.advance`), sospensioni, tempi. Gli avversari prima pianificano tutti (`plan`), poi si muovono, poi si risolvono i contatti.

## Dove intervenire

- **Avversari:** `plan` sceglie in ordine traiettoria, difesa, sorpasso (`commit`), bandiere, ostacolo fermo (`obstacle`, `escape`), auto ritirata (`park`), spazio laterale (`left`, `right`), distanza di sicurezza (`safe`). Le regole successive possono annullare quelle prima. Test: `traffic`, `flags`.
- **DRS:** le zone partono da `drsLines` in `track.js`. `updateDrs` vale per tutte le auto e chiude già con freno, pioggia, box, ala persa e `yellow`. Test: `race`, `flags`, `breakage`.
- **Bandiere:** `yellow` è per auto e vale da 150 m prima a 24 m dopo il pericolo, non su tutta la pista. `review` gira a 10 Hz e non lavora in prova a tempo.
- **Sosta:** la durata base (3 s) sta in `beginService`, ma la stessa durata è scritta anche nella coreografia: `servicePose` e `tyreChange` qui, `drive` in `render/car.js`, `corner` e `jack` in `render/crew.js`. Test che dipendono dalla durata: `race`, `traffic`, `dynamics`, `scene`, `breakage`.
- **Posizioni dei box e limitatore:** `pitRules` e `pitExit` in `track.js`.

## Trappole

- `s` cresce per tutta la gara: per la posizione sul giro usa `mod(s, tr.L)`, per la distanza fra auto `AP.gap`.
- `pit` vale -1 in pista, altrimenti i metri percorsi in corsia box.
- Meteo, griglia e numeri usano `Math.random`: nei test passa `order` e i numeri, altrimenti l'esito varia.
- Un campo nuovo per auto va azzerato nel costruttore e in `stageRestart` (ripartenza dopo la rossa).
- Il codice con `this.net` o `run.net` serve al multiplayer di `develop`: non toglierlo.
