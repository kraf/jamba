import * as G from './game.js'
import {loadGame, saveGame} from './store.js'

export const SKIP_AFTER_MS = 15_000

function shuffle(xs) {
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// Owns the game: applies moves, saves it and keeps it in step with the other players.
// Without `net`, everyone plays on this device.
export function createSession({room, net = null, onChange}) {
  let game = loadGame(room)
  if (!net && game?.over) game = null
  const offlineSince = new Map()

  const isOnline = player => !net || net.online().has(player.id)
  const isAlone = () => !!net && net.online().size === 1
  const seat = () => (net ? game.players.findIndex(p => p.id === net.me) : game.turn)
  const isMyTurn = () => !!game && !game.over && seat() === game.turn

  function trackPresence() {
    for (const player of net && game ? game.players : []) {
      if (isOnline(player)) offlineSince.delete(player.id)
      else if (!offlineSince.has(player.id)) {
        offlineSince.set(player.id, Date.now())
        setTimeout(onChange, SKIP_AFTER_MS + 50)
      }
    }
  }

  function changed() {
    trackPresence()
    onChange()
  }

  function replace(next) {
    game = next
    saveGame(room, game)
    changed()
  }

  function commit(next) {
    if (next === game) return
    const players = next.players.map(p => (p.out && isOnline(p) ? {...p, out: false} : p))
    replace({...next, players, seq: game.seq + 1})
    net?.publish(game)
  }

  function receive(incoming) {
    if (JSON.stringify(incoming) === JSON.stringify(game)) return
    if (G.isNewer(game, incoming)) net.publish(game)
    else replace(incoming)
  }

  const canPlay = () => isMyTurn() && !isAlone()

  function canSkip() {
    if (!net || !game || game.over || seat() < 0 || isAlone() || isOnline(G.current(game))) return false
    return Date.now() - offlineSince.get(G.current(game).id) >= SKIP_AFTER_MS
  }

  function start(players, cols) {
    replace(G.newGame(players, cols, Math.max(Date.now(), (game?.id ?? 0) + 1)))
    net?.publish(game)
  }

  const startOnline = cols => start(shuffle(net.people()).slice(0, G.MAX_PLAYERS), cols)

  // An outdated copy does no harm here: whoever has a newer one sends it back.
  if (net && game) net.publish(game)
  net?.listen({onChange: changed, onGame: receive})
  trackPresence()

  return {
    get game() {
      return game
    },
    isLocal: !net,
    me: net?.me,
    problem: () => net?.problem() ?? null,
    people: () => net.people(),
    seat,
    isOnline,
    isAlone,
    isMyTurn,
    canPlay,
    canSkip,
    play: (move, ...args) => canPlay() && commit(move(game, ...args)),
    skip: () => canSkip() && commit(G.skip(game)),
    start,
    startOnline,
    rematch: () => (net ? startOnline(game.cols) : start(game.players, game.cols))
  }
}
