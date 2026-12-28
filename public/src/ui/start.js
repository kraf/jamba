import {COLS, MAX_NAME, MAX_PLAYERS, ROWS} from '../game.js'
import {settings} from '../store.js'
import {button, h, mount} from './dom.js'
import {COLUMNS} from './labels.js'

const canShare = !!navigator.share && matchMedia('(pointer: coarse)').matches
const columns = new Set(settings.get('columns', COLS))
const chosenColumns = () => COLS.filter(c => columns.has(c))

const problemBox = text => text && h('p', {class: 'problem'}, text)
const back = label => h('p', {class: 'aside'}, h('a', {href: '#'}, label))

// `code` is the room from the link, or empty.
export function home({code, problem, onJoin, onCreate}) {
  const name = h('input', {
    id: 'name',
    maxlength: MAX_NAME,
    autocomplete: 'nickname',
    required: true,
    value: settings.get('name', '')
  })
  const room = h('input', {
    id: 'code',
    class: 'code-input',
    maxlength: 6,
    pattern: '[A-Za-z0-9]{6}',
    title: 'Six letters and digits',
    autocapitalize: 'characters',
    autocomplete: 'off',
    required: true
  })
  const withName = action => event => {
    event.preventDefault()
    if (!name.value.trim()) return name.focus()
    settings.set('name', name.value.trim())
    action()
  }

  mount(
    h(
      'section',
      {class: 'pad welcome'},
      h('h1', {}, 'Jamba'),
      h('p', {}, 'The Balkan dice game with columns you fill down, up, freely or by calling your shot. Two to ten players.'),
      problemBox(problem),
      h(
        'form',
        {onsubmit: withName(() => (code ? onJoin(code) : onCreate()))},
        h('label', {for: 'name'}, 'Your name'),
        name,
        h('button', {class: 'primary'}, code ? `Join room ${code}` : 'Create a room')
      ),
      !code &&
        h(
          'form',
          {onsubmit: withName(() => onJoin(room.value))},
          h('label', {for: 'code'}, 'Or enter a room code'),
          h('div', {class: 'inline'}, room, h('button', {}, 'Join room'))
        ),
      h('p', {class: 'aside'}, h('a', {href: '#local'}, 'Play on one device'), ' by passing it around.')
    )
  )
}

export const connecting = (code, problem) =>
  mount(h('section', {class: 'pad'}, h('h1', {}, `Room ${code}`), problem ? problemBox(problem) : h('p', {}, 'Connecting…')))

const columnPicker = redraw =>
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
          onchange() {
            if (!columns.delete(c)) columns.add(c)
            settings.set('columns', chosenColumns())
            redraw()
          }
        }),
        h('span', {}, h('b', {}, COLUMNS[c].label), ` ${COLUMNS[c].help}`)
      )
    ),
    h(
      'p',
      {class: 'aside'},
      columns.size ? `${columns.size * ROWS.length} turns each. Fewer columns make a shorter game.` : 'Pick at least one column.'
    )
  )

async function invite(event) {
  const {currentTarget} = event
  const url = location.href
  if (canShare) return navigator.share({title: 'Jamba', url}).catch(() => {})
  try {
    await navigator.clipboard.writeText(url)
    currentTarget.textContent = 'Invite link copied'
  } catch {
    prompt('Copy this link', url)
  }
}

export function lobby({session, code, inOtherTab, redraw}) {
  const people = session.people()
  const enough = people.length > 1
  mount(
    h(
      'section',
      {class: 'pad'},
      h('h1', {}, `Room ${code}`),
      problemBox(
        inOtherTab
          ? 'This room is open in another tab of this browser. Both tabs are you, so they don’t count as two players.'
          : session.problem()
      ),
      h('p', {}, enough ? 'Anyone here can start the game.' : 'Only you are here. Send the link and keep this page open.'),
      h('ul', {class: 'people'}, people.map(p => h('li', {}, p.name, p.id === session.me && ' (you)'))),
      button(canShare ? 'Send invite link' : 'Copy invite link', invite, {'data-key': 'invite'}),
      columnPicker(redraw),
      button('Start game', () => session.start(chosenColumns()), {
        class: 'primary',
        'data-key': 'start',
        disabled: !enough || !columns.size
      }),
      back('Leave room')
    )
  )
}

const parseNames = text =>
  text
    .split(',')
    .map(name => name.trim().slice(0, MAX_NAME))
    .filter(Boolean)
    .slice(0, MAX_PLAYERS)

export function localSetup({session, redraw}) {
  const names = h('input', {
    id: 'names',
    'data-key': 'names',
    required: true,
    value: settings.get('names', ''),
    oninput: () => settings.set('names', names.value)
  })
  const submit = event => {
    event.preventDefault()
    const players = parseNames(names.value).map((name, i) => ({id: String(i), name}))
    if (players.length) session.start(players, chosenColumns())
  }
  mount(
    h(
      'form',
      {class: 'pad', onsubmit: submit},
      h('h1', {}, 'One device'),
      h('label', {for: 'names'}, 'Player names, separated by commas'),
      names,
      columnPicker(redraw),
      h('button', {class: 'primary', 'data-key': 'start', disabled: !columns.size}, 'Start game'),
      back('Back')
    )
  )
}
