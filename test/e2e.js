// Plays the real build in browsers. `npm run e2e [firefox] [text]`; `text` picks tests by name.
// URL=https://… tests a deployed game instead of a local build. CHROMIUM_PATH uses another Chromium than Playwright's.
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium, firefox} from 'playwright'
import {build, run} from '../scripts/cloud.js'

const args = process.argv.slice(2)
const engine = args[0] === 'firefox' ? firefox : chromium
const filter = args.filter(arg => arg !== 'firefox').join(' ')
const root = mkdtempSync(join(tmpdir(), 'jamba-e2e-'))
if (!process.env.URL) await build(root)
const server = process.env.URL ? null : await run(root)
const base = process.env.URL ?? server.url.href
const browser = await engine.launch({executablePath: engine === chromium ? process.env.CHROMIUM_PATH : undefined})

const tests = {}

async function open({hash = '', init, ...options} = {}) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce', ...options})
  if (init) await context.addInitScript(init)
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.errors = []
  page.asked = []
  page.answer = false
  page.on('pageerror', error => page.errors.push(String(error)))
  page.on('dialog', dialog => {
    page.asked.push(dialog.message())
    return page.answer ? dialog.accept() : dialog.dismiss()
  })
  await page.goto(base + hash)
  return page
}

const key = name => `[data-key=${name}]`
const status = page => page.textContent('.status')
const isMine = async page => (await status(page)).startsWith('Your turn')
const back = page => page.evaluate(() => void setTimeout(() => history.back()))
const pens = page => page.locator('.sheet.front .pen').count()

async function playTurn(page) {
  await page.click(key('roll'))
  await page.locator('.sheet.front .cell').first().click()
  await page.click(key('write'))
}

async function createRoom(name, options) {
  const page = await open(options)
  await page.fill('#name', name)
  await page.click('text=Create a room')
  await page.waitForSelector('.people')
  return page
}

async function joinRoom(host, name, options) {
  const page = await open({hash: new URL(host.url()).hash, ...options})
  await page.fill('#name', name)
  await page.click('text=Join room')
  await page.waitForSelector('.people, .tray')
  return page
}

async function startGame(names, options) {
  const pages = [await createRoom(names[0], options)]
  for (const name of names.slice(1)) pages.push(await joinRoom(pages[0], name, options))
  await pages[0].waitForFunction(n => document.querySelectorAll('.people li').length === n, names.length)
  await pages[0].click(key('start'))
  await Promise.all(pages.map(page => page.waitForSelector('.tray')))
  return pages
}

async function current(pages) {
  for (let i = 0; i < 100; i++) {
    for (const page of pages) if (await isMine(page)) return page
    await pages[0].waitForTimeout(50)
  }
  throw new Error('nobody has the turn')
}

async function startLocal(page, names = 'X, Y') {
  await page.fill('#names', names)
  await page.click(key('start'))
  await page.waitForSelector('.tray')
}

tests['three players take turns and all see the same scores'] = async () => {
  const pages = await startGame(['Ana', 'Boško', 'Čedo'])
  for (let i = 0; i < 9; i++) {
    const page = await current(pages)
    await playTurn(page)
    await page.waitForFunction(() => !document.querySelector('.status').textContent.startsWith('You'))
  }
  const totals = () => Promise.all(pages.map(async page => (await page.locator('.tab-total').allTextContents()).join()))
  await pages[0].waitForTimeout(500)
  assert.equal(new Set(await totals()).size, 1)
  return pages
}

tests['others see the dice that are kept; a refresh changes nothing'] = async () => {
  const pages = await startGame(['Ana', 'Bo'])
  const player = await current(pages)
  const other = pages.find(page => page !== player)
  await player.click(key('roll'))
  await player.click(key('die-1'))
  await player.click(key('die-3'))
  const held = page => page.waitForFunction(() => [...document.querySelectorAll('.die')].map(d => d.ariaPressed === 'true').join() === 'false,true,false,true,false')
  await held(other)
  await player.reload()
  await held(player)
  await other.reload()
  await held(other)
  await player.click(key('roll'))
  await player.waitForSelector('text=Roll again (1 left)')
  return pages
}

tests['a double tap rolls once'] = async () => {
  const pages = await startGame(['Ana', 'Bo'])
  const player = await current(pages)
  await player.evaluate(() => {
    const button = document.querySelector('[data-key=roll]')
    button.click()
    button.click()
  })
  await player.waitForSelector('text=Roll again (2 left)')
  await player.waitForTimeout(300)
  assert.equal(await player.locator('text=Roll again (2 left)').count(), 1)
  return pages
}

tests['a player can move while the others are away, and be skipped after a while'] = async () => {
  const pages = await startGame(['Ana', 'Bo'])
  const player = await current(pages)
  const other = pages.find(page => page !== player)
  const link = other.url()
  await other.goto('about:blank')
  await player.waitForSelector('.tab.offline')
  await playTurn(player)
  await player.waitForSelector('text=is offline')
  await other.goto(link)
  await other.waitForSelector(key('roll'))
  await other.goto('about:blank')
  await player.click(key('skip'), {timeout: 20_000})
  await player.waitForSelector(key('roll'))
  await other.goto(link)
  await player.waitForFunction(() => !document.querySelector('.tab.offline'))
  return [player]
}

function recordSockets() {
  window.sockets = []
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args)
      window.sockets.push(this)
    }
  }
}

tests['the connection comes back by itself'] = async () => {
  const pages = await startGame(['Ana', 'Bo'], {init: recordSockets})
  const player = await current(pages)
  await player.evaluate(() => window.sockets.at(-1).close())
  await player.waitForFunction(() => window.sockets.length > 1 && window.sockets.at(-1).readyState === 1)
  await playTurn(player)
  await player.waitForFunction(() => !document.querySelector('.status').textContent.startsWith('You'))
  await player.context().setOffline(true)
  await player.evaluate(() => window.sockets.at(-1).close())
  await player.waitForSelector('text=No connection to the server')
  await player.context().setOffline(false)
  await player.waitForFunction(() => !document.querySelector('.problem'), null, {timeout: 15_000})
  return pages
}
tests['a whole game, a rematch, and leaving without a question'] = async () => {
  const page = await open({hash: '#local'})
  for (const column of ['down', 'up', 'call']) await page.click(key(`col-${column}`))
  await startLocal(page)
  for (let i = 0; i < 26; i++) await playTurn(page)
  await page.waitForSelector('.results')
  await page.click(key('again'))
  assert.equal(await pens(page), 0)
  for (let i = 0; i < 26; i++) await playTurn(page)
  await page.click(key('leave'))
  await page.waitForSelector('#name')
  assert.deepEqual(page.asked, [])
  return [page]
}

tests['calling a row survives a refresh'] = async () => {
  const page = await open({hash: '#local'})
  for (const column of ['down', 'up', 'free']) await page.click(key(`col-${column}`))
  await startLocal(page)
  await page.click(key('roll'))
  await page.click(key('cell-call-7'))
  await page.click(key('call'))
  await page.reload()
  await page.waitForSelector('text=You called Min')
  await page.click(key('roll'))
  await page.click(key('write'))
  await page.waitForSelector('text=Y, roll the dice')
  return [page]
}

tests['Leave and the back button ask first'] = async () => {
  const pages = await startGame(['Ana', 'Bo'])
  const [page] = pages
  const link = page.url()
  await page.click(key('leave'))
  assert.equal(page.asked.length, 1)
  for (let i = 2; i < 4; i++) {
    await back(page)
    await page.waitForTimeout(600)
    assert.equal(page.asked.length, i)
    assert.equal(await page.locator('.tray').count(), 1)
  }
  page.answer = true
  await back(page)
  await page.waitForSelector('#name')
  await page.goto(link)
  await page.waitForSelector('.tray')
  return pages
}

tests['two tabs of one browser are told so'] = async () => {
  const page = await createRoom('Ana')
  const second = await page.context().newPage()
  await second.goto(page.url())
  await second.waitForSelector('text=open in another tab')
  await page.waitForSelector('text=open in another tab')
  assert.equal(await page.locator('.people li').count(), 1)
  assert.ok(await page.locator(key('start')).isDisabled())
  return [page]
}

tests['links and codes'] = async () => {
  const extra = await open({hash: '#ABCDEF%E2%80%A6'})
  await extra.waitForSelector('text=Join room ABCDEF')
  const broken = await open({hash: '#%E0%A4%A'})
  await broken.waitForSelector('text=no valid room code')
  const typed = await open()
  await typed.fill('#name', 'Bo')
  await typed.fill('#code', 'abc234')
  await typed.click('button:text-is("Join room")')
  await typed.waitForSelector('text=Room ABC234')
  await typed.waitForSelector('.people')
  return [extra, broken, typed]
}

tests['with blocked storage the page asks for the name again, then works'] = async () => {
  const init = () => Object.defineProperty(window, 'localStorage', {get: () => { throw new Error('blocked') }})
  const host = await open({init})
  await host.fill('#name', 'Ana')
  await host.click('text=Create a room')
  await host.waitForSelector('text=Join room')
  await host.fill('#name', 'Ana')
  await host.click('text=Join room')
  await host.waitForSelector('.people')
  const guest = await joinRoom(host, 'Bo', {init})
  await host.click(key('start'))
  await guest.waitForSelector('.tray')
  await playTurn(await current([host, guest]))
  return [host, guest]
}

tests['someone who comes late watches'] = async () => {
  const pages = await startGame(['Ana', 'Bo'])
  const late = await joinRoom(pages[0], 'Cy')
  await playTurn(await current(pages))
  await late.waitForSelector('text=wrote')
  assert.equal(await late.locator('.actions button').count(), 0)
  return [...pages, late]
}

tests['small phones: nothing sticks out, the current tab is in view'] = async () => {
  const page = await open({hash: '#local', viewport: {width: 320, height: 568}})
  await startLocal(page, 'Anamarija,Boris,Cvijeta,Dragutin,Eduard,Franjo,Gordana,Hrvoje')
  for (let i = 0; i < 9; i++) {
    const [width, isVisible] = await page.evaluate(() => {
      const {left, right} = document.querySelector('.tab.active').getBoundingClientRect()
      return [document.documentElement.scrollWidth, left >= -1 && right <= innerWidth + 1]
    })
    assert.ok(width <= 320, `page is ${width} wide`)
    assert.ok(isVisible, `turn ${i}`)
    await playTurn(page)
  }
  return [page]
}

const check = async ([name, test]) => {
  try {
    const pages = await test()
    assert.deepEqual(pages.flatMap(page => page.errors), [])
    await Promise.all(pages.map(page => page.context().close()))
    console.log('ok    ', name)
  } catch (error) {
    process.exitCode = 1
    console.log('FAILED', name, '\n', error.message.split('\n').slice(0, 8).join('\n  '))
  }
}

const chosen = Object.entries(tests).filter(([name]) => name.includes(filter))
const queue = [...chosen]
await Promise.all(Array.from({length: 4}, async () => { while (queue.length) await check(queue.shift()) }))
await browser.close()
await server?.stop()
rmSync(root, {recursive: true})
