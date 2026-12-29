# Multiplayer

One room holds 2 to 12 players, one car each. A room has a four-character code. The room server is part of `scripts/serve.mjs`: the page and the WebSocket share the same origin and port, so one Cloudflare Tunnel hostname carries both.

## Design

- **Authority.** Each browser simulates its own car with the same `Session` as a single-player race and resolves the contacts of that car only. The server owns the room, the grid, the start signal, the phase and the classification. It relays car states without simulating them. A modified client can therefore cheat: the server only rejects impossible messages and finish times that do not match its own clock.
- **Transport.** A Cloudflare Tunnel carries HTTP and WebSocket, not UDP, so WebRTC to the server and WebTransport are not available. TCP never drops a late packet, so the traffic is kept small and the queue short: every state replaces the one before it, and a client that falls behind gets fewer snapshots, not older ones.
- **Time.** All clients estimate the server clock from the round trips with the lowest latency. The start is an instant on that clock and race time runs on it.
- **Weather.** The changing weather is computed by each browser from a seed made of the room code and the round, so everyone gets the same showers.
- **Remote cars.** They are drawn where they are now, not where they were one buffer ago. A state is extrapolated along the track in track coordinates (distance, lateral offset, yaw), so a car follows the bends while it waits for the next packet. The correction of a new packet is spread over about 0.1 s.

## Endpoint

`GET /rooms` returns `{"v":3}`: the page uses it to find out whether multiplayer is available. On static hosting it fails and the button stays hidden. `ws(s)://host/rooms` opens the socket. Resolve both against `document.baseURI`.

Binary frames (clock, own state, snapshot) are defined in `src/net/protocol.js` as `AP.wire`. Both sides use that file. All other messages are JSON text frames with a type `t`.

## Client to server

| Message | Meaning |
| --- | --- |
| `{t:"create", v, name, car}` | Open a room and become its host. `v` is `AP.wire.VERSION`. `car` is a preference, 0–11. |
| `{t:"join", v, code, name, car, token?}` | Enter a room. With the `token` of an earlier `joined` the player takes back the same place. |
| `{t:"me", name?, car?}` | Change name or car. Lobby and results only. A car in use is ignored. |
| `{t:"settings", laps?, weather?, wear?, damage?}` | Host, lobby and results only. laps 1–12, weather 0–3, wear boolean, damage 0–2. |
| `{t:"start"}` | Host, lobby and results only, with at least two connected players. |
| `{t:"loaded"}` | The world is built and the car is on the grid. |
| `{t:"hit", p:[x,y,z], n:[x,y,z], v, h}` | A contact of the own car, for the body shell and the direction of the loose parts. `h` is null for a wall. |
| `{t:"finish", time, best}` | Race time with penalties, and best lap or null, in seconds. |
| `{t:"retire"}` | Leave the race and stay in the room. Also sent when a car with a broken arm or drive shaft has stopped. |
| `{t:"lobby"}` | Host, results only: back to the lobby. |
| `{t:"leave"}` | Leave the room now. |

## Server to client

| Message | Meaning |
| --- | --- |
| `{t:"joined", you, token, code}` | `you` is the player id, 0–11, fixed while the player is in the room. |
| `{t:"room", ...}` | The complete room, sent after `joined` and after each change. The client derives its screen from it. |
| `{t:"hit", id, p, n, v, h}` | Relayed contact of player `id`. |
| `{t:"error", code}` | `version`, `no-room`, `full`, `busy` (server at its limit), `not-enough` (start with one player). |

The room message:

```js
{ t: "room", code, phase,             // "lobby" | "loading" | "race" | "results"
  round,                              // increases at every start
  host,                               // player id
  settings: { laps, weather, wear, damage },
  grid: [playerId, ...],              // racers in grid order, [] in the lobby
  go: number | null,                  // start signal on the server clock in ms, known from phase "race"
  players: [{ id, name, car, connected,
    racing,                           // takes part in this round and has neither retired nor left
    loaded, finish, best }] }         // finish: seconds or null
```

Phases: `lobby` → (start) `loading` → (every connected racer has loaded, or 45 s) `race`, with `go` 8 s ahead → (every racer has finished, retired or left, or 90 s after the first finish) `results` → (host) `lobby` or a new start. The starting tyres are chosen from the end of the own loading to the start signal; without a choice they suit the weather. A player who enters during `loading` or `race` waits with `racing: false`.

A dropped connection keeps its place for 30 s with `connected: false`. The host role passes to the next connected player at once. An empty room closes.

A socket closed with code 4001 was replaced by a newer one of the same player, for example a duplicated tab, and does not reconnect. `finish`, `loaded` and `retire` are sent again after a reconnection until the room shows them. A finish time is checked against the last state received on track, so a line crossed offline keeps its time.

## Snapshots

A racer sends its state 30 times a second with the number of the last snapshot it received. The server collects the new states and broadcasts one snapshot per tick, 30 per second, to the racers. The buffer is built once and is the same for everyone. A client ignores its own entry. A car past the flag reports its time at once, slows down for about 3 s and receives snapshots for 5 s more. The proxy hides the send queue of the real connection, so the server measures the snapshots in flight from the acknowledgements: beyond 15 it sends one in three to that client until it catches up.

## Prediction and contacts

An entry carries the forward speed (negative in reverse) and the sideways speed, so a slide is extrapolated along the path of the car and not along its nose. It also carries the compound, the compound being fitted and the service time left: the pit crew of another player works from those. A car preferred by two players goes to the first one, and the second gets the other car of the same team if it is free. Cars race with the numbers of the grid, not with the personal number of the menu.

The constants are at the top of `src/net/remote.js`. A state is carried forward at full speed for at most 0.5 s, then the car slows down. After 1 s of silence the car is a ghost: it has no contacts and no slipstream. Each browser moves only its own car in a contact, by half of a side overlap or by the whole push when it is the car behind, so the two views together separate the pair. Dents are sent as `hit` messages by the owner of the car. The broken parts are bits in its state, so a lost message or a reconnection cannot leave the views different. A car that retires with realistic damage is marked in its state while it rolls to a stop. Then its owner sends `retire`, the others take it off the track, and its driver sees the standings while the race goes on.

`test/net.cjs` measures the difference between the shown and the true position on a simulated network with 60 ± 30 ms one way. `test/rooms.mjs` runs the server on real sockets.

## Limits

50 rooms, 300 sockets, 1 KB per message, about 90 messages a second per socket. Rooms live in memory: restarting the server closes them. The server broadcasts from one process, and the traffic of a room grows with the square of its players.
