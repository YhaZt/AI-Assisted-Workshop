import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { chromium } from '@playwright/test'

const root = process.cwd()
const appPort = 5197
const wrapperPort = 5198
const appUrl = `http://localhost:${appPort}`
const database = path.join(root, 'qa', `framed-session-${process.pid}.db`)
let server
let browser

const wrapper = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(`<!doctype html><html><title>Cross-site preview simulation</title><body style="margin:0"><iframe title="Portal preview" style="width:100%;height:100vh;border:0" src="${appUrl}/#/login"></iframe></body></html>`)
})

async function startServer() {
  await fs.access(path.join(root, 'dist', 'index.html'))
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(appPort), CMI_DB_PATH: database, COOKIE_SECURE: 'true', CMI_EMBEDDED_PREVIEW: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(`${appUrl}/api/health`)).ok) return } catch { /* server is starting */ }
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw new Error('Framed-session test server did not start.')
}
async function stopServer() {
  if (!server || server.exitCode !== null) return
  await new Promise(resolve => { server.once('exit', resolve); server.kill('SIGTERM') })
}

try {
  await startServer()
  await new Promise((resolve, reject) => wrapper.listen(wrapperPort, '127.0.0.1', resolve).once('error', reject))
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCookieControls', {
    enableThirdPartyCookieRestriction: true,
    disableThirdPartyCookieMetadata: true,
    disableThirdPartyCookieHeuristics: true,
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  const portalFrame = () => {
    const frame = page.frames().find(item => item.url().startsWith(appUrl))
    assert.ok(frame, 'The portal preview frame should be available.')
    return frame
  }

  await page.goto(`http://127.0.0.1:${wrapperPort}`, { waitUntil: 'networkidle' })
  let frame = portalFrame()
  await frame.getByRole('button', { name: /Administrator Full CMI management/ }).click()
  await frame.getByRole('button', { name: 'Sign in to portal' }).click()
  await frame.locator('.welcome-banner').waitFor({ timeout: 15000 })
  assert.match(frame.url(), /portal\/overview/)
  assert.equal(await frame.locator('.app-toast').count(), 0)
  console.log('✓ Login reaches the dashboard inside a cross-site frame with third-party cookies restricted')

  const session = (await context.cookies(appUrl)).find(cookie => cookie.name === 'cmi_session')
  assert.equal(session?.httpOnly, true)
  assert.equal(session?.secure, true)
  assert.equal(session?.sameSite, 'None')
  assert.ok(session?.partitionKey, 'The preview session must be partitioned for the embedding site.')
  console.log('✓ Session is Secure, HTTP-only, SameSite=None, and partitioned by the preview site')

  // A full document navigation in the frame verifies that the cookie is sent again.
  await frame.goto(`${appUrl}/#/portal/overview`, { waitUntil: 'networkidle' })
  frame = portalFrame()
  await frame.locator('.welcome-banner').waitFor()
  await frame.goto(`${appUrl}/#/portal/researchers`)
  await frame.locator('.data-table tbody tr').first().waitFor()
  assert.equal(await frame.locator('.data-table tbody tr').count(), 12)
  console.log('✓ Full-frame reload and protected admin navigation retain the session')

  const logoutStatus = await frame.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }).then(response => response.status))
  assert.equal(logoutStatus, 200)
  assert.equal((await context.cookies(appUrl)).some(cookie => cookie.name === 'cmi_session'), false)
  console.log('✓ Sign-out clears the partitioned preview cookie')
  assert.deepEqual(errors, [])
  console.log('✓ Zero JavaScript runtime errors in the framed-session workflow')
} finally {
  if (browser) await browser.close()
  if (wrapper.listening) await new Promise(resolve => wrapper.close(resolve))
  await stopServer()
  for (const suffix of ['', '-wal', '-shm']) await fs.rm(`${database}${suffix}`, { force: true })
}
