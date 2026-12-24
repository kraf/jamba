import test from 'node:test'
import assert from 'node:assert/strict'
import {globSync, readFileSync} from 'node:fs'

const html = readFileSync('index.html', 'utf8')

test('every file of the page carries the same version', () => {
  const versions = new Set(Array.from(html.matchAll(/\?v=(\d+)/g), m => m[1]))
  assert.equal(versions.size, 1)
  const {imports} = JSON.parse(html.match(/<script type="importmap">([^]*?)<\/script>/)[1])
  const modules = globSync('src/**/*.js').map(file => `./${file}`).filter(file => file !== './src/main.js')
  assert.deepEqual(Object.keys(imports).sort(), modules.sort())
  for (const [file, target] of Object.entries(imports)) assert.equal(target.split('?')[0], file)
})
