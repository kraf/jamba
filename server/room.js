import * as G from '../public/src/game.js'

export const SKIP_AFTER_MS = 15_000

function shuffle(xs) {
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// How long until the current player can be skipped, or null while they are here.
export function skipIn(game, people, seen, now) {
  if (!game || game.over || people.some(p => p.id === G.current(game).id)) return null
  return Math.max(0, (seen[G.current(game).id] ?? 0) + SKIP_AFTER_MS - now)
}

// Skipped players take part again as soon as they return.
export function letBack(game, people) {
  const isBack = p => p.out && people.some(({id}) => id === p.id)
  return game?.players.some(isBack) ? {...game, players: game.players.map(p => (isBack(p) ? {...p, out: false} : p))} : game
}

// What a message does to the game. One that isn't allowed, or comes too late, returns the same game.
export function answer(game, message, {me, people, seen, now}) {
  const isPlaying = !!game && !game.over
  if (message.t === 'start') {
    const cols = Array.isArray(message.cols) ? G.COLS.filter(c => message.cols.includes(c)) : []
    if (isPlaying || people.length < 2 || !cols.length) return game
    return G.newGame(shuffle(people).slice(0, G.MAX_PLAYERS), cols, now)
  }
  if (!isPlaying || message.at !== G.moment(game)) return game
  if (message.t === 'play' && G.current(game).id === me) return G.play(game, message.move, message.args)
  if (message.t === 'skip' && game.players.some(p => p.id === me) && skipIn(game, people, seen, now) === 0) return G.skip(game)
  return game
}
