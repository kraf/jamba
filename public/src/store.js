import {isGame} from './game.js'

// Browsers can block storage. Values then last until the page is closed.
const memory = new Map()

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? memory.get(key) ?? null
  } catch {
    return memory.get(key) ?? null
  }
}

function write(key, value) {
  memory.set(key, value)
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export const settings = {
  get: (name, fallback) => read(`jamba:${name}`) ?? fallback,
  set: (name, value) => write(`jamba:${name}`, value)
}

// The game on this device. Online games are kept by the server.
export function loadGame() {
  const game = read('jamba:game')
  return isGame(game) ? game : null
}

export const saveGame = game => write('jamba:game', game)

// Proves to the server who this browser is. The other players only see a hash of it.
export function identity() {
  const key = settings.get('key') ?? crypto.randomUUID()
  settings.set('key', key)
  return key
}
