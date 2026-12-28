export const ROWS = ['1', '2', '3', '4', '5', '6', 'max', 'min', 'trips', 'straight', 'full', 'poker', 'jamba']
export const COLS = ['down', 'up', 'free', 'call']
export const MAX_PLAYERS = 10
export const MAX_NAME = 20
export const DICE = [0, 1, 2, 3, 4]

const [ONES, MAX, MIN, TRIPS] = ['1', 'max', 'min', 'trips'].map(row => ROWS.indexOf(row))

const sum = xs => xs.reduce((a, b) => a + b, 0)
const cryptoRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

export function score(row, dice) {
  const counts = [0, 0, 0, 0, 0, 0, 0]
  for (const d of dice) counts[d]++
  const ofAKind = n => counts.findIndex(c => c >= n)
  const total = sum(dice)

  switch (row) {
    case 'max':
    case 'min':
      return total
    case 'trips':
      return ofAKind(3) > 0 ? ofAKind(3) * 3 + 10 : 0
    case 'straight':
      if (counts.slice(2, 6).some(c => c !== 1)) return 0
      return counts[6] ? 40 : 30
    case 'full':
      return counts.includes(3) && counts.includes(2) ? total + 30 : 0
    case 'poker':
      return ofAKind(4) > 0 ? ofAKind(4) * 4 + 40 : 0
    case 'jamba':
      return ofAKind(5) > 0 ? total + 50 : 0
    default:
      return counts[row] * row
  }
}

export function subtotals(cells) {
  const numbers = sum(cells.slice(ONES, MAX))
  const [ones, max, min] = [cells[ONES], cells[MAX], cells[MIN]]
  const complete = [ones, max, min].every(c => c !== null)
  return {
    numbers: numbers >= 60 ? numbers + 30 : numbers,
    range: complete ? Math.max(0, max - min) * ones : 0,
    combos: sum(cells.slice(TRIPS))
  }
}

export const total = player => sum(Object.values(player.cells).flatMap(c => Object.values(subtotals(c))))

export function newGame(players, cols, id) {
  return {
    id,
    cols,
    players: players.map(p => ({
      id: p.id,
      name: p.name,
      out: false,
      cells: Object.fromEntries(cols.map(c => [c, ROWS.map(() => null)]))
    })),
    turn: 0,
    turns: 0,
    rolls: 0,
    dice: null,
    held: [],
    called: null,
    last: null,
    over: false
  }
}

export const current = g => g.players[g.turn]

const isFull = p => Object.values(p.cells).every(c => !c.includes(null))

export function canWrite(g, col, row) {
  const cells = current(g).cells[col]
  if (g.over || !g.rolls || !cells || !isRow(row) || cells[row] !== null) return false
  if (g.called !== null) return col === 'call' && row === g.called
  switch (col) {
    case 'down':
      return cells.indexOf(null) === row
    case 'up':
      return cells.lastIndexOf(null) === row
    case 'call':
      return g.rolls === 1
    default:
      return true
  }
}

export const canCall = (g, row) => g.called === null && canWrite(g, 'call', row)

export const mustCall = g =>
  g.rolls === 1 &&
  g.called === null &&
  Object.entries(current(g).cells).every(([col, cells]) => col === 'call' || !cells.includes(null))

export const canRoll = g => !g.over && g.rolls < 3 && !mustCall(g)

export const canHold = g => g.rolls > 0 && canRoll(g)

export function hold(g, die) {
  if (!canHold(g) || !DICE.includes(die)) return g
  return {...g, held: g.held.includes(die) ? g.held.filter(d => d !== die) : [...g.held, die]}
}

export function roll(g, random = cryptoRandom) {
  if (!canRoll(g) || g.held.length === DICE.length) return g
  const dice = DICE.map(i => (g.held.includes(i) ? g.dice[i] : 1 + Math.floor(random() * 6)))
  return {...g, dice, rolls: g.rolls + 1}
}

export const call = (g, row) => (canCall(g, row) ? {...g, called: row} : g)

export function write(g, col, row) {
  if (!canWrite(g, col, row)) return g
  const next = structuredClone(g)
  const value = score(ROWS[row], g.dice)
  current(next).cells[col][row] = value
  next.last = {player: g.turn, col, row, value}
  return advance(next)
}

// The skipped player keeps their sheet and catches up at the end if they return.
export function skip(g) {
  const next = structuredClone(g)
  current(next).out = true
  return advance(next)
}

function advance(g) {
  const next = {...g, turns: g.turns + 1, rolls: 0, dice: null, held: [], called: null}
  const {length} = g.players
  const order = Array.from({length}, (_, i) => (g.turn + 1 + i) % length)
  const turn = order.find(i => !g.players[i].out && !isFull(g.players[i]))
  return turn === undefined ? {...next, over: true} : {...next, turn}
}

const MOVES = {hold, roll: g => roll(g), call, write}

// Moves also come from other people's browsers. One that isn't allowed returns the same game.
export const play = (g, move, args) => (Object.hasOwn(MOVES, move) && Array.isArray(args) ? MOVES[move](g, ...args) : g)

// Changes with every roll and turn.
export const moment = g => `${g.id}:${g.turns}:${g.rolls}`

const isInt = (x, min, max) => Number.isInteger(x) && x >= min && x <= max
const isCount = x => isInt(x, 0, Number.MAX_SAFE_INTEGER)
const isListOf = (xs, isItem, length) => Array.isArray(xs) && (length === undefined || xs.length === length) && xs.every(isItem)
const isDistinct = xs => new Set(xs).size === xs.length
const isRow = x => isInt(x, 0, ROWS.length - 1)
const isCell = x => x === null || isInt(x, 0, 80)

const isPlayer = (p, cols) =>
  typeof p?.id === 'string' &&
  typeof p.name === 'string' &&
  p.name.length <= MAX_NAME &&
  typeof p.out === 'boolean' &&
  !!p.cells &&
  Object.keys(p.cells).length === cols.length &&
  cols.every(c => isListOf(p.cells[c], isCell, ROWS.length))

// For games from the browser's storage, which can hold anything.
export function isGame(g) {
  if (!g || !isListOf(g.cols, c => COLS.includes(c)) || !g.cols.length || !isDistinct(g.cols)) return false
  if (!isListOf(g.players, p => isPlayer(p, g.cols)) || !isInt(g.players.length, 1, MAX_PLAYERS)) return false
  const isSeat = x => isInt(x, 0, g.players.length - 1)
  return (
    [g.id, g.turns].every(isCount) &&
    typeof g.over === 'boolean' &&
    isSeat(g.turn) &&
    isInt(g.rolls, 0, 3) &&
    (g.rolls ? isListOf(g.dice, d => isInt(d, 1, 6), DICE.length) : g.dice === null) &&
    isListOf(g.held, d => DICE.includes(d)) &&
    isDistinct(g.held) &&
    (g.rolls > 0 || !g.held.length) &&
    (g.called === null || (isRow(g.called) && g.cols.includes('call'))) &&
    (g.last === null || (isSeat(g.last?.player) && isRow(g.last.row) && g.cols.includes(g.last.col) && isInt(g.last.value, 0, 80)))
  )
}
