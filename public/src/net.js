import {OUTDATED, PING, PONG, PROTOCOL} from './protocol.js'

const PING_MS = 15_000
const SILENT_MS = 45_000
const HIDDEN_MS = 20_000
const PATIENCE_MS = 2500
const MAX_WAIT_MS = 8000

// Keeps a connection to a room. Phones drop it in the background, so it comes back by itself.
export function connect(code, {hello, onState, onChange}) {
  const address = `${location.origin.replace(/^http/, 'ws')}/ws?room=${code}&v=${PROTOCOL}`
  let socket = null
  let heardAt = 0
  let tries = 0
  let retry = null
  let patience = null
  let problem = null

  function open() {
    clearTimeout(retry)
    socket?.close()
    heardAt = Date.now()
    const mine = (socket = new WebSocket(address))
    mine.onopen = () => mine.send(JSON.stringify({t: 'hello', ...hello}))
    mine.onmessage = ({data}) => {
      if (mine !== socket) return
      heardAt = Date.now()
      if (data === PONG) return
      if (data === PING) return mine.send(PING)
      tries = 0
      clearTimeout(patience)
      patience = problem = null
      onState(JSON.parse(data))
    }
    mine.onclose = event => {
      if (mine !== socket) return
      socket = null
      if (event.code === OUTDATED) return complain('There is a new version of Jamba. Reload the page.')
      patience ??= setTimeout(complain, PATIENCE_MS, 'No connection to the server. Trying again…')
      retry = setTimeout(open, Math.min(MAX_WAIT_MS, 300 * 2 ** tries++))
    }
  }

  function complain(text) {
    problem = text
    onChange()
  }

  function send(data) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(data)
  }

  setInterval(() => {
    if (!socket) return
    if (Date.now() - heardAt > SILENT_MS) open()
    else send(PING)
  }, PING_MS)

  let hiddenAt = Infinity
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (Date.now() - hiddenAt > HIDDEN_MS) open()
  })
  addEventListener('online', open)
  open()

  return {problem: () => problem, send: message => send(JSON.stringify(message))}
}
