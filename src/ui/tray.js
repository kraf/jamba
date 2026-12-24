import * as G from '../game.js'
import {announce, button, classes, h} from './dom.js'
import {rowName} from './labels.js'

const PIPS = [[], [5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]]
const TUMBLE_MS = 700
const ALONE = 'No other player is connected. The game continues when someone is back.'

let tumble = {roll: null, at: -Infinity}

// Notices a new roll. The first look at a game, as after a refresh, isn't one.
function trackRoll({id, turns, rolls}) {
  const roll = `${id}:${turns}:${rolls}`
  if (roll === tumble.roll) return
  tumble = {roll, at: tumble.roll && rolls ? performance.now() : -Infinity}
}

// `view` is what the player picked and whether they want hints.
export function tray({session, view}) {
  const {game} = session
  trackRoll(game)
  return game.over ? results(session) : turn(session, view)
}

function turn(session, view) {
  const problem = session.problem()
  const text = status(session, view)
  announce(text)
  return h(
    'footer',
    {class: 'tray'},
    problem && h('p', {class: 'problem'}, problem),
    h('p', {class: 'status'}, text),
    h('div', {class: 'dice'}, G.DICE.map(i => die(session, i))),
    h('div', {class: 'actions'}, actions(session, view))
  )
}

function status(session, {picked}) {
  const {game} = session
  const {name} = G.current(game)
  if (session.isAlone()) return ALONE
  if (!session.isMyTurn()) return othersTurn(session)
  if (!game.rolls) return session.isLocal ? `${name}, roll the dice.` : 'Your turn. Roll the dice.'
  if (game.called !== null) return `You called ${rowName(game.called)}.`
  if (G.mustCall(game)) return 'Only the Call column is left. Pick a row to call.'
  if (picked?.col === 'call') return 'Call it to keep rolling, or write it now.'
  if (!G.canRoll(game)) return 'Pick a cell to write in.'
  return 'Tap dice to keep them, or pick a cell to write in.'
}

function othersTurn({game, isOnline}) {
  const player = G.current(game)
  if (!isOnline(player)) return `${player.name} is offline.`
  const {last} = game
  const news = last ? `${game.players[last.player].name} wrote ${last.value} in ${rowName(last.row)}. ` : ''
  const now = game.called === null ? 'is playing' : `called ${rowName(game.called)}`
  return `${news}${player.name} ${now}.`
}

function actions(session, {picked, hints}) {
  const {game} = session
  if (session.canSkip()) return [button(`Continue without ${G.current(game).name}`, () => session.skip(), {'data-key': 'skip'})]
  if (!session.canPlay()) return []

  const buttons = []
  if (picked?.col === 'call' && G.canCall(game, picked.row)) {
    // No roll button here: a picked row looks called, but isn't yet.
    buttons.push(button(`Call ${rowName(picked.row)}`, () => session.play(G.call, picked.row), {class: 'primary', 'data-key': 'call'}))
  } else if (G.canRoll(game)) {
    buttons.push(
      button(game.rolls ? `Roll again (${3 - game.rolls} left)` : 'Roll', () => session.play(G.roll), {
        class: 'primary',
        'data-key': 'roll',
        disabled: game.held.length === G.DICE.length
      })
    )
  }
  if (picked) {
    const points = hints ? `${G.score(G.ROWS[picked.row], game.dice)} ` : ''
    buttons.push(
      button(`Write ${points}in ${rowName(picked.row)}`, () => session.play(G.write, picked.col, picked.row), {
        class: 'write',
        'data-key': 'write'
      })
    )
  }
  return buttons
}

function die(session, i) {
  const {game} = session
  const value = game.dice?.[i]
  const isHeld = game.held.includes(i)
  const elapsed = performance.now() - tumble.at
  const isTumbling = !isHeld && elapsed < TUMBLE_MS
  return h(
    'button',
    {
      type: 'button',
      class: classes('die', !value && 'blank'),
      'data-key': `die-${i}`,
      'aria-pressed': String(isHeld),
      'aria-label': value ? `Die ${i + 1}: ${value}${isHeld ? ', kept' : ''}` : `Die ${i + 1}, not rolled`,
      disabled: !session.canPlay() || !G.canHold(game),
      onclick: () => session.play(G.hold, i)
    },
    // The negative delay lets the animation carry on when the page redraws halfway.
    h(
      'span',
      {class: classes('face', isTumbling && 'tumble'), style: isTumbling && `--elapsed: ${-Math.round(elapsed)}ms`},
      PIPS[value ?? 0].map(position => h('i', {class: `pip p${position}`}))
    )
  )
}

function results(session) {
  const {players} = session.game
  const ranked = players.map(p => ({name: p.name, total: G.total(p)})).sort((a, b) => b.total - a.total)
  const winners = ranked.filter(p => p.total === ranked[0].total).map(p => p.name)
  const isSolo = ranked.length === 1
  const headline = isSolo ? `${ranked[0].total} points` : winners.length > 1 ? `Tie: ${winners.join(', ')}` : `${winners[0]} wins`
  announce(headline)
  return h(
    'footer',
    {class: 'tray'},
    h(
      'div',
      {class: 'results'},
      h('h2', {}, headline),
      !isSolo && h('ol', {}, ranked.map(p => h('li', {}, h('span', {}, p.name), h('b', {}, String(p.total)))))
    ),
    h(
      'div',
      {class: 'actions'},
      button('Play again', () => session.rematch(), {class: 'primary', 'data-key': 'again', disabled: session.isAlone()})
    )
  )
}
