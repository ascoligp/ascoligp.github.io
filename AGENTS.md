# Ascoli GP

Regole per chi lavora sul repository, inclusi gli agenti. Prima di modificare file, controlla `git status -sb`, il branch di partenza e la destinazione della PR. Conserva le modifiche locali e rispetta i branch riservati ad altri. Non cambiare branch in una cartella condivisa mentre altri ci lavorano. Usa un worktree separato per ogni incarico concorrente.

## Scegli la destinazione prima di scrivere codice

| Modifica | Base aggiornata e destinazione PR | Esempio |
| --- | --- | --- |
| Gioco statico pubblicabile | `main` | `game/ai-frenata` |
| Multiplayer e servizi | `develop` | `mp/danni-remoti` |
| Allineamento del multiplayer al gioco pubblico | Branch di integrazione da `develop`, PR verso `develop` | `sync/main-into-develop` |
| Sito pubblico | `gh-pages` riceve soltanto il contenuto di `dist/` verificato da `main` | Nessuno sviluppo su questo branch |

- Lavora su un branch dedicato partendo dall'ultimo commit remoto della base scelta. I nomi sono esempi. Con un nome assegnato dall'ambiente verifica comunque la base.
- Su `main` il gioco deve funzionare da hosting statico. Tieni stanze, lobby, WebSocket, server, servizi e dipendenze di rete su `develop`. Anche il client multiplayer resta lì.
- Per una funzione mista separa le PR. Per esempio, implementa danni locali e test su una base `main`. Integra poi quei commit in `develop` e aggiungi la replica dei danni in rete nella PR multiplayer.
- Se il lavoro esiste già su `develop`, porta su un nuovo branch da `main` i soli commit autonomi con `git cherry-pick -x`. Per commit misti estrai solo la parte indipendente e cita il commit di origine. Controlla prima se il problema è già risolto su `main`.
- Evita merge complessivi da `develop` verso `main`. Per sincronizzare nell'altro senso unisci `origin/main` sul branch di integrazione da `origin/develop`, risolvi i conflitti e proponi una PR verso `develop` con merge commit per conservare la storia comune. Non riscrivere la storia condivisa e non forzare i push.

## Mappa del codice

Prima di cercare nel codice apri la pagina che riguarda l'incarico: dice in quali file guardare, che cosa ne dipende e quali test eseguire. Poi leggi solo i file che servono.

| Pagina | Quando aprirla |
| --- | --- |
| [gara](docs/wiki/gara.md) | Giri, tempi, gomme, meteo, DRS, soste, bandiere, avversari |
| [fisica](docs/wiki/fisica.md) | Guida, sterzo, aiuti, urti e danni |
| [pista](docs/wiki/pista.md) | Tracciato, larghezze, pendenze, cordoli, dati geografici |
| [grafica](docs/wiki/grafica.md) | Auto, città, squadre ai box, telecamere, nuovi moduli e immagini |
| [interfaccia](docs/wiki/interfaccia.md) | Menu, impostazioni, telemetria, mappa, comandi, audio |
| [multigiocatore](docs/wiki/multigiocatore.md) | Stanze, server e rete, solo su `develop` |
| [verifiche](docs/wiki/verifiche.md) | Test, build, pubblicazione, regole di questa mappa |

**Prima di ogni merge** su `main` o `develop`, e prima di aprire una PR, esegui `node scripts/wiki.mjs --base origin/<branch di destinazione>` sul branch da unire. Se elenca pagine da rileggere, correggile nella stessa PR. Se sono ancora esatte scrivilo in un commit come spiega [verifiche](docs/wiki/verifiche.md).

## Verifica e consegna

1. Controlla il diff rispetto alla base della PR, ad esempio `git diff --stat origin/main...HEAD`. Segnala eventuali sovrapposizioni con altri lavori, specialmente in fisica, UI e rendering.
2. Usa la versione di Node indicata in `package.json` o successiva. Esegui `npm ci` se necessario e `npm run verify` sul risultato integrato. Su `develop` includi anche i test di rete, stanze e lobby. Per modifiche visive o ai comandi prova la scena interessata e dichiara i dispositivi effettivamente verificati.
3. Nella PR indica base, cosa cambia, test eseguiti ed eventuali dipendenze da altre PR. Pubblica o integra sui branch condivisi solo se il mandato lo prevede. Non modificare PR, branch altrui o impostazioni del repository senza incarico.

## Pubblicazione su GitHub Pages

Solo per un rilascio autorizzato. Parti da un checkout pulito di `main` aggiornato, esegui `npm run verify` e poi `node scripts/check-pages.mjs`. Se uno dei controlli fallisce, correggi il problema prima di pubblicare.

In un worktree separato aggiornato da `origin/gh-pages`, pubblica alla radice il contenuto di `dist/`, inclusi i file nascosti. Verifica le rimozioni e conserva un eventuale `CNAME` di produzione. Non includere sorgenti esterni alla build, test, strumenti, segreti o file di lavoro. Controlla il diff prima del push, evita il force push e verifica il deployment e i file sul sito pubblico. Nessun deploy da `develop` o dai branch di lavoro.
