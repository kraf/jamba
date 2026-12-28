import * as G from './game.js'
import {connect} from './net.js'
import {loadGame, saveGame} from './store.js'

// A session is what the page knows about a game and what its player may do. Both kinds look the same to the UI.

// Everyone plays on this device.
export function localSession({onChange}) {
  let game = loadGame()
  if (game?.over) game = null

  function replace(next) {
    if (next === game) return
    game = next
    saveGame(game)
    onChange()
  }

  const start = (players, cols) => replace(G.newGame(players, cols, Date.now()))

  return {
    get game() {
      return game
    },
    isLocal: true,
    problem: () => null,
    seat: () => game.turn,
    isOnline: () => true,
    isMyTurn: () => !game.over,
    canPlay: () => !game.over,
    canSkip: () => false,
    canRematch: () => true,
    play: (move, ...args) => replace(G.play(game, move, args)),
    start,
    rematch: () => start(game.players, game.cols)
  }
}

// The server has the game and decides about every move. This side shows it and asks.
export function onlineSession({code, hello, onChange}) {
  let state = null
  let skipAt = Infinity
  let skipTimer = null

  function receive(next) {
    state = next
    clearTimeout(skipTimer)
    skipAt = state.skipIn === null ? Infinity : Date.now() + state.skipIn
    if (state.skipIn) skipTimer = setTimeout(onChange, state.skipIn + 50)
    onChange()
  }

  const net = connect(code, {hello, onState: receive, onChange})
  const problem = net.problem
  const seat = () => state.game.players.findIndex(p => p.id === state.me)
  const isOnline = player => state.people.some(p => p.id === player.id)
  const isMyTurn = () => !!state?.game && !state.game.over && seat() === state.game.turn
  const start = cols => net.send({t: 'start', cols})
  const at = () => G.moment(state.game)

  return {
    get game() {
      return state?.game ?? null
    },
    get me() {
      return state?.me
    },
    isLocal: false,
    isReady: () => !!state,
    problem,
    people: () => state.people,
    seat,
    isOnline,
    isMyTurn,
    canPlay: () => isMyTurn() && !problem(),
    canSkip: () => seat() >= 0 && !isMyTurn() && !problem() && Date.now() >= skipAt,
    canRematch: () => state.people.length > 1 && !problem(),
    play: (move, ...args) => net.send({t: 'play', move, args, at: at()}),
    skip: () => net.send({t: 'skip', at: at()}),
    start,
    rematch: () => start(state.game.cols)
  }
}
