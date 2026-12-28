import test from 'node:test'
import assert from 'node:assert/strict'
import {localSession} from '../public/src/session.js'

const PEOPLE = [
  {id: '0', name: 'Ana'},
  {id: '1', name: 'Bo'}
]
const open = () => localSession({onChange() {}})

test('a local game survives a refresh until it is over', () => {
  const session = open()
  session.start(PEOPLE.slice(0, 1), ['free'])
  session.play('roll')
  session.play('hold', 0)
  assert.deepEqual(open().game, session.game)
  while (!session.game.over) {
    session.play('roll')
    session.play('write', 'free', session.game.players[0].cells.free.indexOf(null))
  }
  assert.equal(open().game, null)
})

test('a rematch is a new game with the same players and columns', () => {
  const session = open()
  session.start(PEOPLE, ['up', 'call'])
  session.play('roll')
  session.rematch()
  assert.equal(session.game.rolls, 0)
  assert.deepEqual(session.game.cols, ['up', 'call'])
  assert.deepEqual(session.game.players.map(p => p.name), ['Ana', 'Bo'])
})
