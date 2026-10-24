'use strict'
const fs = require('node:fs/promises')
const os = require('node:os')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const run = promisify(execFile)
function validPid(pid) {
  if (!Number.isInteger(pid) || pid < 2 || pid > 2147483647 || pid === process.pid) throw new Error('Invalid or protected PID')
  return pid
}
function parseStat(text) {
  const close = text.lastIndexOf(')')
  if (close < 0) throw new Error('Invalid process stat')
  const fields = text.slice(close + 1).trim().split(/\s+/)
  if (fields.length < 20 || !/^\d+$/.test(fields[19])) throw new Error('Invalid process identity')
  return { name: text.slice(text.indexOf('(') + 1, close), start: fields[19] }
}
function createService({ readFile = fs.readFile, list = () => fs.readdir('/proc'), execute = run, signal = process.kill,
  uid = () => process.getuid(), euid = () => process.geteuid(), enabled = () => process.env.ELREQABA_ALLOW_CONTROL === '1' } = {}) {
  const identities = new Map()
  let lastCpu = null, tickRate = null, samples = new Map()
  async function snapshot() {
    if (process.platform !== 'linux') throw new Error('This reviewed build supports Linux')
    if (tickRate === null) {
      tickRate = Number((await execute('/usr/bin/getconf', ['CLK_TCK'], { timeout: 3000, maxBuffer: 4096 })).stdout.trim())
      if (!Number.isFinite(tickRate) || tickRate <= 0) throw new Error('Cannot determine CPU clock ticks')
    }
    const nextSamples = new Map()
    const ids = (await list()).filter(id => /^\d+$/.test(id))
    const processes = []
    const now = Date.now()
    for (let offset = 0; offset < ids.length; offset += 32) {
      const batch = await Promise.all(ids.slice(offset, offset + 32).map(async id => {
        try {
          const [text, status] = await Promise.all([readFile(`/proc/${id}/stat`, 'utf8'), readFile(`/proc/${id}/status`, 'utf8')])
          const stat = parseStat(text)
          const fields = text.slice(text.lastIndexOf(')') + 1).trim().split(/\s+/)
          const ticks = Number(fields[11]) + Number(fields[12])
          const key = `${id}:${stat.start}`
          const before = samples.get(key)
          // Linux USER_HZ is obtained from getconf rather than assuming 100.
          const cpu = before && now > before.now ? Math.max(0, (ticks - before.ticks) * 100000 / tickRate / (now - before.now)) : 0
          nextSamples.set(key, { now, ticks })
          return { pid: Number(id), ppid: Number(fields[1]), cpu,
            memory: Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] || 0) * 1024,
            state: fields[0], niceness: Number(fields[16]), name: stat.name,
            command: stat.name, iconPath: null, start: stat.start }
        } catch { return null }
      }))
      processes.push(...batch.filter(Boolean))
    }
    samples = nextSamples
    identities.clear()
    for (const p of processes) identities.set(p.pid, p.start)
    const cpus = os.cpus().map(c => c.times)
    const total = cpus.reduce((n, c) => n + Object.values(c).reduce((a, b) => a + b, 0), 0)
    const idle = cpus.reduce((n, c) => n + c.idle, 0)
    const cpuUsage = lastCpu && total > lastCpu.total ? 100 * (1 - (idle - lastCpu.idle) / (total - lastCpu.total)) : 0
    lastCpu = { total, idle }
    return { processes: processes.sort((a, b) => b.cpu - a.cpu), metrics: {
      totalMemory: os.totalmem(), usedMemory: os.totalmem() - os.freemem(), cpuUsage,
      timestamp: new Date().toLocaleTimeString(), processData: processes.map(({ name, cpu, memory }) => ({ name, cpu, memory }))
    } }
  }
  async function identity(pid) { return parseStat(await readFile(`/proc/${validPid(pid)}/stat`, 'utf8')).start }
  async function action(action, pid, niceness, expectedStart) {
    validPid(pid)
    if (!['kill', 'pause', 'resume', 'niceness'].includes(action)) throw new Error('Unknown action')
    if (action === 'niceness' && (!Number.isInteger(niceness) || niceness < -20 || niceness > 19)) throw new Error('Niceness must be -20..19')
    if (!enabled()) throw new Error('Read-only mode: explicitly enable ELREQABA_ALLOW_CONTROL=1')
    if (uid() === 0 || euid() !== uid()) throw new Error('Control disabled for root or changed credentials')
    const status = await readFile(`/proc/${pid}/status`, 'utf8')
    const owner = status.match(/^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/m)
    if (!owner || owner.slice(1).some(value => Number(value) !== uid())) throw new Error('Only same-user processes can be controlled')
    const observed = expectedStart || identities.get(pid)
    if (!observed || await identity(pid) !== observed) throw new Error('Process changed; refresh before acting')
    if (action === 'niceness') await execute('/usr/bin/renice', [String(niceness), '-p', String(pid)], { timeout: 3000, maxBuffer: 4096 })
    else signal(pid, { kill: 'SIGTERM', pause: 'SIGSTOP', resume: 'SIGCONT' }[action])
    return { success: true, action, pid }
  }
  return { snapshot, identity, action }
}
module.exports = { createService, parseStat, validPid }
