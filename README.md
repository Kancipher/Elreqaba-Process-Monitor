# Elreqaba — Linux Process Monitor

Inspect Linux processes through Rust terminal interfaces and Electron charts, with explicitly enabled same-user process controls.

[Demo](docs/DEMO.md) · [Quick start](#quick-start) · [Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Tests](docs/TESTING.md)

Elreqaba makes CPU and memory use, process state, and parent–child relationships easier to inspect. A Rust CLI and Cursive terminal UI provide direct inspection; an Electron desktop interface adds charts, grouping, and process tracking. The engineering challenge is to keep process metadata as data while exposing a narrow, validated boundary for operating-system actions.

## Key features

- **Three interfaces:** command-line snapshots and CSV exports, a sortable/filterable terminal table with a process tree, and an Electron dashboard.
- **Linux resource sampling:** per-process CPU deltas, resident memory, state, niceness, and PID/PPID relationships.
- **Guarded process actions:** opt-in termination, pause/resume, and priority changes restricted to the current user; root control is rejected.
- **Restricted desktop boundary:** sandboxed, context-isolated renderer, allowlisted preload IPC, sender checks, local scripts, and escaped/sanitized metadata.
- **Regression coverage:** malformed PID/niceness input, process identity changes, metadata injection, CSV escaping, and CPU/RSS calculations.

## Demonstration

A fresh read-only run of the existing Node process service produced:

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

Captured **30 October 2026**; the count is specific to that run. [Reproduce this demo](docs/DEMO.md) or view the original [team GUI recording](electron-gui/assets/output.gif). The recording is historical; an interactive Electron session of the revised build has not been verified here.

## Tech stack

| Technology | Role |
| --- | --- |
| Rust, `sysinfo`, Cursive | CLI/TUI, process inspection, filtering, and shared action guards |
| Node.js, Electron | Independent `/proc` sampler, desktop lifecycle, and privileged IPC handlers |
| Chart.js, DOMPurify | Local charts and sanitization of renderer markup |
| Node test runner, JSDOM, Cargo tests | Service, renderer, parser, and safety regression tests |
| GitHub Actions | Linux dependency checks, tests, syntax checks, and Rust builds |

## Architecture

```mermaid
flowchart TD
    R["Rust CLI and Cursive TUI"] --> L["Linux process data and signals"]
    E["Electron renderer"] --> P["Restricted preload bridge"]
    P --> M["Electron main and process service"]
    M --> L
    M -->|"Snapshot events"| E
```

Rust and Electron inspect processes independently. The CLI's `gui` command launches Electron; it does not stream Rust telemetry to it. [Component map and sampling decisions](docs/ARCHITECTURE.md).

## Quick start

Use **Linux**, a stable Rust toolchain, and a regular user account. From the repository root:

```bash
cargo run --locked --manifest-path src-tauri/Cargo.toml
```

At the prompt, try `get_os`, `ptable`, then `exit`. For the desktop interface, use Node.js **22.12+** and a graphical Linux session:

```bash
cd electron-gui
npm ci
npm start
```

Process control is disabled by default. [Setup and explicit action opt-in](docs/SETUP.md) · [CLI commands and TUI keys](docs/USAGE.md).

## Security and limitations

The OS remains the final authorization boundary. Actions validate PID/ownership and never retry with `sudo`. GUI start identities and TUI signal snapshots reduce stale-PID mistakes, but check-to-use races remain; CLI actions do not bind to a displayed start identity. This is not an atomic `pidfd` design.

Idle warnings are CPU heuristics, not validated failure or malware detection. The project does not provide EDR, endpoint isolation, durable incident telemetry, or production remediation. Linux is the reviewed target; packaged installers and Windows/macOS behavior remain unverified. [Threat model](docs/SECURITY.md).

## Testing and documentation

On **30 October 2026**, the existing JavaScript suite passed **9 tests**, with **1 real-signal integration test skipped** under root. Syntax checks passed and npm audit returned zero known findings for the unchanged lockfile. These are bounded checks, not proof of security. Rust was not rerun locally in this presentation pass; [earlier validation](docs/VALIDATION.md) records its executed results.

| Guide | Contents |
| --- | --- |
| [Setup](docs/SETUP.md) | Requirements, interface launch paths, and control opt-in |
| [Usage](docs/USAGE.md) | Commands, keys, CSV units, and restart semantics |
| [Architecture](docs/ARCHITECTURE.md) | Components, sampling, trust boundaries, and tradeoffs |
| [Demo](docs/DEMO.md) | Reproducible live service output and historical assets |
| [Testing](docs/TESTING.md) | Test commands, dated results, CI, and coverage limits |
| [Technical review](docs/REVIEW.md) | Original defects, prior engineering changes, and future work |

## Team and provenance

The original report credits **Aly Elaswad, Ismail Sabry, and Omar Ganna**. This standalone review copy preserves the [original report](docs/original-report.pdf) and attribution to [Kancipher/Elreqaba-LPM](https://github.com/Kancipher/Elreqaba-LPM) and upstream [alyelaswad/Elreqaba-LPM](https://github.com/alyelaswad/Elreqaba-LPM). [Source provenance and licensing](docs/PROVENANCE.md) explain the archive origin and why no new license is assigned.

Develop on branches and submit pull requests. Keep private process tables and command lines out of commits; exercise actions only against disposable owned children.
