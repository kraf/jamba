import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from '../public/src/game.js'
import {SKIP_AFTER_MS, answer, letBack, skipIn} from '../server/room.js'

const PEOPLE = [
  {id: 'ana', name: 'Ana'},
  {id: 'bo', name: 'Bo'},
  {id: 'cy', name: 'Cy'}
]
const NOW = 1_000_000
const without = id => PEOPLE.filter(p => p.id !== id)
const game = G.newGame(PEOPLE, ['free'], 1)
const ask = (g, me, message, room = {}) => answer(g, {at: g && G.moment(g), ...message}, {me, people: PEOPLE, seen: {}, now: NOW, ...room})

test('a game starts with everyone who is here and only with known columns', () => {
  const g = ask(null, 'ana', {t: 'start', cols: ['call', 'down', 'bogus', 'down']})
  assert.deepEqual(g.cols, ['down', 'call'])
  assert.deepEqual(g.players.map(p => p.id).sort(), ['ana', 'bo', 'cy'])
  assert.equal(ask(null, 'ana', {t: 'start', cols: []}), null)
  assert.equal(ask(null, 'ana', {t: 'start', cols: 'free'}), null)
  assert.equal(ask(null, 'ana', {t: 'start', cols: ['free']}, {people: PEOPLE.slice(0, 1)}), null)
})

test('nobody can restart a running game, anybody can after the end', () => {
  assert.equal(ask(game, 'bo', {t: 'start', cols: ['free']}), game)
  assert.equal(ask({...game, over: true}, 'bo', {t: 'start', cols: ['free']}).id, NOW)
})

test('only the current player plays', () => {
  assert.equal(ask(game, 'ana', {t: 'play', move: 'roll', args: []}).rolls, 1)
  assert.equal(ask(game, 'bo', {t: 'play', move: 'roll', args: []}), game)
  assert.equal(ask(game, 'nobody', {t: 'play', move: 'roll', args: []}), game)
})

test('a double tap counts once', () => {
  const roll = {t: 'play', move: 'roll', args: [], at: G.moment(game)}
  const once = ask(game, 'ana', roll)
  assert.equal(ask(once, 'ana', roll), once)
})

test('an absent player can be skipped by another player after a while', () => {
  const people = without('ana')
  const seen = {ana: NOW - SKIP_AFTER_MS + 1}
  assert.equal(skipIn(game, PEOPLE, seen, NOW), null)
  assert.equal(skipIn(game, people, seen, NOW), 1)
  assert.equal(ask(game, 'bo', {t: 'skip'}, {people, seen}), game)
  const room = {people, seen: {ana: NOW - SKIP_AFTER_MS}}
  assert.equal(ask(game, 'watcher', {t: 'skip'}, room), game)
  const next = ask(game, 'bo', {t: 'skip'}, room)
  assert.equal(next.players[0].out, true)
  assert.equal(next.turn, 1)
  assert.equal(letBack(next, people), next)
  assert.equal(letBack(next, PEOPLE).players[0].out, false)
})
