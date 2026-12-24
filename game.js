export const ROWS = ['1', '2', '3', '4', '5', '6', 'max', 'min', 'trips', 'straight', 'full', 'poker', 'jamba']
export const COLS = ['down', 'up', 'free', 'call']
export const MAX_PLAYERS = 10

const sum = xs => xs.reduce((a, b) => a + b, 0)
const defaultRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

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
  const numbers = sum(cells.slice(0, 6))
  const [ones, max, min] = [cells[0], cells[6], cells[7]]
  const complete = [ones, max, min].every(c => c !== null)
  return {
    numbers: numbers >= 60 ? numbers + 30 : numbers,
    range: complete ? Math.max(0, max - min) * ones : 0,
    combos: sum(cells.slice(8))
  }
}

export const total = player => sum(Object.values(player.cells).flatMap(c => Object.values(subtotals(c))))

export function newGame(players, cols, id) {
  return {
    id,
    seq: 0,
    cols,
    players: players.map(p => ({
      id: p.id,
      name: p.name,
      out: false,
      cells: Object.fromEntries(cols.map(c => [c, ROWS.map(() => null)]))
    })),
    turn: 0,
    rolls: 0,
    dice: null,
    called: null,
    last: null,
    over: false
  }
}

export const current = g => g.players[g.turn]

export const turnKey = g =>
  [g.id, g.turn, sum(g.players.map(p => Object.values(p.cells).flat().filter(c => c !== null).length))].join(':')
const isFull = p => Object.values(p.cells).every(c => !c.includes(null))

export function canWrite(g, col, row) {
  const cells = current(g).cells[col]
  if (g.over || !g.rolls || !cells || cells[row] !== null) return false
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

export function roll(g, held = [], random = defaultRandom) {
  if (!canRoll(g) || (g.rolls && held.length > 4)) return g
  const dice = Array.from({length: 5}, (_, i) =>
    g.rolls && held.includes(i) ? g.dice[i] : 1 + Math.floor(random() * 6)
  )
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
  Object.assign(g, {rolls: 0, dice: null, called: null})
  const n = g.players.length
  for (let i = 1; i <= n; i++) {
    const turn = (g.turn + i) % n
    if (!g.players[turn].out && !isFull(g.players[turn])) return {...g, turn}
  }
  return {...g, over: true}
}

export const isNewer = (a, b) => !!a && (!b || a.id > b.id || (a.id === b.id && a.seq > b.seq))

const isInt = (x, min, max) => Number.isInteger(x) && x >= min && x <= max
const isCell = c => c === null || isInt(c, 0, 80)

export const isGame = g =>
  !!g &&
  Number.isSafeInteger(g.id) &&
  Number.isSafeInteger(g.seq) &&
  Array.isArray(g.cols) &&
  g.cols.length > 0 &&
  g.cols.every(c => COLS.includes(c)) &&
  Array.isArray(g.players) &&
  isInt(g.players.length, 1, MAX_PLAYERS) &&
  g.players.every(
    p =>
      typeof p?.id === 'string' &&
      typeof p.name === 'string' &&
      p.cells &&
      Object.keys(p.cells).length === g.cols.length &&
      g.cols.every(c => p.cells[c]?.length === ROWS.length && Array.from(p.cells[c]).every(isCell))
  ) &&
  isInt(g.turn, 0, g.players.length - 1) &&
  isInt(g.rolls, 0, 3) &&
  (g.rolls ? g.dice?.length === 5 && Array.from(g.dice).every(d => isInt(d, 1, 6)) : g.dice === null) &&
  (g.called === null || isInt(g.called, 0, ROWS.length - 1)) &&
  (g.last === null || (isInt(g.last?.player, 0, g.players.length - 1) && isInt(g.last.row, 0, ROWS.length - 1)))
