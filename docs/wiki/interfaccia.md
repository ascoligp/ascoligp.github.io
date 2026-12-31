# Interfaccia, comandi, impostazioni e audio

`game.js` gestisce menu, sessione e schermata di gara con una variabile `state`: `menu`, `boot`, `grid`, `drive`, `pause`, `flag`, `retiring`, `end`, `tour`.

| File | Cosa contiene | Nomi da cercare |
| --- | --- | --- |
| `src/ui/game.js` | Menu, avvio, ciclo dei fotogrammi, telemetria, mappa, risultati, tasti e touch | `cfg`, `launch`, `frame`, `hud`, `drawMap`, `settingsPanel`, `setup`, `show`, `message`, `endRace`, `txt` |
| `src/ui/settings.js` | Righe del pannello con la chiave inglese, solo HTML | `pick`, `toggle`, `step`, `link`, `section` |
| `src/ui/qualifying.js` | Riquadro della qualifica: giro in corso, tempo da battere, barre dei settori | `card`, `progress` |
| `src/ui/tower.js` | Classifica TV in gara: posizioni, intervalli, gomme, giro veloce, penalità | `board`, `Trail`, `status`, `compact` |
| `src/ui/bench.js` | Prova delle prestazioni aperta con `?bench` | `variants`, `session`, `measure`, `race` |
| `src/ui/audio.js` | Motore, gomme, toni, radio, voci | `motor`, `radio`, `say`, `tone`, `prepareAudio`, `quiet` |
| `src/ui/commentary.js` | Regia di telecronaca e team radio: eventi, priorità, silenzi | `director`, `changed`, `began`, `speak` |
| `src/ui/lines.js` | Frasi con priorità e attesa: telecronaca in due lingue, radio solo in inglese | `tv`, `radio`, `script` |
| `src/ui/livery.js` | Colori dell'auto in copertina | `paintCover` |

L'HTML è in `public/index.html`, lo stile in `public/style.css`. Lo sterzo analogico è in `ui/steer.js` ([fisica](fisica.md)).

## Dove intervenire

- **Nuova impostazione:** valore iniziale in `cfg`, funzione con titolo e scelte accanto a `understeerSetting`, riga in `settingsPanel`. Il caso `choice` del gestore dei clic salva e ridisegna già. Se deve valere anche a sessione avviata va copiata in `run.cfg`, che è una copia; l'audio invece legge `cfg` direttamente.
- **Testo in gara:** elementi con `id` in `index.html`, riempiti da `hud`. La via attuale è già in `street`, i settori in `drawMap` e `split0`–`split2`. In qualifica `timing` e `splits` lasciano il posto a `quali`, in gara `timing` lascia il posto a `tower`, ma non nelle stanze, che usano `boardList` con i nomi dei piloti. `timing` resta per la prova a tempo, `?fps` e `?physics`.
- **Classifica in gara:** `Trail` ricorda quando ogni auto è passata in ogni punto e va aggiornato a ogni fotogramma; le righe cambiano ogni mezzo secondo. Sugli schermi piccoli restano il primo e le auto vicine al giocatore (`compact`, classe `far`).
- **Frase nuova:** variante in `lines.js`, sotto `tv` o `radio`. Un evento nuovo si riconosce in `commentary.js` con `began` (comincia) o `changed` (cambia e dura).
- **Voci registrate:** ogni frase ha la sua clip in `public/assets/voice/<lingua>/<nome>.mp3`, mono e senza effetto radio perché lo aggiunge `play`. `node tools/voices/script.mjs it tv` (oppure `en tv`, `en radio`) elenca nomi e testi. Se cambi o aggiungi un testo registra di nuovo la clip: il test `commentary` segnala solo quelle mancanti. Origine delle voci in `docs/SOURCES.md`.
- **Mappa in gara:** `drawMap(true)` disegna su `liveMap`. Il percorso resta in cache in `mapLayer` e si ridisegna solo se cambiano colori o dimensioni; ciò che si muove va disegnato dopo.
- **Tasto o pulsante:** attributo `data-act` e relativo `case` nel gestore dei clic; tasti nel gestore `keydown`; elenco dei comandi in `help`.

## Trappole

- `began` e `changed` consumano il cambio: un nome si legge una volta sola per fotogramma.
- Ogni testo passa da `txt(italiano, inglese)`; nell'HTML statico si usa `data-en`.
- `localStorage` ha il prefisso `cento27-`: usa `get` e `save`. Un salvataggio vecchio non ha i campi nuovi.
- Chi usa il telefono ha regole proprie in `style.css`, in fondo, nelle `@media`.

## Test

`controls` esegue `game.js` con un DOM finto che prende gli `id` da `index.html`, `sound` il motore e le voci, `commentary` che cosa si dice e quando, `steer` lo sterzo, `bench` la prova delle prestazioni, `assets` gli `id` doppi e i file mancanti. Per il telefono: `node tools/phone/browser.mjs`.
