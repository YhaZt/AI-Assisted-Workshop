import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const port = 5196
const base = `http://127.0.0.1:${port}/api`
const database = path.join(root, 'qa', `session-restart-${process.pid}.db`)
let server

async function start() {
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: root, env: { ...process.env, PORT: String(port), CMI_DB_PATH: database }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(`${base}/health`)).ok) return } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw new Error('Session test server did not start.')
}
async function stop() {
  if (!server || server.exitCode !== null) return
  await new Promise(resolve => { server.once('exit', resolve); server.kill('SIGTERM') })
}

try {
  await start()
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@minsu.edu.ph', password: 'CMIadmin2026!' }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie')?.split(';')[0]
  assert.ok(cookie?.startsWith('cmi_session='))
  await stop()

  await start()
  const me = await fetch(`${base}/auth/me`, { headers: { cookie } })
  const meData = await me.json()
  assert.equal(me.status, 200)
  assert.equal(meData.user.email, 'admin@minsu.edu.ph')
  const dashboard = await fetch(`${base}/admin/overview`, { headers: { cookie } })
  assert.equal(dashboard.status, 200)
  const data = await dashboard.json()
  assert.equal(data.totals.proposals, 49)
  console.log('✓ HTTP-only session cookie remains valid after a complete API process restart')
  console.log('✓ Persisted session authorizes the protected dashboard after restart')
} finally {
  await stop()
  for (const suffix of ['', '-wal', '-shm']) await fs.rm(`${database}${suffix}`, { force: true })
}
