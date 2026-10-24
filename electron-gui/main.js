'use strict'
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createService, validPid } = require('./process-service')
const service = createService()
const tracked = new Map()
const page = pathToFileURL(path.join(__dirname, 'index.html')).href
let window, timer, updating = false
const trusted = event => window && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page
function createWindow() {
  window = new BrowserWindow({ width: 1100, height: 750, icon: path.join(__dirname, 'assets/app-icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  window.on('closed', () => { window = null; clearInterval(timer) })
  window.loadFile(path.join(__dirname, 'index.html'))
  window.webContents.on('did-finish-load', update)
  timer = setInterval(update, 2000)
}
async function update() {
  if (updating || !window || window.isDestroyed()) return
  updating = true
  try {
    const data = await service.snapshot()
    for (const [pid, start] of tracked) if (!data.processes.some(p => p.pid === pid && p.start === start)) tracked.delete(pid)
    if (window && !window.isDestroyed()) window.webContents.send('process-update', { ...data, trackedProcesses: data.processes.filter(p => tracked.has(p.pid)) })
  } catch { /* Leave the last sample visible; do not leak process data in logs. */ }
  finally { updating = false }
}
ipcMain.on('process-action', async (event, payload) => {
  if (!trusted(event)) return
  const { action, pid, niceness, expectedStart } = payload || {}
  let result
  try {
    if (typeof expectedStart !== 'string' || !/^\d{1,24}$/.test(expectedStart)) throw new Error('Refresh the process list before acting');
    result = await service.action(action, pid, niceness, expectedStart)
  }
  catch (error) { result = { success: false, action, pid, error: error.message } }
  if (Number.isInteger(pid) && !event.sender.isDestroyed()) event.sender.send(`process-action-result-${pid}`, result)
})
ipcMain.on('track-process', async (event, pid) => {
  if (!trusted(event) || tracked.size >= 256) return
  try { const start = await service.identity(validPid(pid)); tracked.set(pid, start); await update() } catch { /* Exited/protected PID */ }
})
ipcMain.on('untrack-process', (event, pid) => { if (trusted(event)) tracked.delete(pid) })
ipcMain.on('refresh-processes', event => { if (trusted(event)) update() })
ipcMain.handle('check-process-exists', async (event, pid) => {
  if (!trusted(event)) return false
  try { await service.identity(pid); return true } catch { return false }
})
app.whenReady().then(createWindow)
app.on('activate', () => { if (!window) createWindow() })
app.on('window-all-closed', () => { clearInterval(timer); app.quit() })
