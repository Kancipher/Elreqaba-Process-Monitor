'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { JSDOM } = require('jsdom')
const createPurify = require('dompurify')
function fixture(t) {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8')
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'file:///test/index.html' })
  t.after(() => dom.window.close())
  const messages = []
  dom.window.processMonitor = { on() {}, once() {}, send: (...args) => messages.push(args), invoke: async () => true }
  dom.window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  dom.window.DOMPurify = createPurify(dom.window)
  dom.window.eval(fs.readFileSync(path.join(__dirname, '../renderer.js'), 'utf8'))
  return { window: dom.window, document: dom.window.document, messages }
}
const processData = { pid: 450, ppid: 20, name: '<img src=x onerror=alert(1)>', state: 'S', cpu: 1, memory: 2048, niceness: 0 }
test('malicious process names render as text without executable markup', t => {
  const { window, document } = fixture(t)
  const row = window.createProcessRow(processData)
  document.body.append(row)
  assert.equal(row.children[1].textContent, processData.name)
  assert.equal(row.querySelector('img'), null)
  assert.equal(document.querySelector('[onclick]'), null)
  row.querySelector('[data-command]').click()
  assert.ok(document.querySelector('.dropdown-menu'))
})
test('tracking and grouped rows preserve safe delegated controls', t => {
  const { window, document, messages } = fixture(t)
  window.updateTrackedProcesses([processData])
  const card = document.querySelector('.process-card')
  assert.equal(card.querySelector('img'), null)
  card.querySelector('button').click()
  assert.deepEqual(messages.at(-1), ['untrack-process', 450])
  window.renderGroupedProcesses([{ name: processData.name, processes: [processData], totalCpu: 1, totalMemory: 2048, icon: null }])
  assert.equal(document.querySelector('.group-title').textContent, processData.name)
  document.querySelector('[data-command="group-actions"]').click()
  assert.equal(document.querySelectorAll('.group-dropdown button').length, 4)
})
test('priority modal validates whole integer input and supports a group', t => {
  const { window, document, messages } = fixture(t)
  window.showNicenessPrompt([450, 451])
  document.getElementById('nicenessInput').value = '1.5'
  document.getElementById('nicenessOk').click()
  assert.equal(messages.length, 0)
  document.getElementById('nicenessInput').value = '7'
  document.getElementById('nicenessOk').click()
  assert.equal(messages.length, 2)
  assert.equal(messages[0][1].niceness, 7)
})
