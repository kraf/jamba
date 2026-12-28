import {DurableObject} from 'cloudflare:workers'
import {MAX_NAME} from '../public/src/game.js'
import {OUTDATED, PING, PONG, PROTOCOL, isCode} from '../public/src/protocol.js'
import {answer, letBack, skipIn} from './room.js'

const BEAT_MS = 20_000
const LOST_MS = 45_000
const GONE_MS = 10 * 60_000
const KEEP_MS = 30 * 24 * 3600_000
const MAX_SOCKETS = 40
const MAX_MESSAGE = 500

const refuse = (status, text) => new Response(text, {status})

export default {
  async fetch(request, env, {exports}) {
    const {pathname, searchParams} = new URL(request.url)
    if (pathname !== '/ws') return refuse(404, 'Not found')
    if (request.headers.get('Upgrade') !== 'websocket') return refuse(426, 'This address speaks WebSocket only')
    const code = searchParams.get('room') ?? ''
    if (!isCode(code)) return refuse(400, 'Not a room code')
    const key = network(request.headers.get('CF-Connecting-IP') ?? '')
    if (!(await env.CONNECTIONS.limit({key})).success) return refuse(429, 'Too many connections')
    if (searchParams.get('v') !== String(PROTOCOL)) return outdated()
    return exports.Room.getByName(code, {locationHint: 'weur'}).fetch(request)
  }
}

// One IPv6 customer has a whole /64.
const network = ip => (ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip)

function outdated() {
  const {0: client, 1: server} = new WebSocketPair()
  server.accept()
  server.close(OUTDATED)
  return new Response(null, {status: 101, webSocket: client})
}

async function toId(key) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return Array.from(new Uint8Array(hash, 0, 8), b => b.toString(16).padStart(2, '0')).join('')
}

function parse(text) {
  if (typeof text !== 'string' || text.length > MAX_MESSAGE) return {}
  try {
    return JSON.parse(text) ?? {}
  } catch {
    return {}
  }
}

// One room. It sleeps between messages, so everything it needs is in its storage or attached to the sockets.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.kv = ctx.storage.kv
    this.game = this.kv.get('game') ?? null
    this.seen = this.kv.get('seen') ?? {}
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
  }

  async fetch() {
    if (this.sockets().length >= MAX_SOCKETS) return refuse(503, 'This room is full')
    const {0: client, 1: server} = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({since: Date.now()})
    const next = Date.now() + BEAT_MS
    const alarm = await this.ctx.storage.getAlarm()
    if (!alarm || alarm > next) await this.ctx.storage.setAlarm(next)
    return new Response(null, {status: 101, webSocket: client})
  }

  async webSocketMessage(socket, text) {
    const message = parse(text)
    const guest = socket.deserializeAttachment()
    if (!guest.id) return message.t === 'hello' ? this.join(socket, message) : undefined
    if (guest.isLost) socket.serializeAttachment({...guest, since: Date.now(), isLost: false})
    const next = answer(this.game, message, {me: guest.id, people: this.people(), seen: this.seen, now: Date.now()})
    if (guest.isLost || next !== this.game) this.tell(next)
  }

  webSocketClose(socket) {
    socket.close()
    this.leave(socket)
  }

  webSocketError(socket) {
    this.leave(socket)
  }

  async alarm() {
    const now = Date.now()
    let hasChanged = false
    for (const socket of this.sockets()) {
      const guest = socket.deserializeAttachment()
      const heardAt = Math.max(guest.since, this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0)
      const silence = now - heardAt
      if (silence > GONE_MS || (!guest.id && silence >= BEAT_MS)) {
        socket.close(1001)
        continue
      }
      // Browsers slow down the timers of hidden tabs, but these still answer.
      if (silence >= BEAT_MS) socket.send(PING)
      const isLost = silence > LOST_MS
      if (!guest.id || isLost === guest.isLost) continue
      socket.serializeAttachment({...guest, isLost})
      if (isLost) this.noteLeft(guest.id, heardAt)
      hasChanged = true
    }
    if (hasChanged) this.tell()

    const expiry = (this.kv.get('usedAt') ?? 0) + KEEP_MS
    if (this.sockets().length) await this.ctx.storage.setAlarm(now + BEAT_MS)
    else if (this.game && now < expiry) await this.ctx.storage.setAlarm(expiry)
    else await this.forget()
  }

  async join(socket, {key, name}) {
    if (typeof key !== 'string' || key.length < 32 || typeof name !== 'string' || !name.trim()) return socket.close(1008)
    socket.serializeAttachment({since: Date.now(), id: await toId(key), name: name.trim().slice(0, MAX_NAME), isLost: false})
    this.tell()
  }

  leave(socket) {
    const {id, isLost} = socket.deserializeAttachment()
    if (!id || isLost) return
    this.noteLeft(id, Date.now())
    this.tell()
  }

  noteLeft(id, at) {
    if (!this.game?.players.some(p => p.id === id)) return
    this.seen = {...this.seen, [id]: at}
    this.kv.put('seen', this.seen)
  }

  async forget() {
    this.game = null
    this.seen = {}
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  sockets() {
    return this.ctx.getWebSockets().filter(socket => socket.readyState === WebSocket.OPEN)
  }

  // Who is here. Tabs of one browser are one person.
  people() {
    const guests = this.sockets()
      .map(socket => socket.deserializeAttachment())
      .filter(guest => guest.id && !guest.isLost)
    return [...new Map(guests.map(({id, name}) => [id, {id, name}])).values()].sort((a, b) => (a.id < b.id ? -1 : 1))
  }

  // Everyone gets the whole state after every change.
  tell(next = this.game) {
    const now = Date.now()
    const people = this.people()
    const game = letBack(next, people)
    if (game !== this.game) {
      this.game = game
      this.kv.put('game', game)
      this.kv.put('usedAt', now)
    }
    const state = {people, game, skipIn: skipIn(game, people, this.seen, now)}
    for (const socket of this.sockets()) {
      const {id} = socket.deserializeAttachment()
      if (id) socket.send(JSON.stringify({me: id, ...state}))
    }
  }
}
