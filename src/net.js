import {joinRoom} from '../vendor/trystero.js'
import {MAX_NAME, MAX_PLAYERS, isGame} from './game.js'

// Change the number when the game's format changes, so that old and new versions don't meet.
const APP_ID = 'kraf.github.io/jamba/2'
const PING_MS = 4000

const PROBLEMS = {
  'room-full': 'This room is full.',
  'relay-failed': 'Can’t reach the servers that introduce players. Check your network.',
  'peer-connect-failed':
    'Another player tried to connect, but it failed. If this message stays, turn off any VPN, or try another browser or network. Everyone needs to keep the page open in front.'
}

// Joins a room. Browsers find each other through public relays, then talk directly over WebRTC.
export async function connect(code, name) {
  const room = joinRoom({appId: APP_ID, maxUsers: MAX_PLAYERS}, code)
  const profiles = room.makeUserState('profile', null, {
    validate: p => typeof p?.name === 'string' && p.name.length <= MAX_NAME
  })
  const shared = room.makeState('game', null, {validate: isGame})
  const others = () => Object.keys(room.getUsers())
  let problem = null
  let notify = () => {}

  room.onError(error => {
    console.warn(error)
    if (!PROBLEMS[error.code] || others().length) return
    problem = PROBLEMS[error.code]
    notify()
  })
  room.onUserJoin(() => {
    problem = null
    notify()
  })
  room.onUserLeave(() => notify())
  profiles.onChange(() => notify())
  profiles.set({name}).catch(console.error)

  const {userId: me} = await room.getSelf()
  const online = () => new Set([me, ...others()])

  return {
    me,
    online,
    problem: () => problem,
    people: () =>
      Object.entries(profiles.getAll())
        .filter(([id]) => online().has(id))
        .map(([id, profile]) => ({id, name: profile.name}))
        .sort((a, b) => (a.id < b.id ? -1 : 1)),
    publish: game => shared.set(game).catch(console.error),
    listen({onChange, onGame}) {
      notify = onChange
      shared.onChange(game => game && onGame(game), {replay: true})
    },
    // Whether anyone still answers. A connection can be dead long before the browser notices.
    async isAlive() {
      const timeout = new Promise((_, reject) => setTimeout(reject, PING_MS))
      const pings = others().map(id => room.ping(id))
      return pings.length > 0 && Promise.race([Promise.all(pings), timeout]).then(() => true, () => false)
    }
  }
}
