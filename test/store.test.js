import test from 'node:test'
import assert from 'node:assert/strict'
import {newGame} from '../src/game.js'

const DAY = 24 * 3600 * 1000
const PEOPLE = [{id: 'ana', name: 'Ana'}]

function fakeStorage() {
  return Object.defineProperties(
    {},
    {
      getItem: {value(key) { return Object.hasOwn(this, key) ? this[key] : null }},
      setItem: {value(key, value) { this[key] = String(value) }},
      removeItem: {value(key) { delete this[key] }}
    }
  )
}
Object.defineProperty(globalThis, 'localStorage', {value: fakeStorage(), configurable: true})
const {forgetOldGames, loadGame, saveGame, settings} = await import('../src/store.js')

test('games are forgotten a week after the last move, not after the start', t => {
  t.mock.timers.enable({apis: ['Date'], now: 100 * DAY})
  saveGame('LONG', newGame(PEOPLE, ['free'], 90 * DAY))
  saveGame('SHORT', newGame(PEOPLE, ['free'], 100 * DAY))
  t.mock.timers.setTime(106 * DAY)
  saveGame('SHORT', loadGame('SHORT'))
  forgetOldGames()
  assert.deepEqual(Object.keys(localStorage), ['jamba:game:LONG', 'jamba:game:SHORT'])
  t.mock.timers.setTime(108 * DAY)
  forgetOldGames()
  assert.deepEqual(Object.keys(localStorage), ['jamba:game:SHORT'])
})

test('games in another format are dropped, settings are kept', () => {
  settings.set('name', 'Ana')
  localStorage.setItem('jamba:game:OLD', JSON.stringify({id: 1, seq: 2}))
  assert.equal(loadGame('OLD'), null)
  forgetOldGames()
  assert.equal(localStorage.getItem('jamba:game:OLD'), null)
  assert.equal(settings.get('name'), 'Ana')
})
