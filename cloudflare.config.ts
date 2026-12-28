import {bindings, defineConfig, exports} from 'cf/config'

export default defineConfig({
  worker: {
    name: 'jamba',
    compatibilityDate: '2026-12-01',
    entrypoint: './server/worker.js',
    // Per address. The namespace is a number that no other Worker in the account uses.
    env: {CONNECTIONS: bindings.rateLimit({namespace: '3', simple: {limit: 120, period: 60}})},
    exports: {Room: exports.durableObject({storage: 'sqlite'})},
    observability: {enabled: true}
  }
})
