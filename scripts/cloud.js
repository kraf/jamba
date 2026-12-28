// Puts the files where `cf deploy --prebuilt` looks for them. Without --build, runs them here in Cloudflare's runtime.
import {cp, mkdir, readFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {
  cleanBuildOutputDir,
  getWorkerAssetsDir,
  getWorkerBundleDir,
  readBuildOutput,
  writeRootConfig,
  writeWorkerConfig
} from '@cloudflare/build-output-utils'
import {resolveAndParseConfig} from '@cloudflare/config'
import {Miniflare} from 'miniflare'
import config from '../cloudflare.config.ts'

const ROOT = join(import.meta.dirname, '..')
const MAIN = 'server/worker.js'
const MODULES = [MAIN, 'server/room.js', 'public/src/game.js', 'public/src/protocol.js']

export async function build(target = ROOT) {
  const buildContext = {mode: 'production', isPreview: false}
  const parsed = await resolveAndParseConfig(config, buildContext)
  if (!parsed.success) throw parsed.error
  await cleanBuildOutputDir(target)
  await cp(join(ROOT, 'public'), getWorkerAssetsDir(target), {recursive: true})
  for (const file of MODULES) {
    const copy = join(getWorkerBundleDir(target), file)
    await mkdir(dirname(copy), {recursive: true})
    await cp(join(ROOT, file), copy)
  }
  const modules = Object.fromEntries(MODULES.map(file => [file, {type: 'esm'}]))
  await writeWorkerConfig({root: target, config: parsed.data.worker, manifest: {type: 'complete', mainModule: MAIN, modules}})
  await writeRootConfig({root: target, buildContext})
}

// `state` is a folder that outlives a restart.
export async function run(target = ROOT, {port = 0, state} = {}) {
  const {config, bundleDir, assetsDir} = (await readBuildOutput(target)).workers.default
  const {mainModule} = config.manifest
  const modules = {}
  for (const file of MODULES) modules[file] = {type: 'esm', contents: await readFile(join(bundleDir, file), 'utf8')}
  const server = new Miniflare({
    port,
    resourcePersistencePath: state,
    telemetry: {enabled: false},
    workers: [{config: {...config, manifest: {mainModule, modules}, assets: {...config.assets, directory: assetsDir, hasUserWorker: true}}}]
  })
  return {url: await server.ready, stop: () => server.dispose()}
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  await build()
  if (!process.argv.includes('--build')) console.log(`${(await run(ROOT, {port: Number(process.env.PORT ?? 8787)})).url}`)
}
