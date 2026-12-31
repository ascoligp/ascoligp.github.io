# Multigiocatore

Questi file esistono **solo su `develop`**. Su `main` questa pagina serve a non cercarli: il gioco statico non deve contenerli.

| File | Cosa contiene | Nomi da cercare |
| --- | --- | --- |
| `src/net/protocol.js` | Formato dei messaggi, condiviso da browser e server | `encodeState`, `encodeSnap`, `decode`, `VERSION` |
| `src/net/client.js` | Connessione, orologio del server, riconnessione | `available`, `store` |
| `src/net/remote.js` | Auto degli altri: previsione, contatti | `predict`, `receive`, `follow`, `collide` |
| `src/ui/lobby.js` | Schermate delle stanze | `lobby`, `update`, `results` |
| `server/rooms.mjs` | Stanze, partenza, classifica | `attachRooms` |
| `test/net.cjs`, `test/rooms.mjs`, `test/lobby.cjs` | Rete simulata, server vero, schermate | |
| `tools/net/` | Giocatori finti per le prove di carico | `bots.mjs` |

Ogni browser simula la propria auto con la stessa `Session` del gioco singolo; il server smista e non simula. In una stanza `run.net` è valorizzato e `AP.remoteField` prende il posto degli avversari: quasi ogni regola di [gara](gara.md) ha un ramo per questo caso.

In gara la classifica con i nomi è `boardList`, disegnata da `hud` in `src/ui/lobby.js`. La torre TV di `src/ui/tower.js` resta nascosta.

La telecronaca di `src/ui/commentary.js` parla anche in una stanza, ma senza il giro veloce: `run.net` porta solo i tempi del proprio pilota.

Protocollo, limiti e fasi di una stanza: `docs/MULTIPLAYER.md` su `develop`. Se cambi il formato dei messaggi aumenta `VERSION`.
