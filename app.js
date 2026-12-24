import * as G from './game.js?v=4'

const {ROWS, COLS} = G
const COL_LABEL = {down: '↓ Down', up: '↑ Up', free: '↕ Free', call: 'Call'}
const COL_HELP = {
  down: 'Fill from top to bottom',
  up: 'Fill from bottom to top',
  free: 'Fill in any order',
  call: 'Name the row after your first roll'
}
const PIPS = [[], [5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]]
const SKIP_AFTER_MS = 15_000
const TUMBLE_MS = 700
const STALE_AFTER_MS = 20_000
const LOCAL = 'local'
const canShare = !!navigator.share && matchMedia('(pointer: coarse)').matches

const rowName = r => (r > 5 ? ROWS[r][0].toUpperCase() + ROWS[r].slice(1) : `${ROWS[r]}s`)
const app = document.getElementById('app')
const live = document.getElementById('live')
const route = decodeURIComponent(location.hash.slice(1))
const isLocal = route === LOCAL
const code = isLocal ? '' : route.toUpperCase().replace(/[^A-Z0-9]/g, '')
const storageKey = `jamba:game:${isLocal ? LOCAL : code}`

const store = {
  get: key => {
    try {
      return JSON.parse(localStorage.getItem(key))
    } catch {
      return null
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }
}

let net = null
let game = null
let problem = null
let held = new Set()
let picked = null
let viewed = null
let tumble = {at: 0, dice: []}
let shownTurn = null
let otherTab = false
let hints = store.get('jamba:hints') ?? true
const offlineSince = new Map()

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else el.setAttribute(key, value === true ? '' : value)
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false))
  return el
}

const button = (label, onclick, props = {}) => h('button', {type: 'button', onclick, ...props}, label)

function mount(...nodes) {
  const key = document.activeElement?.dataset?.key
  const scroll = app.querySelector('.tabs')?.scrollLeft ?? 0
  app.replaceChildren(...nodes.filter(Boolean))
  if (key) app.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({preventScroll: true})
  const tabs = app.querySelector('.tabs')
  if (tabs) tabs.scrollLeft = scroll
}

const go = hash => {
  location.hash = hash
}
addEventListener('hashchange', () => location.reload())

// --- Session

function adopt(incoming) {
  if (!G.isGame(incoming)) return
  if (G.isNewer(game, incoming)) return net.publish(game)
  const turnMoved = !game || game.id !== incoming.id || game.turn !== incoming.turn || !incoming.rolls
  const isRoll = incoming.rolls > 0 && (game?.id !== incoming.id || game.turn !== incoming.turn || game.rolls !== incoming.rolls)
  if (isRoll) {
    const kept = theirHeld(incoming)
    startTumble([0, 1, 2, 3, 4].filter(i => incoming.rolls === 1 || game?.dice?.[i] !== incoming.dice[i] || (kept && !kept.has(i))))
  }
  game = incoming
  if (turnMoved) resetTurn()
  store.set(storageKey, game)
  render()
}

// Null when the player hasn't shared anything this turn, as on an older version.
function theirHeld(g) {
  const shared = net?.heldBy(G.current(g).id)
  return shared?.turn === G.turnKey(g) ? new Set(shared.dice) : null
}

function shareHeld() {
  const shared = {turn: G.turnKey(game), dice: [...held]}
  store.set('jamba:held', shared)
  net?.shareHeld(shared)
}

function restoreHeld() {
  const shared = store.get('jamba:held')
  if (game.rolls && shared?.turn === G.turnKey(game)) held = new Set(shared.dice)
}

function startTumble(dice) {
  tumble = {at: performance.now(), dice}
}

function resetTurn() {
  held = new Set()
  picked = null
  viewed = null
}

function commit(next) {
  if (next === game) return
  if (net) {
    const online = net.online()
    next = {...next, players: next.players.map((p, i) => (p.out && i !== game.turn && online.has(p.id) ? {...p, out: false} : p))}
  }
  if (next.rolls > game.rolls) startTumble([0, 1, 2, 3, 4].filter(i => !game.rolls || !held.has(i)))
  if (!next.rolls) resetTurn()
  game = {...next, seq: game.seq + 1}
  picked = null
  if (game.rolls) shareHeld()
  store.set(storageKey, game)
  render()
  net?.publish(game)
}

function start(players, cols) {
  game = {...G.newGame(players, cols, Math.max(Date.now(), (game?.id ?? 0) + 1))}
  resetTurn()
  store.set(storageKey, game)
  render()
  net?.publish(game)
}

const shuffle = xs => xs.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
const isMyTurn = () => !game.over && (isLocal || G.current(game).id === net.me)
const isCutOff = () => !!net && net.online().size === 1

// --- Screens

function home(error) {
  const joining = code !== ''
  const name = h('input', {
    id: 'name',
    maxlength: 20,
    autocomplete: 'nickname',
    required: true,
    value: store.get('jamba:name') ?? ''
  })
  const submit = target => event => {
    event.preventDefault()
    if (!name.value.trim()) return name.focus()
    store.set('jamba:name', name.value.trim())
    if (target) go(target())
    else enter()
  }
  const room = h('input', {id: 'code', maxlength: 6, autocapitalize: 'characters', autocomplete: 'off', required: true, class: 'code-input'})

  mount(
    h(
      'section',
      {class: 'pad welcome'},
      h('h1', {}, 'Jamba'),
      h('p', {}, 'The Balkan dice game with columns you fill down, up, freely or by calling your shot. Two to ten players.'),
      error && h('p', {class: 'problem'}, error),
      h(
        'form',
        {onsubmit: submit(joining ? null : newCode)},
        h('label', {for: 'name'}, 'Your name'),
        name,
        h('button', {class: 'primary'}, joining ? `Join room ${code}` : 'Create a room')
      ),
      !joining &&
        h(
          'form',
          {
            onsubmit: event => submit(() => room.value.trim().toUpperCase())(event)
          },
          h('label', {for: 'code'}, 'Or enter a room code'),
          h('div', {class: 'inline'}, room, h('button', {}, 'Join room'))
        ),
      h('p', {class: 'aside'}, h('a', {href: `#${LOCAL}`}, 'Play on one device'), ' by passing it around.')
    )
  )
}

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => alphabet[b % 32]).join('')
}

const columnPicker = () =>
  h(
    'fieldset',
    {},
    h('legend', {}, 'Columns'),
    COLS.map(c =>
      h(
        'label',
        {class: 'check'},
        h('input', {
          type: 'checkbox',
          'data-key': `col-${c}`,
          checked: columns.has(c),
          onchange: e => {
            if (e.target.checked) columns.add(c)
            else columns.delete(c)
            store.set('jamba:columns', [...columns])
            render()
          }
        }),
        h('span', {}, h('b', {}, COL_LABEL[c]), ` ${COL_HELP[c]}`)
      )
    ),
    h('p', {class: 'aside'}, columns.size ? `${columns.size * 13} turns each. Fewer columns make a shorter game.` : 'Pick at least one column.')
  )
const columns = new Set(store.get('jamba:columns') ?? COLS)
const chosenColumns = () => COLS.filter(c => columns.has(c))

function lobby() {
  const people = net.people()
  const enough = people.length > 1
  mount(
    h(
      'section',
      {class: 'pad'},
      h('h1', {}, `Room ${code}`),
      otherTab
        ? h('p', {class: 'problem'}, 'This room is open in another tab of this browser. Both tabs are you, so they don’t count as two players.')
        : problem && h('p', {class: 'problem'}, problem),
      h('p', {}, enough ? 'Anyone here can start the game.' : 'Only you are here. Send the link and keep this page open.'),
      h('ul', {class: 'people'}, people.map(p => h('li', {}, p.name, p.id === net.me && ' (you)'))),
      button(canShare ? 'Send invite link' : 'Copy invite link', async e => {
        const target = e.currentTarget
        if (canShare) return navigator.share({title: 'Jamba', url: location.href}).catch(() => {})
        try {
          await navigator.clipboard.writeText(location.href)
          target.textContent = 'Invite link copied'
        } catch {
          prompt('Copy this link', location.href)
        }
      }, {'data-key': 'copy'}),
      columnPicker(),
      button('Start game', () => start(shuffle(people), chosenColumns()), {
        class: 'primary',
        'data-key': 'start',
        disabled: !enough || !columns.size
      }),
      h('p', {class: 'aside'}, h('a', {href: '#'}, 'Leave room'))
    )
  )
}

let localNames = store.get('jamba:names') ?? ''
function localSetup() {
  const parse = () => localNames.split(',').map(n => n.trim().slice(0, 20)).filter(Boolean).slice(0, G.MAX_PLAYERS)
  mount(
    h(
      'form',
      {
        class: 'pad',
        onsubmit: e => {
          e.preventDefault()
          const names = parse()
          if (!names.length || !columns.size) return
          store.set('jamba:names', localNames)
          start(names.map((name, i) => ({id: String(i), name})), chosenColumns())
        }
      },
      h('h1', {}, 'One device'),
      h('label', {for: 'names'}, 'Player names, separated by commas'),
      h('input', {id: 'names', 'data-key': 'names', required: true, value: localNames, oninput: e => (localNames = e.target.value)}),
      columnPicker(),
      h('button', {class: 'primary', 'data-key': 'start', disabled: !columns.size}, 'Start game'),
      h('p', {class: 'aside'}, h('a', {href: '#'}, 'Back'))
    )
  )
}

// --- Table

function table() {
  const {players} = game
  const mine = isLocal ? game.turn : players.findIndex(p => p.id === net.me)
  const front = viewed ?? (mine >= 0 ? mine : game.turn)
  const other = [viewed, game.turn, (mine + 1) % players.length].find(i => i !== null && i !== mine)
  const shown = [...new Set([mine, other].filter(i => i !== undefined && i >= 0))]
  if (!shown.includes(front)) shown.push(front)

  mount(
    tabs(front),
    h('div', {class: 'sheets'}, shown.map(i => sheet(i, i === front, i === mine))),
    tray(mine)
  )
}

const isOffline = p => !!net && !net.online().has(p.id)

const tabs = front =>
  h(
    'nav',
    {class: 'tabs', 'aria-label': 'Players'},
    game.players.map((p, i) =>
      h(
        'button',
        {
          type: 'button',
          'data-key': `tab-${i}`,
          class: ['tab', i === game.turn && !game.over && 'active', isOffline(p) && 'offline'].filter(Boolean).join(' '),
          'aria-pressed': String(i === front),
          onclick: () => {
            viewed = i
            render()
          }
        },
        h('span', {class: 'tab-name'}, p.name),
        h('span', {class: 'tab-total'}, isOffline(p) ? 'offline' : String(G.total(p)))
      )
    ),
    h('a', {class: 'tab leave', href: '#'}, 'Leave')
  )

const hintsToggle = () =>
  h(
    'button',
    {
      type: 'button',
      class: 'hints',
      'data-key': 'hints',
      'aria-pressed': String(hints),
      'aria-label': 'Show possible scores',
      title: 'Show possible scores',
      onclick: () => {
        hints = !hints
        store.set('jamba:hints', hints)
        render()
      }
    },
    hints ? 'Hints on' : 'Hints off'
  )

function sheet(index, isFront, isMine) {
  const p = game.players[index]
  const playable = index === game.turn && isMyTurn() && !isCutOff()
  const sums = Object.fromEntries(game.cols.map(c => [c, G.subtotals(p.cells[c])]))
  const sumRow = (key, title) =>
    h('tr', {class: 'sum'}, h('th', {scope: 'row', title}, 'Σ'), game.cols.map(c => h('td', {}, String(sums[c][key]))))

  const rows = ROWS.map((_, r) => h('tr', {}, h('th', {scope: 'row'}, r > 5 ? rowName(r) : ROWS[r]), game.cols.map(c => cell(p, index, c, r, playable))))
  rows.splice(6, 0, sumRow('numbers', '1 to 6, plus 30 from 60 up'))
  rows.splice(9, 0, sumRow('range', '(Max − Min) × ones'))
  rows.push(sumRow('combos', 'Trips to Jamba'))

  return h(
    'section',
    {class: `pad sheet${isFront ? ' front' : ''}`},
    h('h2', {}, p.name, h('span', {class: 'total'}, String(G.total(p)))),
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, h('td', {}, isMine && !game.over && hintsToggle()), game.cols.map(c => h('th', {scope: 'col', title: COL_HELP[c]}, COL_LABEL[c])))),
      h('tbody', {}, rows)
    )
  )
}

function cell(p, index, col, row, playable) {
  const value = p.cells[col][row]
  const called = index === game.turn && col === 'call' && game.called === row
  const wasLast = game.last?.player === index && game.last.col === col && game.last.row === row
  const cls = [called && 'called', wasLast && 'last'].filter(Boolean).join(' ')
  if (value !== null) return h('td', {class: cls}, h('span', {class: 'pen'}, String(value)))
  if (!playable || !G.canWrite(game, col, row)) return h('td', {class: cls})

  const isPicked = picked?.col === col && picked.row === row
  const points = G.score(ROWS[row], game.dice)
  return h(
    'td',
    {class: cls},
    h(
      'button',
      {
        type: 'button',
        class: `cell${hints ? '' : ' plain'}`,
        'data-key': `cell-${col}-${row}`,
        'aria-pressed': String(isPicked),
        'aria-label': `${rowName(row)}, ${col} column${hints ? `, ${points} points` : ''}`,
        onclick: () => {
          if (!called) picked = isPicked ? null : {col, row}
          render()
        }
      },
      hints ? String(points) : ''
    )
  )
}

function die(value, i, canHold, isHeld) {
  const elapsed = performance.now() - tumble.at
  const isTumbling = value && elapsed < TUMBLE_MS && tumble.dice.includes(i)
  return h(
    'button',
    {
      type: 'button',
      class: `die${value ? '' : ' blank'}`,
      'data-key': `die-${i}`,
      'aria-pressed': String(isHeld),
      'aria-label': value ? `Die ${i + 1}: ${value}${isHeld ? ', kept' : ''}` : `Die ${i + 1}, not rolled`,
      disabled: !canHold,
      onclick: () => {
        if (!held.delete(i)) held.add(i)
        shareHeld()
        render()
      }
    },
    // The negative delay lets the animation carry on when the page redraws halfway.
    h(
      'span',
      {class: `face${isTumbling ? ' tumble' : ''}`, style: isTumbling && `--elapsed: ${-Math.round(elapsed)}ms`},
      PIPS[value ?? 0].map(cell => h('i', {class: `pip p${cell}`}))
    )
  )
}

function status() {
  const p = G.current(game)
  if (isCutOff()) return 'No other player is connected. The game continues when someone is back.'
  if (!isMyTurn()) {
    const {last} = game
    const news = last ? `${game.players[last.player].name} wrote ${last.value} in ${rowName(last.row)}. ` : ''
    const now = game.called !== null ? `${p.name} called ${rowName(game.called)}.` : `${p.name} is playing.`
    return isOffline(p) ? `${p.name} is offline.` : news + now
  }
  if (!game.rolls) return isLocal ? `${p.name}, roll the dice.` : 'Your turn. Roll the dice.'
  if (game.called !== null) return `You called ${rowName(game.called)}.`
  if (G.mustCall(game)) return 'Only the Call column is left. Pick a row to call.'
  if (picked?.col === 'call') return 'Call it to keep rolling, or write it now.'
  if (game.rolls === 3) return 'Pick a cell to write in.'
  return 'Tap dice to keep them, or pick a cell to write in.'
}

function tray(mine) {
  if (game.over) return results()
  const active = isMyTurn() && !isCutOff()
  const kept = isMyTurn() ? held : (theirHeld(game) ?? new Set())
  const actions = []

  if (active) {
    const calling = picked?.col === 'call' && G.canCall(game, picked.row)
    if (calling) actions.push(button(`Call ${rowName(picked.row)}`, () => commit(G.call(game, picked.row)), {class: 'primary', 'data-key': 'call'}))
    else if (G.canRoll(game))
      actions.push(
        button(game.rolls ? `Roll again (${3 - game.rolls} left)` : 'Roll', () => commit(G.roll(game, [...held])), {
          class: 'primary',
          'data-key': 'roll',
          disabled: held.size === 5
        })
      )
    if (picked)
      actions.push(
        button(
          `Write ${hints ? `${G.score(ROWS[picked.row], game.dice)} ` : ''}in ${rowName(picked.row)}`,
          () => commit(G.write(game, picked.col, picked.row)),
          {class: 'write', 'data-key': 'write'}
        )
      )
  } else if (mine >= 0 && !isCutOff() && isOffline(G.current(game))) {
    const p = G.current(game)
    if (Date.now() - (offlineSince.get(p.id) ?? Date.now()) >= SKIP_AFTER_MS)
      actions.push(button(`Continue without ${p.name}`, () => commit(G.skip(game)), {'data-key': 'skip'}))
  }

  const text = status()
  if (live.textContent !== text) live.textContent = text
  return h(
    'footer',
    {class: 'tray'},
    problem && h('p', {class: 'problem'}, problem),
    h('p', {class: 'status'}, text),
    h(
      'div',
      {class: 'dice'},
      Array.from({length: 5}, (_, i) => die(game.dice?.[i], i, active && game.rolls > 0 && game.rolls < 3 && !G.mustCall(game), kept.has(i)))
    ),
    h('div', {class: 'actions'}, actions)
  )
}

function results() {
  const ranked = game.players.map(p => ({name: p.name, total: G.total(p)})).sort((a, b) => b.total - a.total)
  const winners = ranked.filter(p => p.total === ranked[0].total)
  const headline = ranked.length === 1 ? `${ranked[0].total} points` : winners.length > 1 ? `Tie: ${winners.map(w => w.name).join(', ')}` : `${ranked[0].name} wins`
  live.textContent = headline
  const again = () => {
    const players = isLocal ? game.players : shuffle(net.people())
    start([...players], game.cols)
  }
  return h(
    'footer',
    {class: 'tray'},
    h('div', {class: 'results'}, h('h2', {}, headline), ranked.length > 1 && h('ol', {}, ranked.map(p => h('li', {}, h('span', {}, p.name), h('b', {}, String(p.total)))))),
    h('div', {class: 'actions'}, button('Play again', again, {class: 'primary', 'data-key': 'again', disabled: isCutOff()}))
  )
}

function trackPresence() {
  if (!net || !game) return
  for (const p of game.players) {
    if (!isOffline(p)) offlineSince.delete(p.id)
    else if (!offlineSince.has(p.id)) {
      offlineSince.set(p.id, Date.now())
      setTimeout(render, SKIP_AFTER_MS + 50)
    }
  }
}

function render() {
  trackPresence()
  if (game && game.called !== null) picked = {col: 'call', row: game.called}
  if (game) table()
  else if (isLocal) localSetup()
  else lobby()
  const turn = game && `${game.id}:${game.turn}:${game.over}`
  if (turn && turn !== shownTurn) {
    app.querySelector('.tab.active')?.scrollIntoView({block: 'nearest', inline: 'nearest'})
    if (net && isMyTurn() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(80)
    shownTurn = turn
  }
  document.title = game && net && isMyTurn() ? 'Your turn – Jamba' : 'Jamba'
}

// --- Start

const keepAwake = () => navigator.wakeLock?.request('screen').catch(() => {})

// Phones drop connections in the background. Reloading rejoins the room and keeps the game.
let hiddenAt = null
async function onVisibility() {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now()
    return
  }
  keepAwake()
  const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
  if (away > STALE_AFTER_MS && !(await net.healthy()) && document.visibilityState === 'visible') location.reload()
}

function watchTabs() {
  const channel = new BroadcastChannel(`jamba:${code}`)
  channel.onmessage = ({data}) => {
    otherTab = data !== 'bye'
    if (data === 'hello') channel.postMessage('here')
    if (net) render()
  }
  channel.postMessage('hello')
  addEventListener('pagehide', () => channel.postMessage('bye'))
}

async function enter() {
  watchTabs()
  mount(h('section', {class: 'pad'}, h('h1', {}, `Room ${code}`), h('p', {}, 'Connecting…')))
  const early = []
  let ready = false
  const whenReady = fn => (...args) => (ready ? fn(...args) : early.push(() => fn(...args)))
  try {
    const {connect} = await import('./net.js?v=4')
    net = await connect(code, store.get('jamba:name'), {
      onChange: whenReady(() => render()),
      onGame: whenReady(adopt),
      onProblem: whenReady(text => {
        problem = text
        render()
      })
    })
  } catch (error) {
    console.error(error)
    return home('Couldn’t open the room. Your browser may block direct connections (WebRTC).')
  }
  ready = true
  early.forEach(fn => fn())
  if (game) net.publish(game)
  if (held.size) shareHeld()
  render()
  keepAwake()
  document.addEventListener('visibilitychange', onVisibility)
}

const saved = store.get(storageKey)
if (G.isGame(saved)) {
  game = saved
  restoreHeld()
}

if (isLocal) {
  if (game?.over) game = null
  render()
} else if (code && store.get('jamba:name')) enter()
else {
  game = null
  home()
}
