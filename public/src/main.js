import {guardBackButton} from './leave.js'
import {watchOtherTab} from './other-tab.js'
import {isCode} from './protocol.js'
import {localSession, onlineSession} from './session.js'
import {identity, settings} from './store.js'
import {connecting, home, lobby, localSetup} from './ui/start.js'
import {table} from './ui/table.js'

// Chat apps can add characters to the end of a link, and browsers escape them.
function readRoute() {
  try {
    return decodeURIComponent(location.hash.slice(1))
  } catch {
    return location.hash.slice(1)
  }
}

const toCode = text => text.toUpperCase().replace(/[^A-Z0-9]/g, '')

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => alphabet[b % alphabet.length]).join('')
}

// The address decides what is open: nothing, #local or a room code. Following a link starts the page over.
const go = hash => {
  location.hash = hash
}
addEventListener('hashchange', () => location.reload())

function showHome(code, problem) {
  home({
    code,
    problem,
    onJoin: joined => (joined === code ? playOnline(code) : go(toCode(joined))),
    onCreate: () => go(newCode())
  })
}

function playLocally() {
  const redraw = () => {
    if (session.game) table({session, redraw})
    else localSetup({session, redraw})
    guardBack()
  }
  const session = localSession({onChange: redraw})
  const guardBack = guardBackButton(session)
  redraw()
}

function playOnline(code) {
  const redraw = () => {
    if (!session.isReady()) return connecting(code, session.problem())
    if (session.game) table({session, redraw})
    else lobby({session, code, inOtherTab: inOtherTab(), redraw})
    noticeTurn(session)
    guardBack()
  }
  const inOtherTab = watchOtherTab(code, () => redraw())
  const session = onlineSession({code, hello: {key: identity(), name: settings.get('name')}, onChange: () => redraw()})
  const guardBack = guardBackButton(session)
  redraw()
  keepAwake()
}

let noticedTurn = null
function noticeTurn({game, isMyTurn}) {
  document.title = isMyTurn() ? 'Your turn – Jamba' : 'Jamba'
  const turn = game && `${game.id}:${game.turns}`
  if (turn === noticedTurn) return
  noticedTurn = turn
  if (isMyTurn() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(80)
}

function keepAwake() {
  const lock = () => document.hidden || navigator.wakeLock?.request('screen').catch(() => {})
  lock()
  document.addEventListener('visibilitychange', lock)
}

const route = readRoute()
const code = toCode(route)
if (route === 'local') playLocally()
else if (code && !isCode(code)) showHome('', 'This link has no valid room code. A code has six letters and digits.')
else if (code && settings.get('name')) playOnline(code)
else showHome(code)
