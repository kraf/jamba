import {joinRoom} from './vendor/trystero.js'
import {MAX_PLAYERS, isGame} from './game.js?v=4'

const APP_ID = 'kraf.github.io/jamba'

const isHeld = h =>
  h === null ||
  (typeof h?.turn === 'string' && Array.isArray(h.dice) && h.dice.length <= 5 && h.dice.every(i => [0, 1, 2, 3, 4].includes(i)))

export async function connect(code, name, {onChange, onGame, onProblem}) {
  const room = joinRoom({appId: APP_ID, maxUsers: MAX_PLAYERS}, code)
  const profile = room.makeUserState('profile', {name: ''}, {
    validate: p => typeof p?.name === 'string' && p.name.length <= 20
  })
  // Kept apart from the game so that its format stays the same for players on another version.
  const keptDice = room.makeUserState('held', null, {validate: isHeld})
  const shared = room.makeState('game', null, {validate: isGame})

  profile.set({name})
  profile.onChange(onChange)
  keptDice.onChange(onChange)
  shared.onChange(g => g && onGame(g))
  room.onUserJoin(() => {
    onProblem(null)
    onChange()
  })
  room.onUserLeave(onChange)
  room.onError(err => {
    console.warn(err)
    const alone = Object.keys(room.getUsers()).length === 0
    if (err.code === 'room-full' && alone) onProblem('This room is full.')
    if (err.code === 'relay-failed' && alone) onProblem('Can’t reach the servers that introduce players. Check your network.')
    if (err.code === 'peer-connect-failed' && alone)
      onProblem('Another player tried to connect, but it failed. If this message stays, turn off any VPN or try another network. Everyone needs to keep the page open in front.')
  })

  const {userId} = await room.getSelf()
  return {
    me: userId,
    online: () => new Set([userId, ...Object.keys(room.getUsers())]),
    people() {
      const online = this.online()
      return Object.entries(profile.getAll())
        .filter(([id, p]) => online.has(id) && p.name)
        .map(([id, p]) => ({id, name: p.name}))
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    },
    async healthy() {
      const users = Object.keys(room.getUsers())
      const timeout = new Promise((_, reject) => setTimeout(reject, 4000))
      try {
        await Promise.race([Promise.all(users.map(id => room.ping(id))), timeout])
        return users.length > 0
      } catch {
        return false
      }
    },
    heldBy: id => keptDice.get(id),
    shareHeld: h => keptDice.set(h).catch(console.error),
    publish: g => shared.set(g).catch(console.error)
  }
}
