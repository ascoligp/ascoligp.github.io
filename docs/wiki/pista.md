# Pista, quote e dati geografici

Un punto della pista è un nodo con `x`, `z`, `y`, direzione `dx`/`dz`, pendenza `grade`, semilarghezza `w`, curvatura `k` e distanza `s`. `tr.at(s)` interpola, `tr.pit` è la corsia box con la stessa interfaccia, `tr.street(s)` dà il nome della via.

| File | Cosa contiene | Nomi da cercare |
| --- | --- | --- |
| `src/simulation/track.js` | Larghezze, quote, curve corrette, vie di fuga, cordoli, muri, zone DRS, settori, box, limiti di velocità, nomi delle vie | `trackFrom`, `widths`, `profile`, `reshape`, `openings`, `kerbs`, `protection`, `pitRules`, `pitExit`, `drsLines`, `sectors`, `street`, `limits`, `offTrack` |
| `src/render/circuit.js` | Asfalto, barriere, box, griglia, luci e cartelli | `roads` |
| `tools/geo/` | Rigenera `public/geo` dai dati OSM: `route.py` tracciato, `surfaces.py` ritaglio degli edifici, `grade.py` terreno, `roofs.cjs` tetti | `rebuild.py` |
| `tools/clean-city.mjs` | Pulizia di `city.bin` dopo una nuova esportazione | |

## Dove intervenire

- **Larghezza:** tabella `widths` (metri, **metà** strada). In curva è limitata dalla curvatura. Asfalto, urti e traiettoria degli avversari la seguono da soli; edifici e terreno no.
- **Pendenze:** `profile` ed `elevation` in `track.js` sovrascrivono le quote di `track.json`. Terreno ed edifici si riallineano in `render/city.js` e `render/sector.js` ([grafica](grafica.md)).
- **Tracciato:** `tools/geo/route.py` e `public/geo/track.json`, poi le correzioni di `reshape`.
- **Dopo aver allargato o spostato la strada:** `python tools/geo/rebuild.py` mostra le differenze, `--apply` le scrive, poi `node tools/geo/roofs.cjs`. Istruzioni e dipendenze in [GEOGRAPHY.md](../GEOGRAPHY.md).

A Ponte Nuovo due strade passano alle stesse coordinate. Per Lungotronto e piazza Giacomini usa `tr.tufilla.deck` e le sezioni di `promenade` in `src/render/landmarks.js`. Per via Porta Tufilla usa `tr.at(s).y`. La rampa termina a `tr.tufilla.junction`. Il Lungotronto resta in piano fino a `tr.tufilla.bankEnd`. La larghezza della via di fuga determina anche dove finisce la strada superiore.

## Trappole

- Le distanze `s` sono scritte a mano in molti punti: `openings`, `kerbs`, `protection`, `drsLines`, `street`, gli edifici in `render/`, i test. Il giro deve restare di 3.525,89 m, altrimenti record e fantasmi non sono più confrontabili.
- Est è `x`, sud è `z`, l'altezza è `y`. In `track.json` l'ordine è x, z, altezza.
- Gli edifici sono indicati per indice in `osm.json`: rigenerarlo può cambiare gli indici usati in `sector.js`, `centro.js` e `arringo.js`.

## Test

`race` (larghezze, pendenze, distanza dagli edifici), `scene` (facciate e terreno), `chassis` (cordoli), `handling` e `traffic`. Scelte del circuito: [CIRCUITO.md](../CIRCUITO.md).
