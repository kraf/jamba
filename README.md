# Jamba

Jamb (Yamb), the Balkan dice game, in the browser for two to ten players. Inspired by [Jambalaja on PlayToy](https://playtoy.tportal.hr/jambalaja/rules/122), which seats two.

**Play: https://kraf.github.io/jamba/**

Create a room, send the link, start. "Play on one device" works without a connection between players.

It runs in mobile browsers, and "Add to Home Screen" installs it like an app. Phones drop the connection when the screen locks or you switch apps. The game rejoins the room when you return.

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

There is no game server. [Trystero](https://github.com/dmotz/trystero) finds the other players through public Nostr relays, then the browsers connect directly over WebRTC. Every player holds a copy of the game, so a refresh or a player leaving doesn't end it.

- Some networks (strict firewalls, some mobile carriers) block direct connections. Fixing that takes a TURN server, set through `turnConfig` in `net.js`.
- Players in a room can see each other's IP addresses, as with any direct connection.
- Each browser rolls its own dice, so a player with developer tools can cheat. Play with friends.

## Development

No build step.

| File | Job |
| --- | --- |
| `src/game.js` | The rules. Every move takes a game and returns a new one. |
| `src/session.js` | Owns the current game, applies moves and keeps it in step with the other players. |
| `src/net.js` | The connection to the other players. |
| `src/store.js` | What the browser remembers. |
| `src/leave.js` | Asks before the Leave button or the back button ends a game. |
| `src/other-tab.js` | Notices when the same room is open in two tabs. |
| `src/ui/` | Draws the session and passes on clicks. |
| `src/main.js` | Reads the address and connects the parts. |

When you publish a change, raise every `?v=` in `index.html`. If the format of a game changes, also raise the number in `APP_ID` in `net.js`.

```sh
npm start   # http://localhost:8000
npm test
```

`npm install && npm run vendor` rebuilds `vendor/trystero.js`.

## License

MIT. Bundled libraries and fonts keep their own licenses, in `vendor/` and `fonts/`.
