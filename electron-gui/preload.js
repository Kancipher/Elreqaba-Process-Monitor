'use strict'
const { contextBridge, ipcRenderer } = require('electron')
const outgoing = new Set(['process-action', 'track-process', 'untrack-process', 'refresh-processes'])
const incoming = channel => channel === 'process-update' || /^process-action-result-\d+$/.test(channel)
contextBridge.exposeInMainWorld('processMonitor', {
  send(channel, payload) { if (outgoing.has(channel)) ipcRenderer.send(channel, payload) },
  on(channel, callback) { if (incoming(channel) && typeof callback === 'function') ipcRenderer.on(channel, (_event, data) => callback(null, data)) },
  once(channel, callback) { if (incoming(channel) && typeof callback === 'function') ipcRenderer.once(channel, (_event, data) => callback(null, data)) },
  invoke(channel, pid) { return channel === 'check-process-exists' ? ipcRenderer.invoke(channel, pid) : Promise.reject(new Error('Unsupported request')) }
})
