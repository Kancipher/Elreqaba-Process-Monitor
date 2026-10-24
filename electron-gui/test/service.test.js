'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createService, parseStat, validPid } = require('../process-service')
const stat = (name = 'space ) name', start = '500') => `450 (${name}) ` + Array.from({ length: 20 }, (_, i) => i === 19 ? start : '0').join(' ')
test('PID validation rejects group IDs, coercion, shell input and wrapping', () => {
  for (const value of [0, 1, -1, 2147483648, '500;touch /tmp/x', '500', null, 2.5, process.pid]) assert.throws(() => validPid(value))
  assert.equal(validPid(450), 450)
})
test('proc parser handles spaces and nested closing parentheses', () => {
  assert.deepEqual(parseStat(stat()), { name: 'space ) name', start: '500' }); assert.throws(() => parseStat('bad'))
})
function fixture(options = {}) {
  const signals = [], commands = []
  const service = createService({ uid: () => 1000, euid: () => 1000, enabled: () => true, list: async () => ['450'],
    readFile: async file => file.endsWith('status') ? 'Uid:\t1000\t1000\t1000\t1000\nVmRSS: 2048 kB\n' : stat(),
    execute: async (...args) => { commands.push(args); return { stdout: '100\n' } },
    signal: (...args) => signals.push(args), ...options })
  return { service, signals, commands }
}
test('actions use validated signals and argv without a shell', async () => {
  const { service, signals, commands } = fixture()
  for (const action of ['kill', 'pause', 'resume']) await service.action(action, 450, undefined, '500')
  assert.deepEqual(signals, [[450, 'SIGTERM'], [450, 'SIGSTOP'], [450, 'SIGCONT']])
  await service.action('niceness', 450, 10, '500')
  assert.equal(commands[0][0], '/usr/bin/renice'); assert.deepEqual(commands[0][1], ['10', '-p', '450'])
  for (const value of ['10;id', null, 20, -21, 1.5]) await assert.rejects(service.action('niceness', 450, value, '500'))
  await assert.rejects(service.action('exec', 450, 0, '500'))
})
test('read-only, root, changed credentials, ownership and PID reuse fail closed', async () => {
  const variations = [{ enabled: () => false }, { uid: () => 0, euid: () => 0 }, { euid: () => 2000 },
    { readFile: async file => file.endsWith('status') ? 'Uid: 2000 2000 2000 2000' : stat() }]
  for (const options of variations) {
    const { service, signals } = fixture(options)
    await assert.rejects(service.action('kill', 450, undefined, '500')); assert.equal(signals.length, 0)
  }
  const { service, signals } = fixture()
  await assert.rejects(service.action('kill', 450, undefined, 'old-start')); assert.equal(signals.length, 0)
  await assert.rejects(service.action('kill', 450))
})
test('snapshot converts RSS KiB to bytes and keeps process names as data', async () => {
  const { service } = fixture({ readFile: async file => file.endsWith('status') ? 'Uid: 1000 1000 1000 1000\nVmRSS: 2048 kB\n' : stat('<img src=x onerror=alert(1)>') })
  const data = await service.snapshot()
  assert.equal(data.processes[0].memory, 2097152)
  assert.equal(data.processes[0].name, '<img src=x onerror=alert(1)>')
  await service.action('pause', 450)
})
test('CPU sampling uses elapsed time and CLK_TCK rather than percentage guesses', async t => {
  let clock = 1000, ticks = 100
  t.mock.method(Date, 'now', () => clock)
  const { service } = fixture({ readFile: async file => {
    if (file.endsWith('status')) return 'Uid: 1000 1000 1000 1000\nVmRSS: 2048 kB\n'
    const fields = Array.from({ length: 20 }, (_, i) => i === 19 ? '500' : i === 11 ? String(ticks) : '0')
    return `450 (worker) ${fields.join(' ')}`
  } })
  assert.equal((await service.snapshot()).processes[0].cpu, 0)
  ticks += 50; clock += 500
  assert.equal((await service.snapshot()).processes[0].cpu, 100)
})
