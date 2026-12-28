const app = document.getElementById('app')
const live = document.getElementById('live')

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else el.setAttribute(key, value === true ? '' : value)
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false))
  return el
}

export const button = (label, onclick, props = {}) => h('button', {type: 'button', onclick, ...props}, label)

export const classes = (...names) => names.filter(Boolean).join(' ')

// Every change redraws the page. Elements with a data-key get their focus and scroll position back.
export function mount(...nodes) {
  const focused = document.activeElement?.dataset?.key
  const scrolled = [...app.querySelectorAll('[data-key]')].filter(el => el.scrollLeft).map(el => [el.dataset.key, el.scrollLeft])
  app.replaceChildren(...nodes)
  const find = key => app.querySelector(`[data-key="${key}"]`)
  if (focused) find(focused)?.focus({preventScroll: true})
  for (const [key, left] of scrolled) if (find(key)) find(key).scrollLeft = left
}

export function announce(text) {
  if (live.textContent !== text) live.textContent = text
}
