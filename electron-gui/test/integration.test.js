'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs/promises')
const { createService } = require('../process-service')
test('process enumeration and signals act only on a disposable owned child', { timeout: 15000 }, async t => {
  if (!process.getuid || process.getuid() === 0) return t.skip('Requires a regular Linux user; root control is deliberately disabled')
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL') })
  const service = createService({ enabled: () => true })
  const data = await service.snapshot()
  assert.ok(data.processes.some(p => p.pid === child.pid))
  await service.action('pause', child.pid)
  // A successful kill(2) queues the signal; the scheduler may not have stopped it yet.
  let state = ''
  for (let attempt = 0; attempt < 40; attempt++) {
    const status = await fs.readFile(`/proc/${child.pid}/status`, 'utf8')
    state = status.match(/^State:\s+(\S)/m)?.[1] || ''
    if (state === 'T') break
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.equal(state, 'T', 'The disposable child should reach stopped state within one second')
  await service.action('resume', child.pid)
  await service.action('niceness', child.pid, 10)
  const closed = once(child, 'close')
  await service.action('kill', child.pid)
  const [, signal] = await closed
  assert.equal(signal, 'SIGTERM')
})
