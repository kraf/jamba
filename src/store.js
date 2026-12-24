import {isGame} from './game.js'

const GAME = 'jamba:game:'
const KEEP_GAMES_MS = 7 * 24 * 3600 * 1000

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

export function loadGame(room) {
  const saved = read(GAME + room)
  return isGame(saved?.game) ? saved.game : null
}

export const saveGame = (room, game) => write(GAME + room, {savedAt: Date.now(), game})

export function forgetOldGames(now = Date.now()) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(GAME)) continue
      const saved = read(key)
      if (!isGame(saved?.game) || now - saved.savedAt > KEEP_GAMES_MS) localStorage.removeItem(key)
    }
  } catch {}
}
