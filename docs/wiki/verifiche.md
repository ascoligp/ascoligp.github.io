# Test, build e pubblicazione

`npm run verify` fa build, tutti i test e un controllo del sito servito: circa un minuto. Mentre lavori esegui solo i test interessati, per esempio `node test/race.cjs`: ognuno è indipendente. `verify` serve una volta, alla fine.

| File | Cosa verifica |
| --- | --- |
| `test/race.cjs` | Pista, larghezze, distanza dagli edifici, meteo, sosta, DRS, scia, tagli |
| `test/traffic.cjs` | Avversari, coda ai box, settori, qualifiche |
| `test/flags.cjs` | Bandiere, sospensione, ripartenza |
| `test/handling.cjs`, `test/dynamics.cjs`, `test/chassis.cjs` | Guida, urti, sospensioni, cordoli |
| `test/gearbox.cjs`, `test/steer.cjs` | Cambio e sterzo analogico |
| `test/breakage.cjs`, `test/body.cjs`, `test/debris.cjs` | Rotture, deformazione, frammenti |
| `test/scene.cjs` | Scena completa senza GPU: città, terreno, squadre ai box |
| `test/aerial.cjs` | Elicottero e droni |
| `test/effects.cjs` | Fumo, spruzzi, segni, asfalto e colori |
| `test/bench.cjs` | Prova `?bench` con un renderer finto |
| `test/controls.cjs` | Interfaccia con DOM finto: menu, comandi, riquadro della qualifica, classifica in gara |
| `test/sound.cjs` | Suono del motore, clip di telecronaca e radio |
| `test/commentary.cjs` | Telecronaca e team radio: frasi, eventi, precedenze |
| `test/assets.mjs` | File pubblici, immagini ammesse, crediti, piè di pagina |
| `test/wiki.mjs` | Il controllo della wiki, avviato da `test/assets.mjs` |
| `scripts/build.mjs`, `scripts/version-assets.mjs` | Copia in `dist/` solo ciò che è elencato |
| `scripts/serve.mjs` | Server locale; con `--check` confronta ogni file |
| `scripts/check-pages.mjs` | Controllo prima del rilascio, solo da `main` pulito |
| `scripts/wiki.mjs` | Controllo di queste pagine |
| `scripts/wiki-hook.mjs` | Lo esegue prima che Claude Code unisca una PR |
| `tools/phone/` | Telefono simulato: `lab.cjs` misura la guida, `browser.mjs` prova la pagina vera |
| `tools/keyboard.cjs` | Pilota simulato con tasti acceso/spento, per misurare urti e testacoda da tastiera |

Un test nuovo va aggiunto a `scripts.test` in `package.json`, altrimenti `verify` non lo esegue.

## Tenere aggiornata la wiki

Le tabelle con intestazione **File** dicono quali file descrive ogni pagina. `node scripts/wiki.mjs` fallisce se un file di `src`, `server`, `scripts` o `test` non compare in nessuna pagina, se una pagina cita un file che non c'è più o un nome che non è più in quei file.

Con `--base origin/main` elenca anche le pagine da rileggere: quelle i cui file sono cambiati senza che la pagina sia stata toccata. Guarda solo i commit: eseguilo dopo aver fatto il commit. Rileggi le differenze, poi:

- se la pagina non è più esatta, correggila nella stessa PR;
- se è ancora esatta, aggiungi in fondo a un messaggio di commit la riga `Wiki-ok: gara, fisica` con i nomi delle pagine.

Scrivi solo ciò che fa risparmiare ricerche: dove si trova una cosa, che cosa ne dipende, che cosa inganna. Niente numeri di riga e niente storia delle modifiche. Una pagina resta sotto i 6.000 caratteri.
