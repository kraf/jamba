# Jamba

Jamb (Yamb), the Balkan dice game, in the browser for two to ten players. Inspired by [Jambalaja on PlayToy](https://playtoy.tportal.hr/jambalaja/rules/122), which seats two.

**Play: https://jamba.kraftygames.workers.dev**

Create a room, send the link, start. The room keeps the game for 30 days after the last move, so players don't have to be there at the same time. "Play on one device" needs no connection.

It runs in mobile browsers, and "Add to Home Screen" installs it like an app. Phones drop the connection when the screen locks or you switch apps. It comes back when you return.

## Rules

On your turn, roll five dice up to three times. Keep any dice you like between rolls, then write the result in one empty cell. A row that doesn't match scores 0. The game ends when all sheets are full. The highest total wins.

| Column | Order |
| --- | --- |
| ↓ Down | From 1 down to Jamba |
| ↑ Up | From Jamba up to 1 |
| ↕ Free | Any |
| Call | Name the row after your first roll. You must then write in that cell. |

| Row | Score |
| --- | --- |
| 1 to 6 | Sum of the dice with that number. 30 extra if the six rows reach 60. |
| Max, Min | Sum of all dice. The section scores (Max − Min) × the column's ones, never below 0. |
| Trips | Three of a kind + 10 |
| Straight | 1–5: 30, 2–6: 40 |
| Full | Three and two of a kind: sum + 30 |
| Poker | Four of a kind + 40 |
| Jamba | Five of a kind + 50 |

PlayToy's optional fifth column, "Objava", is not implemented.

## How it works

The page is static. Each room is a [Durable Object](https://developers.cloudflare.com/durable-objects/) on Cloudflare: it holds the game, checks every move, rolls the dice and sends the result to everyone in the room. It sleeps between messages, so an idle room costs nothing.

A random key in the browser's storage proves who a player is. The others only see a hash of it. Clearing the storage loses the seat.

## Development

No build step: the browser and the server load the files as they are.

| File | Job |
| --- | --- |
| `public/src/game.js` | The rules, used by both sides. Every move takes a game and returns a new one. |
| `public/src/session.js` | What the page knows about a game and what its player may do, online or on one device. |
| `public/src/net.js` | The connection to the room. |
| `public/src/store.js` | What the browser remembers. |
| `public/src/leave.js` | Asks before the Leave button or the back button ends a game. |
| `public/src/other-tab.js` | Notices when the same room is open in two tabs. |
| `public/src/ui/` | Draws the session and passes on clicks. |
| `public/src/main.js` | Reads the address and connects the parts. |
| `server/room.js` | Who may do what in a room. |
| `server/worker.js` | The Worker and the Durable Object: connections, storage, who is online. |
| `cloudflare.config.ts`, `scripts/cloud.js` | The setup on Cloudflare. A new module of the server goes into `MODULES`. |

```sh
npm install
npm start        # the game in Cloudflare's runtime, on http://localhost:8787
npm test
npm run e2e      # plays it in a browser, needs `npx playwright install chromium`
npm run deploy   # needs `npx cf auth login` once
```

If the messages or the format of a game change, raise `PROTOCOL` in `public/src/protocol.js`. Open pages are then told to reload.

## License

MIT. The fonts keep their own licenses, in `public/fonts/`.
