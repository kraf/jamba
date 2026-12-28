// The real build in Cloudflare's runtime, on this machine.
import {after, before, test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {OUTDATED, PING, PONG, PROTOCOL} from '../public/src/protocol.js'
import {build, run} from '../scripts/cloud.js'

const root = mkdtempSync(join(tmpdir(), 'jamba-'))
const state = join(root, 'state')
const sockets = []
let cloud
before(async () => {
  await build(root)
  cloud = await run(root, {state})
})
after(async () => {
  for (const socket of sockets) socket.close()
  await cloud.stop()
  rmSync(root, {recursive: true})
})

const address = (room, v = PROTOCOL) => new URL(`/ws?room=${room}&v=${v}`, cloud.url).href.replace(/^http/, 'ws')
const keyOf = name => name.padEnd(36, '-')

class Player {
  constructor(room, name, key = keyOf(name)) {
    this.states = []
    this.waiting = []
    this.socket = new WebSocket(address(room))
    sockets.push(this.socket)
    this.socket.onopen = () => this.send({t: 'hello', key, name})
    this.socket.onmessage = ({data}) => {
      if (data === PONG) this.pong = true
      else this.states.push(JSON.parse(data))
      this.waiting = this.waiting.filter(check => !check())
    }
  }
  get state() {
    return this.states.at(-1)
  }
  get isCurrent() {
    const {game, me} = this.state
    return game.players[game.turn].id === me
  }
  send(message) {
    this.socket.send(typeof message === 'string' ? message : JSON.stringify(message))
  }
  play(move, ...args) {
    const {id, turns, rolls} = this.state.game
    this.send({t: 'play', move, args, at: `${id}:${turns}:${rolls}`})
  }
  until(what, isTrue) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`waited for: ${what}; have ${JSON.stringify(this.state)}`)), 5000)
      const check = () => {
        if (!(this.state || this.pong) || !isTrue(this)) return false
        clearTimeout(timer)
        resolve(this.state)
        return true
      }
      if (!check()) this.waiting.push(check)
    })
  }
  leave() {
    this.socket.close()
  }
}

async function startGame(room) {
  const [ana, bo] = [new Player(room, 'Ana'), new Player(room, 'Bo')]
  await Promise.all([ana, bo].map(p => p.until('both here', () => p.state.people.length === 2)))
  ana.send({t: 'start', cols: ['free']})
  await Promise.all([ana, bo].map(p => p.until('game', () => p.state.game)))
  return ana.isCurrent ? [ana, bo] : [bo, ana]
}

test('moves reach everyone, and the server rolls the dice', async () => {
  const [first, second] = await startGame('MOVES2')
  second.play('roll')
  first.play('roll')
  await Promise.all([first, second].map(p => p.until('roll', () => p.state.game.rolls === 1)))
  assert.equal(second.state.game.dice.length, 5)
  first.play('hold', 2)
  first.play('hold', 4)
  await second.until('two dice kept', () => second.state.game.held.length === 2)
  first.play('write', 'free', 6)
  await second.until('own turn', () => second.isCurrent)
  assert.deepEqual(second.state.game, (await first.until('turn', () => !first.isCurrent)).game)
})

test('players only see a hash of each other’s key, and can’t take a seat without it', async () => {
  const [first] = await startGame('SECRET')
  assert.ok(!JSON.stringify(first.states).includes(keyOf('Ana')))
  const thief = new Player('SECRET', 'Thief', first.state.me.padEnd(36, '-'))
  await thief.until('in', () => thief.state.people.length === 3)
  thief.play('roll')
  thief.send('not json')
  thief.send('null')
  thief.send('x'.repeat(5000))
  first.play('roll')
  await thief.until('roll', () => thief.state.game.rolls === 1)
  assert.equal(thief.state.game.players.length, 2)
})

test('a player who is alone can go on playing, and the other finds the moves later', async () => {
  const [first, second] = await startGame('LATER2')
  const name = second.state.people.find(p => p.id === second.state.me).name
  second.leave()
  await first.until('alone', () => first.state.people.length === 1)
  first.play('roll')
  await first.until('roll', () => first.state.game.rolls === 1)
  first.play('write', 'free', 0)
  await first.until('written', () => !first.isCurrent)
  assert.ok(first.state.skipIn > 0)
  first.leave()
  const back = new Player('LATER2', name)
  await back.until('own turn', () => back.isCurrent)
  assert.equal(back.state.game.last.row, 0)
})

test('two tabs of one browser are one person', async () => {
  const one = new Player('TABS22', 'Ana')
  const two = new Player('TABS22', 'Ana')
  await Promise.all([one, two].map(p => p.until('in', () => p.state)))
  two.leave()
  const bo = new Player('TABS22', 'Bo')
  await bo.until('both', () => bo.state.people.length === 2)
  assert.equal(one.state.people.filter(p => p.name === 'Ana').length, 1)
})

test('pings are answered', async () => {
  const ana = new Player('PINGS2', 'Ana')
  await ana.until('in', () => ana.state)
  ana.send(PING)
  await ana.until('pong', () => ana.pong)
})

test('only the page and the rooms are served', async () => {
  const get = path => fetch(new URL(path, cloud.url))
  const page = await get('/')
  assert.match(await page.text(), /<title>Jamba<\/title>/)
  assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow')
  assert.equal((await get('/server/worker.js')).status, 404)
  assert.equal((await get('/ws?room=ABCDEF')).status, 426)
  const closed = url =>
    new Promise(resolve => {
      const socket = new WebSocket(url)
      socket.onerror = () => resolve('refused')
      socket.onclose = event => resolve(event.code)
    })
  assert.equal(await closed(address('../x')), 'refused')
  assert.equal(await closed(address('ABCDEF', 0)), OUTDATED)
})

test('a game survives a restart of the server', async () => {
  const [first] = await startGame('AGAIN2')
  const {name} = first.state.people.find(p => p.id === first.state.me)
  first.play('roll')
  const {game} = await first.until('roll', () => first.state.game.rolls === 1)
  await cloud.stop()
  cloud = await run(root, {state})
  const again = new Player('AGAIN2', name)
  assert.deepEqual((await again.until('back', () => again.state)).game, game)
  assert.ok(again.isCurrent)
})
