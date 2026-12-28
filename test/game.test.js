import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from '../public/src/game.js'

const {ROWS, COLS} = G
const row = name => ROWS.indexOf(name)
const game = (n = 2, cols = COLS) =>
  G.newGame(Array.from({length: n}, (_, i) => ({id: `p${i}`, name: `P${i}`})), cols, 1)
const withDice = (g, dice, rolls = 1) => ({...g, dice, rolls})

test('scores every row', () => {
  const cases = [
    ['6', [6, 6, 6, 3, 1], 18],
    ['1', [2, 3, 4, 5, 6], 0],
    ['max', [6, 6, 5, 5, 4], 26],
    ['min', [1, 1, 2, 2, 3], 9],
    ['trips', [4, 4, 4, 5, 6], 22],
    ['trips', [4, 4, 4, 4, 4], 22],
    ['trips', [4, 4, 1, 5, 6], 0],
    ['straight', [5, 4, 3, 2, 1], 30],
    ['straight', [2, 3, 4, 5, 6], 40],
    ['straight', [1, 2, 3, 4, 6], 0],
    ['straight', [2, 3, 4, 5, 5], 0],
    ['full', [3, 3, 3, 5, 5], 49],
    ['full', [3, 3, 3, 3, 3], 0],
    ['full', [3, 3, 3, 3, 5], 0],
    ['poker', [5, 5, 5, 5, 6], 60],
    ['poker', [5, 5, 5, 5, 5], 60],
    ['poker', [5, 5, 5, 6, 6], 0],
    ['jamba', [4, 4, 4, 4, 4], 70],
    ['jamba', [4, 4, 4, 4, 5], 0]
  ]
  for (const [name, dice, expected] of cases) assert.equal(G.score(name, dice), expected, `${name} ${dice}`)
})

test('subtotals: bonus at 60 and (max - min) x ones', () => {
  const cells = [3, 6, 9, 12, 15, 18, 26, 9, 22, 30, 49, 60, 70]
  assert.deepEqual(G.subtotals(cells), {numbers: 93, range: 51, combos: 231})
  assert.equal(G.subtotals([0, 6, 9, 12, 15, 18, null, null, 0, 0, 0, 0, 0]).numbers, 90)
  assert.equal(G.subtotals([0, 5, 9, 12, 15, 18, null, null, 0, 0, 0, 0, 0]).numbers, 59)
  assert.equal(G.subtotals([3, 0, 0, 0, 0, 0, 26, null, 0, 0, 0, 0, 0]).range, 0)
  assert.equal(G.subtotals([3, 0, 0, 0, 0, 0, 9, 26, 0, 0, 0, 0, 0]).range, 0)
})

test('columns enforce their order', () => {
  const g = withDice(game(), [1, 2, 3, 4, 5], 2)
  const open = col => ROWS.map((_, r) => r).filter(r => G.canWrite(g, col, r))
  assert.deepEqual(open('down'), [0])
  assert.deepEqual(open('up'), [12])
  assert.equal(open('free').length, 13)
  assert.deepEqual(open('call'), [])
  assert.equal(G.canWrite(game(), 'free', 0), false)
})

test('a call locks the turn to that cell', () => {
  let g = G.call(withDice(game(), [2, 3, 4, 5, 5]), row('straight'))
  assert.equal(G.canWrite(g, 'free', 0), false)
  assert.equal(G.call(g, row('poker')), g)
  g = G.roll([0, 1, 2, 3].reduce(G.hold, g), () => 0.99)
  g = G.write(g, 'call', row('straight'))
  assert.equal(g.players[0].cells.call[row('straight')], 40)
  assert.equal(g.turn, 1)
  assert.equal(g.called, null)
})

test('calling is only possible after the first roll', () => {
  assert.equal(G.canCall(withDice(game(), [1, 1, 1, 1, 1], 2), 0), false)
  assert.equal(G.canCall(game(), 0), false)
})

test('must call when only the call column is open', () => {
  const g = withDice(game(2, ['call']), [1, 1, 1, 1, 1])
  assert.equal(G.mustCall(g), true)
  assert.equal(G.roll(g), g)
  assert.equal(G.canRoll(G.call(g, 0)), true)
})

test('roll keeps held dice, needs one free die and stops after three', () => {
  let g = [0, 1, 2, 3, 4].reduce(G.hold, withDice(game(), [6, 6, 2, 6, 1]))
  assert.equal(G.roll(g), g)
  g = G.roll([2, 4].reduce(G.hold, g), () => 0)
  assert.deepEqual(g.dice, [6, 6, 1, 6, 1])
  assert.deepEqual(g.held, [0, 1, 3])
  g = G.roll(g, () => 0)
  assert.equal(g.rolls, 3)
  assert.equal(G.roll(g), g)
  assert.equal(G.hold(g, 2), g)
  assert.deepEqual(G.write(g, 'free', 0).held, [])
})

test('dice can only be held between rolls', () => {
  assert.equal(G.canHold(game()), false)
  assert.equal(G.canHold(withDice(game(2, ['call']), [1, 1, 1, 1, 1])), false)
})

test('a skipped player catches up after returning', () => {
  let g = G.skip(game(3, ['free']))
  assert.equal(g.turn, 1)
  g.players[1].cells.free = ROWS.map(() => 0)
  g.players[2].cells.free = ROWS.map((_, r) => (r ? 0 : null))
  g = {...g, turn: 2, rolls: 1, dice: [1, 1, 1, 1, 1]}
  assert.equal(G.write(g, 'free', 0).over, true)
  g.players[0].out = false
  assert.equal(G.write(g, 'free', 0).turn, 0)
})

for (const n of [1, 2, 3, 6, 10]) {
  test(`random ${n}-player game finishes with full sheets and stays valid`, () => {
    let g = game(n)
    let turns = 0
    while (!g.over) {
      assert.ok(G.isGame(JSON.parse(JSON.stringify(g))))
      if (!g.rolls || (G.canRoll(g) && Math.random() < 0.6)) {
        g = G.roll([0, 1, 2, 3].filter(() => Math.random() < 0.4).reduce(G.hold, {...g, held: []}))
        continue
      }
      const open = g.cols.flatMap(c => ROWS.map((_, r) => [c, r])).filter(([c, r]) => G.canWrite(g, c, r))
      assert.ok(open.length, 'no legal move')
      const [c, r] = open[Math.floor(Math.random() * open.length)]
      if (G.canCall(g, r) && c === 'call' && Math.random() < 0.7) g = G.call(g, r)
      else {
        g = G.write(g, c, r)
        turns++
      }
    }
    assert.equal(turns, n * 52)
    assert.equal(g.turns, turns)
  })
}

test('isGame rejects malformed state', () => {
  const rolled = withDice(game(), [1, 2, 3, 4, 5])
  assert.equal(G.isGame(rolled), true)
  const bad = [
    null,
    1,
    {},
    {...game(), turn: 9},
    {...game(), rolls: 1},
    {...game(), players: []},
    {...game(), cols: ['down', 'down']},
    {...game(), held: undefined},
    {...game(), held: [0]},
    {...rolled, held: [5]},
    {...rolled, held: [1, 1]},
    {...rolled, dice: 'abcde'},
    {...rolled, last: {player: 0, row: 0, col: 'nope', value: 1}},
    game(11)
  ]
  for (const g of bad) assert.equal(G.isGame(g), false, JSON.stringify(g))
})

test('moves from outside are checked', () => {
  const g = G.play(G.newGame([{id: 'a', name: 'A'}], ['free', 'call'], 1), 'roll', ['not a random source'])
  assert.equal(g.rolls, 1)
  for (const [move, args] of [
    ['hold', [7]], ['hold', ['1']], ['hold', []], ['write', ['free', '0']], ['write', ['free', 13]], ['write', ['constructor', 0]],
    ['write', ['length', 'x']], ['call', ['0']], ['call', [-1]], ['toString', []], ['constructor', []], ['skip', []], ['roll', null], [undefined, []]
  ])
    assert.equal(G.play(g, move, args), g, `${move} ${args}`)
  assert.deepEqual(G.play(g, 'hold', [2]).held, [2])
})
