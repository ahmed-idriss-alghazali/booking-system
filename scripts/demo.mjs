#!/usr/bin/env node
/**
 * Runs the app in demo mode without touching your real configuration.
 *
 *   npm run demo            -> http://localhost:3000
 *   PORT=3100 npm run demo  -> another port
 *
 * Every variable documented in .env.example is set for the child process from
 * .env.demo (or to an empty string when .env.demo does not define it). Real
 * process environment variables win over .env files in Next.js, so values from
 * a developer's .env.local (branding, Azure credentials, ...) cannot leak into
 * the demo. The demo uses its own data file (demo-data.json) and build folder
 * (.next-demo), so data.json and .next are left alone.
 */
import { readFileSync, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function parseEnvFile(file) {
  const out = {}
  if (!existsSync(file)) return out
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1)
    out[key] = value
  }
  return out
}

const documented = parseEnvFile(path.join(root, '.env.example'))
const demo = parseEnvFile(path.join(root, '.env.demo'))

const env = { ...process.env }
for (const key of Object.keys(documented)) env[key] = ''
Object.assign(env, demo)
env.NEXT_DIST_DIR = '.next-demo'

const port = process.env.PORT || '3000'
const require = createRequire(import.meta.url)
const nextBin = require.resolve('next/dist/bin/next', { paths: [root] })

console.log(`\n  Demo mode: http://localhost:${port}  (staff login: /admin/login)\n`)

const child = spawn(process.execPath, [nextBin, 'dev', '-p', port], {
  cwd: root,
  env,
  stdio: 'inherit',
})
child.on('exit', code => process.exit(code ?? 0))
