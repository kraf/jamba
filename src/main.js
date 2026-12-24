import {guardBackButton} from './leave.js'
import {watchOtherTab} from './other-tab.js'
import {createSession} from './session.js'
import {forgetOldGames, settings} from './store.js'
import {connecting, home, lobby, localSetup} from './ui/start.js'
import {table} from './ui/table.js'

const STALE_AFTER_MS = 20_000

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
  const session = createSession({room: 'local', onChange: redraw})
  const guardBack = guardBackButton(session)
  redraw()
}

async function playOnline(code) {
  connecting(code)
  let net
  try {
    const {connect} = await import('./net.js')
    net = await connect(code, settings.get('name'))
  } catch (error) {
    console.error(error)
    return showHome(code, 'Couldn’t open the room. Your browser may block direct connections (WebRTC).')
  }

  let session = null
  let guardBack = null
  const redraw = () => {
    if (!session) return
    if (session.game) table({session, redraw})
    else lobby({session, code, inOtherTab: inOtherTab(), redraw})
    noticeTurn(session)
    guardBack()
  }
  const inOtherTab = watchOtherTab(code, redraw)
  session = createSession({room: code, net, onChange: redraw})
  guardBack = guardBackButton(session)
  redraw()
  stayConnected(net)
}

let noticedTurn = null
function noticeTurn({game, isMyTurn}) {
  document.title = isMyTurn() ? 'Your turn – Jamba' : 'Jamba'
  const turn = game && `${game.id}:${game.turns}`
  if (turn === noticedTurn) return
  noticedTurn = turn
  if (isMyTurn() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(80)
}

// Phones drop connections in the background. Reloading rejoins the room and keeps the game.
function stayConnected(net) {
  const keepAwake = () => navigator.wakeLock?.request('screen').catch(() => {})
  let hiddenAt = Infinity
  keepAwake()
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) {
      hiddenAt = Date.now()
      return
    }
    keepAwake()
    if (Date.now() - hiddenAt > STALE_AFTER_MS && !(await net.isAlive()) && !document.hidden) location.reload()
  })
}

forgetOldGames()
const route = readRoute()
if (route === 'local') playLocally()
else if (toCode(route) && settings.get('name')) playOnline(toCode(route))
else showHome(toCode(route))
