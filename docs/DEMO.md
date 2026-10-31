# Demonstration and evidence

[README](../README.md) · [Setup](SETUP.md) · [Test results](TESTING.md)

## Live process-service demo

This executes the existing Electron process service directly under Node on Linux. It needs no Electron window or npm dependencies. From the repository root, with `ELREQABA_ALLOW_CONTROL` unset:

```bash
node <<'NODE'
const { createService } = require('./electron-gui/process-service')
;(async () => {
  const service = createService()
  const sample = await service.snapshot()
  console.log('Live Linux snapshot: ' + (Array.isArray(sample.processes) ? 'OK' : 'FAILED'))
  console.log('Process records: ' + sample.processes.length)
  console.log('RSS values are non-negative bytes: ' + sample.processes.every(p => Number.isFinite(p.memory) && p.memory >= 0))
  console.log('Start identities are decimal ticks: ' + sample.processes.every(p => /^\d+$/.test(p.start)))
  console.log('Telemetry contains only process names, not argv: ' + sample.processes.every(p => p.command === p.name))
  console.log('First-sample process CPU is zero: ' + sample.processes.every(p => p.cpu === 0))
  try { await service.action('pause', 2) } catch (e) { console.log('Default action guard: ' + e.message) }
  console.log('No process signal was sent.')
})().catch(e => { console.error(e.message); process.exitCode = 1 })
NODE
```

The pause request demonstrates the default guard, which rejects it before any signal is sent. No process names, command arguments, or PID list are printed. This is a smoke demonstration, not a complete measurement or control test.

### Captured output — 30 October 2026

```text
Live Linux snapshot: OK
Process records: 18
RSS values are non-negative bytes: true
Start identities are decimal ticks: true
Telemetry contains only process names, not argv: true
First-sample process CPU is zero: true
Default action guard: Read-only mode: explicitly enable ELREQABA_ALLOW_CONTROL=1
No process signal was sent.
```

[Plain transcript](evidence/presentation-demo.txt). Executed under Node 24.22.1 on Linux as UID 0, exit status 0. The count is one observed sample, not a benchmark or expected fixed value. Inspecting `/proc` does not validate the graphical shell, charts, or every action path.

## Rust and desktop walkthrough

Follow [setup](SETUP.md), then enter `get_os`, `ptable`, and `exit` in the Rust CLI. The current presentation pass did not rerun Rust; [the earlier validation record](VALIDATION.md) records its actual tests and malformed-input/EOF checks.

In a regular graphical Linux session, start Electron and inspect the process table, charts, grouping, and tracking. Use read-only mode first. Test actions only against a child created for the demonstration. A future revised-build recording should show the launch command, environment, and current commit, with private process names/arguments removed before publication.

## Historical team assets

- [Original GUI recording](../electron-gui/assets/output.gif): retained team demonstration of the original interface.
- [Original project report](original-report.pdf): preserved team design/report material.
- [Provenance and licensing](PROVENANCE.md): original authors, archive inventory, and publication conditions.

These assets are historical. They are not proof that the revised Electron build or a packaged installer was exercised. No generated UI screenshot or simulated telemetry is presented as a live desktop run.
