# Architecture and design decisions

[README](../README.md) · [Threat model](SECURITY.md) · [Tests](TESTING.md)

## Components

| Source | Responsibility |
| --- | --- |
| [`main.rs`](../src-tauri/src/main.rs) | Interactive CLI, snapshots/CSV, tracking, one-shot restart, and interface launch |
| [`TUI.rs`](../src-tauri/src/TUI.rs) | Cursive table, process tree, filters, selected actions, and refresh lifecycle |
| [`safety.rs`](../src-tauri/src/safety.rs) | Shared Rust PID/UID guards, CSV cells, and proc-stat niceness parsing |
| [`main.js`](../electron-gui/main.js) | Electron window lifecycle, sender validation, IPC handlers, and periodic updates |
| [`preload.js`](../electron-gui/preload.js) | Narrow allowlist between isolated renderer and main process |
| [`process-service.js`](../electron-gui/process-service.js) | `/proc` snapshots, CPU/RSS calculations, identity/ownership checks, and OS actions |
| [`renderer.js`](../electron-gui/renderer.js), [`index.html`](../electron-gui/index.html) | Charts, grouped/tracked views, delegated controls, and sanitized metadata rendering |

The CLI and Electron are independent samplers. The CLI's `gui` command launches an installed application through a path-aware shell script; it is not a Rust-to-JavaScript telemetry API. The retained root `src/`, Tauri config/icons, and optional `desktop-template` feature document the original scaffold and are outside the supported launch paths.

## Electron trust boundary

```mermaid
flowchart TD
    R["Renderer: untrusted process labels"] -->|"Allowlisted requests"| P["Preload bridge"]
    P --> V["Main-frame and parameter checks"]
    V --> S["Process service: opt-in, UID, identity"]
    S --> O["Linux kernel and procfs"]
    O -->|"Snapshot data"| S
    S -->|"Process update events"| R
```

The window disables Node integration and enables context isolation, sandboxing, and web security. Navigation/new windows and permission requests are denied. The page loads local Chart.js/DOMPurify, uses a restrictive CSP, and escapes/sanitizes dynamic labels. These controls address metadata becoming executable markup; they do not certify every legacy UI path.

The preload exposes selected sends, subscriptions, and one invocation rather than raw `ipcRenderer`. The main process checks the originating web contents, main frame, and local page URL. It validates parameters independently before passing actions to the service. Signal operations use `process.kill`; priority changes call a fixed `renice` executable with an argument array. There is no shell interpolation or automatic privilege escalation.

## Sampling and units

- Electron enumerates `/proc` in batches of 32. Races with exits/protected entries are skipped rather than failing an entire snapshot.
- `/proc/<pid>/stat` is split after its last closing parenthesis to accommodate spaces and parentheses in process names. Start ticks identify a PID incarnation.
- Per-process CPU uses user+system tick deltas divided by elapsed milliseconds and the host's `getconf CLK_TCK`. New identities start at zero; multi-core use can exceed 100%.
- `VmRSS` from `/proc/<pid>/status` is converted from KiB to bytes. System-level CPU/memory metrics come from Node's OS API.
- GUI `command` contains only the process name, not full argv. That reduces accidental exposure; names and resource patterns can still be private.
- Rust samples through `sysinfo`. CLI process-table CSV uses MiB, while tracking CSV uses bytes. The TUI formats resident-memory values for display.

Main-process refreshes run every two seconds with an in-flight guard. Tracking is capped at 256; refresh removes entries whose PID/start identity no longer matches. Renderer charts keep a bounded display history. Sampling is live observation, not durable incident telemetry or an atomic system snapshot.

## Control boundary and tradeoffs

Control is disabled unless `ELREQABA_ALLOW_CONTROL=1`. Guards reject root/changed-credential sessions, protected/out-of-range PIDs, and cross-user ownership. The OS still decides permissions. GUI actions compare start ticks; TUI signals use a selected start-time snapshot. CLI actions and TUI niceness lack the same displayed-identity binding. None of these checks atomically pins a task to an OS handle.

The three interfaces preserve the original project, at the cost of duplicated Rust/Node semantics. The renderer remains large, and complete desktop lifecycle/interaction coverage is pending. A snapshot failure currently leaves the last GUI sample visible; it does not provide a durable audit trail or a demonstrated stale-data warning.

Future work includes pidfd-based actions, consistent start binding, IPC request IDs, desktop lifecycle tests, privacy-aware opt-in audit events, and measured evaluation of idle heuristics. These are recommendations, not implemented capabilities. [Original review and changes](REVIEW.md) · [Security limits](SECURITY.md).
