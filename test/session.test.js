import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from '../src/game.js'
import {SKIP_AFTER_MS, createSession} from '../src/session.js'
import {forgetOldGames, loadGame, saveGame} from '../src/store.js'

const PEOPLE = [
  {id: 'ana', name: 'Ana'},
  {id: 'bo', name: 'Bo'}
]

// Browsers in one room, where messages arrive at once.
function createRoom() {
  const nets = new Map()
  const tell = () => nets.forEach(net => net.handlers?.onChange())
  return {
    join(id) {
      const net = {
        me: id,
        sent: [],
        online: () => new Set(nets.keys()),
        people: () => PEOPLE.filter(p => nets.has(p.id)),
        problem: () => null,
        listen: handlers => (net.handlers = handlers),
        publish(game) {
          net.sent.push(game)
          for (const other of nets.values()) if (other !== net) other.handlers?.onGame(structuredClone(game))
        }
      }
      nets.set(id, net)
      const session = createSession({room: `${Math.random()}`, net, onChange() {}})
      tell()
      return {net, session}
    },
    leave(id) {
      nets.delete(id)
      tell()
    }
  }
}

function startedRoom() {
  const room = createRoom()
  const players = {ana: room.join('ana'), bo: room.join('bo')}
  players.ana.session.startOnline(['free'])
  const first = G.current(players.ana.session.game).id
  const second = first === 'ana' ? 'bo' : 'ana'
  return {room, first: {id: first, ...players[first]}, second: {id: second, ...players[second]}}
}

test('moves and held dice reach the other player', () => {
  const {first, second} = startedRoom()
  first.session.play(G.roll)
  first.session.play(G.hold, 2)
  assert.deepEqual(second.session.game, first.session.game)
  assert.deepEqual(second.session.game.held, [2])
})

test('only the current player can play', () => {
  const {first, second} = startedRoom()
  second.session.play(G.roll)
  assert.equal(first.session.game.rolls, 0)
  assert.equal(second.session.canPlay(), false)
})

test('an outdated game is answered with the newer one', () => {
  const {first, second} = startedRoom()
  const outdated = structuredClone(second.session.game)
  first.session.play(G.roll)
  first.net.sent.length = 0
  first.net.handlers.onGame(outdated)
  assert.equal(first.session.game.rolls, 1)
  assert.deepEqual(first.net.sent, [first.session.game])
})

test('an echo of the same game changes nothing', () => {
  const {first} = startedRoom()
  const before = first.session.game
  first.net.handlers.onGame(structuredClone(before))
  assert.equal(first.session.game, before)
})

test('an offline player can be skipped after a while and is let back in', t => {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: 1_000_000})
  const room = createRoom()
  const ana = room.join('ana')
  room.join('bo')
  const cy = room.join('cy')
  ana.session.start([{id: 'bo', name: 'Bo'}, ...PEOPLE.slice(0, 1), {id: 'cy', name: 'Cy'}], ['free'])

  room.leave('bo')
  assert.equal(ana.session.canSkip(), false)
  t.mock.timers.tick(SKIP_AFTER_MS)
  assert.equal(ana.session.canSkip(), true)
  ana.session.skip()
  assert.equal(cy.session.game.players[0].out, true)
  assert.equal(ana.session.isMyTurn(), true)

  const bo = room.join('bo')
  ana.session.play(G.roll)
  assert.equal(bo.session.game.players[0].out, false)
})

test('nobody plays on alone in an online game', () => {
  const {room, first, second} = startedRoom()
  room.leave(second.id)
  assert.equal(first.session.canPlay(), false)
  assert.equal(first.session.canSkip(), false)
})

test('a local game survives a refresh until it is over', () => {
  const open = () => createSession({room: 'local-test', onChange() {}})
  const session = open()
  session.start([{id: '0', name: 'Ana'}], ['free'])
  session.play(G.roll)
  session.play(G.hold, 0)
  assert.deepEqual(open().game, session.game)
  while (!session.game.over) {
    session.play(G.roll)
    session.play(G.write, 'free', session.game.players[0].cells.free.indexOf(null))
  }
  assert.equal(open().game, null)
})

test('a rematch is a new game with the same players and columns', () => {
  const session = createSession({room: 'rematch-test', onChange() {}})
  session.start(PEOPLE, ['up', 'call'])
  const {id} = session.game
  session.play(G.roll)
  session.rematch()
  assert.ok(session.game.id > id)
  assert.equal(session.game.rolls, 0)
  assert.deepEqual(session.game.cols, ['up', 'call'])
  assert.deepEqual(session.game.players.map(p => p.name), ['Ana', 'Bo'])
})

test('a saved game in another format is ignored', () => {
  const {held, ...old} = G.newGame(PEOPLE, ['free'], 1)
  saveGame('old', old)
  assert.equal(loadGame('old'), null)
  assert.doesNotThrow(() => forgetOldGames())
})
