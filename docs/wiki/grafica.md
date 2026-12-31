# Grafica: auto, città, squadre, telecamere

Three.js con script classici, senza moduli. `createWorld` costruisce la scena una volta sola e `render(view, cfg)` la aggiorna a ogni fotogramma leggendo la `Session`. La grafica non modifica mai la simulazione.

| File | Cosa contiene | Nomi da cercare |
| --- | --- | --- |
| `src/render/world.js` | Renderer, cielo, meteo, telecamere, posizione delle auto | `createWorld`, `render`, `condition`, `align`, `tune`, `openGraphics` |
| `src/render/car.js` | Modello dell'auto, ruote, parti rotte, deformazione | `make`, `drive`, `crack`, `deform`, `seatWheels` |
| `src/render/look.js` | Colori per meteo, asfalto gommato, finestre e lampioni accesi al tramonto | `grade`, `asphalt`, `wearMap`, `evening`, `glow` |
| `src/render/effects.js` | Fumo, spruzzi, segni delle gomme, aloni dei lampioni | `effects`, `halos`, `update` |
| `src/render/debris.js` | Frammenti dopo un urto | `makeDebris` |
| `src/render/aerial.js` | Elicottero e droni TV | `posts`, `flight`, `cruise` |
| `src/render/crew.js`, `src/render/pit-suit.js` | Squadra ai box e pose | `pitCrew`, `corner`, `pitSuit` |
| `src/render/geometry.js` | Materiali disegnati su canvas e unione delle geometrie | `materials`, `batches`, `at`, `adj`, `tex`, `lit`, `pane` |
| `src/render/city.js` | Terreno, raccordo di corso Trento e Trieste, basamenti, tetti, isolati generici | `landBuilder`, `gradeCorso`, `foundations`, `city`, `hipRoof`, `neighbourhood` |
| `src/render/model.js` | Città modellata in `geo/city.bin` | `load`, `parse`, `build` |
| `src/render/landmarks.js` | Ponti, piazza Giacomini, Porta Tufilla, Porta Gemina, campanile, lampioni | `gate`, `bridges`, `promenade`, `giacomini`, `romana`, `campanile`, `streetLights` |
| `src/render/sector.js` | Tufilla, Lungotronto, fiumi, Campo Squarcia, statua di Rozzi, ombre fisse del sole anche sulle auto | `buildings`, `grade`, `rivers`, `squarcia`, `rozzi`, `sunlight`, `cover` |
| `src/render/ambient.js` | Luce del cielo e luce riflessa sulla città, calcolate al caricamento | `ambient`, `gather`, `receive`, `patience` |
| `src/render/centro.js` | Centro storico e casa accanto a Porta Gemina (isolato OSM 919) | `umberto`, `merli`, `sanFrancesco` |
| `src/render/arringo.js` | Via Angelini, Piazza Roma, Piazza Arringo, Viale De Gasperi | `churches`, `terrace`, `avenue` |
| `src/render/trees.js` | Alberi e verde | `landscape` |
| `tools/blender/` | Modelli esportati in `city.bin` e `tv-aircraft.bin` | `export.py`, `aircraft.py` |
| `tools/streetview/` | Rilievo locale delle facciate, mai pubblicato | `survey.py` |

## Aggiungere un modulo o un'immagine

1. Script in `public/index.html`, prima di `render/world.js` o di chi lo usa: l'ordine conta.
2. Creazione in `createWorld` e aggiornamento in `render`.
3. Stesso modulo nell'elenco in testa a `test/scene.cjs`.
4. Ogni file nuovo in `public/assets` va aggiunto all'elenco di `scripts/build.mjs`, altrimenti manca sul sito. Le immagini anche alla lista ammessa in `test/assets.mjs`.
5. Riga in questa tabella.
6. Per misurarne il costo: voce in `variants` di `src/ui/bench.js` e caso in `tune` di `world.js`, poi apri il gioco con `?bench`.

## Trappole

- `pit-suit.js` ha una riga di 380 KB: escludilo dalle ricerche e non aprirlo.
- Le mesh con `userData.chunk` sono fisse: la loro matrice non si aggiorna.
- Il fronte dell'auto è -Z.
- Un vetro o un lampione che si accende va colorato con `pane` o `lit`: il segnale sta nel canale rosso dei colori dei vertici.
- La gommatura segue le coordinate UV dell'asfalto di `circuit.js`: box e vie di fuga le hanno negative.
- Uno `ShaderMaterial` che include il tone mapping deve avere l'uniform `grading`.
- `ambient.js` si spegne da solo senza GPU o con texture 3D sotto i 1024 punti: in un browser headless alza `AP.ambient.patience` prima di creare il mondo, altrimenti non vedi la luce riflessa.
- I dati Street View restano in `modeling/`, fuori da `public/`. Regole in [STREETVIEW.md](../STREETVIEW.md), fonti in [SOURCES.md](../SOURCES.md).

## Test

`scene` costruisce tutta la scena senza GPU, `debris`, `aerial` ed `effects` i rispettivi moduli. Nessuno vede i pixel né compila gli shader: per le modifiche visive serve una prova nel browser.
