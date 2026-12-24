import * as G from '../game.js'
import {settings} from '../store.js'
import {classes, h, mount} from './dom.js'
import {COLUMNS, rowLabel, rowName} from './labels.js'
import {tray} from './tray.js'

// What this player is looking at. Everything the others need to know is in the game.
const view = {turn: null, roll: null, seat: null, picked: null, hints: settings.get('hints', true)}

function refreshView(game) {
  const turn = `${game.id}:${game.turns}`
  const roll = `${turn}:${game.rolls}`
  const isNewTurn = turn !== view.turn
  if (isNewTurn) view.seat = null
  if (roll !== view.roll) view.picked = null
  if (game.called !== null) view.picked = {col: 'call', row: game.called}
  Object.assign(view, {turn, roll})
  return isNewTurn
}

export function table({session, redraw}) {
  const {game} = session
  const isNewTurn = refreshView(game)
  const update = changes => {
    Object.assign(view, changes)
    redraw()
  }

  const mine = session.seat()
  const front = view.seat ?? (mine >= 0 ? mine : game.turn)
  const beside = [view.seat, game.turn, (mine + 1) % game.players.length].find(seat => seat !== null && seat !== mine)
  const seats = [...new Set([mine, beside, front])].filter(seat => seat >= 0)

  mount(
    tabs({session, front, update}),
    h('div', {class: 'sheets'}, seats.map(seat => sheet({session, seat, isFront: seat === front, isMine: seat === mine, update}))),
    tray({session, view})
  )
  if (isNewTurn) document.querySelector('.tab.active')?.scrollIntoView({block: 'nearest', inline: 'nearest'})
}

const confirmLeave = ({isLocal}) =>
  confirm(
    isLocal
      ? 'Leave the game? It stays saved on this device.'
      : 'Leave the game? The others can continue without you. Open the same link to come back.'
  )

const tabs = ({session, front, update}) =>
  h(
    'nav',
    {class: 'tabs', 'aria-label': 'Players', 'data-key': 'tabs'},
    session.game.players.map((player, seat) => {
      const isOffline = !session.isOnline(player)
      const isActive = seat === session.game.turn && !session.game.over
      return h(
        'button',
        {
          type: 'button',
          'data-key': `tab-${seat}`,
          class: classes('tab', isActive && 'active', isOffline && 'offline'),
          'aria-pressed': String(seat === front),
          onclick: () => update({seat})
        },
        h('span', {class: 'tab-name'}, player.name),
        h('span', {class: 'tab-total'}, isOffline ? 'offline' : String(G.total(player)))
      )
    }),
    h('a', {class: 'tab leave', href: '#', 'data-key': 'leave', onclick: event => confirmLeave(session) || event.preventDefault()}, 'Leave')
  )

const hintsToggle = update =>
  h(
    'button',
    {
      type: 'button',
      class: 'hints',
      'data-key': 'hints',
      'aria-pressed': String(view.hints),
      'aria-label': 'Show possible scores',
      title: 'Show possible scores',
      onclick() {
        settings.set('hints', !view.hints)
        update({hints: !view.hints})
      }
    },
    view.hints ? 'Hints on' : 'Hints off'
  )

// The sum rows, by the row they follow.
const SUMS = {
  6: {part: 'numbers', title: '1 to 6, plus 30 from 60 up'},
  min: {part: 'range', title: '(Max − Min) × ones'},
  jamba: {part: 'combos', title: 'Trips to Jamba'}
}

function sheet({session, seat, isFront, isMine, update}) {
  const {game} = session
  const {cols} = game
  const player = game.players[seat]
  const sums = Object.fromEntries(cols.map(col => [col, G.subtotals(player.cells[col])]))

  const scoreRow = row =>
    h('tr', {}, h('th', {scope: 'row'}, rowLabel(row)), cols.map(col => cell({session, seat, col, row, update})))
  const sumRow = ({part, title}) =>
    h('tr', {class: 'sum'}, h('th', {scope: 'row', title}, 'Σ'), cols.map(col => h('td', {}, String(sums[col][part]))))

  return h(
    'section',
    {class: classes('pad sheet', isFront && 'front')},
    h('h2', {}, player.name, h('span', {}, String(G.total(player)))),
    h(
      'table',
      {},
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('td', {}, isMine && !game.over && hintsToggle(update)),
          cols.map(col => h('th', {scope: 'col', title: COLUMNS[col].help}, COLUMNS[col].label))
        )
      ),
      h('tbody', {}, G.ROWS.flatMap((name, row) => (SUMS[name] ? [scoreRow(row), sumRow(SUMS[name])] : [scoreRow(row)])))
    )
  )
}

function cell({session, seat, col, row, update}) {
  const {game} = session
  const {last} = game
  const value = game.players[seat].cells[col][row]
  const isCalled = seat === game.turn && col === 'call' && row === game.called
  const isLast = last?.player === seat && last.col === col && last.row === row
  const td = content => h('td', {class: classes(isCalled && 'called', isLast && 'last')}, content)

  if (value !== null) return td(h('span', {class: 'pen'}, String(value)))
  if (seat !== game.turn || !session.canPlay() || !G.canWrite(game, col, row)) return td()

  const isPicked = view.picked?.col === col && view.picked.row === row
  const points = view.hints ? String(G.score(G.ROWS[row], game.dice)) : ''
  return td(
    h(
      'button',
      {
        type: 'button',
        class: classes('cell', points && 'hint'),
        'data-key': `cell-${col}-${row}`,
        'aria-pressed': String(isPicked),
        'aria-label': `${rowName(row)}, ${col} column${points && `, ${points} points`}`,
        onclick: () => update({picked: isPicked ? null : {col, row}})
      },
      points
    )
  )
}
