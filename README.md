# Elreqaba — Linux Process Monitor

A team-developed process monitor with a Rust command-line interface, a Cursive terminal interface, and an Electron desktop interface. It makes process relationships and CPU/memory use visible, and supports explicitly enabled same-user process actions.

The security review strengthens the boundary between untrusted process metadata, the graphical renderer, and operating-system actions. It also fixes incorrect memory units, unsafe PID handling, and several reproducibility problems. [Review findings](docs/REVIEW.md) distinguish original behavior from the changes in this copy.

## What it demonstrates

- Linux process inspection: PID/PPID relationships, process state, RSS memory, CPU samples, niceness, filtering and process trees.
- Rust CLI/TUI with `sysinfo`, Cursive, and explicit signal handling.
- Electron charts, process grouping, tracking, and heuristic idle warnings.
- Local security engineering: isolated renderer, restricted IPC, validated PID/UID checks, no shell interpolation, and no automatic privilege escalation.
- Regression tests and CI for the code paths that can be exercised without a desktop session.

This is a local monitoring utility. It does not implement malware detection, endpoint isolation, durable incident telemetry, or a validated threat-hunting engine. Idle warnings are advisory CPU heuristics; low CPU use does not establish that a process has failed.

## Architecture

```mermaid
flowchart TD
    U["User"] --> R["Rust CLI and Cursive TUI"]
    U --> E["Electron renderer: charts and controls"]
    E --> P["Restricted preload bridge"]
    P --> M["Electron main and process service"]
    R --> L["Linux process data and signals"]
    M --> L
```

The Rust program and Electron application independently inspect Linux processes. The CLI's `gui` command starts Electron; there is no Rust-to-Electron telemetry API. The retained Tauri starter files are a historical scaffold and are not required for the reviewed CLI/TUI or Electron GUI.

The Electron service reads `/proc` in bounded batches. CPU percentages use deltas between samples and the system's `CLK_TCK`; a first sample is zero. A process can exceed 100% when it uses multiple cores. Memory is RSS in bytes, formatted by the UI. Full command-line arguments are deliberately omitted from GUI telemetry because they can contain credentials. The CLI's explicit `get_process_command` command can still display arguments locally.

## Requirements and setup

The reviewed target is **Linux**, with `/proc`, `getconf`, `renice`, a current stable Rust toolchain, and Node.js **22.12 or newer** (CI uses Node 24). A normal graphical Linux session is required for Electron. Windows/macOS packaging fields remain from the original project; those targets have not been validated.

```bash
# Rust CLI/TUI; does not require GTK or WebKit for the default build
cd src-tauri
cargo build --locked
cargo run --locked
```

Inside the interactive CLI:

```text
ptable
ptable sample.csv
track_process 12345 sample.csv 10
tui
gui
exit
```

Replace `12345` with a disposable process that you own. CSV process names are quoted and spreadsheet-formula prefixes are neutralized. `ptable` exports memory in MiB; tracking logs memory in bytes. Files can contain private process names; keep them out of public commits.

Install the GUI separately, from the repository root, before using `gui`:

```bash
cd electron-gui
npm ci
npm start
```

`npm ci` downloads Electron's official runtime. The repository no longer points at a third-party Electron mirror. `src-tauri/launch-gui.sh` launches the existing installation from a path independent of your current working directory; it does not install packages automatically.

## Process actions and security boundary

Actions are **read-only by default**. To enable actions, launch the desired interface explicitly from a regular Linux account:

```bash
ELREQABA_ALLOW_CONTROL=1 cargo run --locked --manifest-path src-tauri/Cargo.toml
# Or, from electron-gui:
ELREQABA_ALLOW_CONTROL=1 npm start
```

Root and changed-credential sessions cannot control processes. Actions reject PID 0, PID 1, self, out-of-range values, and processes whose real/effective/saved/filesystem UIDs differ from the current user. Permission failures remain failures; the program does not retry with `sudo`.

Termination sends **SIGTERM**. Pause/resume use SIGSTOP/SIGCONT; niceness accepts integers from -20 to 19, subject to the kernel's permissions. Reducing an existing nice value normally requires privileges and can fail. Termination is not proof that a process has exited; some programs handle or ignore SIGTERM.

The GUI compares the displayed process start identity before acting. The TUI checks its selected start-time snapshot for signals. These checks reduce stale-PID errors but are not an atomic `pidfd` guarantee. Do not use this utility to automate production remediation.

The Electron renderer has Node integration disabled, context isolation and sandboxing enabled, a local-only content security policy, local Chart.js/DOMPurify dependencies, escaped metadata, and delegated event listeners. The main process validates IPC senders and independently validates action parameters. [Threat model and remaining risks](docs/SECURITY.md).

## CLI commands

| Command | Behavior |
| --- | --- |
| `get_os` | Print the host OS |
| `ptable [path.csv]` | Show a snapshot or export it |
| `log <pid>` | Wait for the first observed state change or disappearance; not a continuous audit log |
| `track_process <pid> <path.csv> <seconds>` | Sample CPU and memory for a bounded requested duration |
| `get_process_command <pid>` | Explicit local command-line inspection |
| `kill <pid>`, `pause <pid>`, `resume <pid>` | Guarded signals when control is enabled |
| `change_nice <pid> <-20..19>` | Guarded priority change |
| `restart_if_failed <pid>` | **One-time manual check**, using a same-user startup snapshot; not a background supervisor |
| `tui`, `gui`, `exit` | Launch an interface or exit |

Restart preserves executable/argument boundaries and the captured working directory, but does not reconstruct the original environment, privileges, open descriptors, terminal, or service configuration. Use a real service manager for supervision.

TUI controls: `q` quit, `u` pause display updates, `s` system information, `t` tree, `f` filter/clear, `k` terminate, `p` pause, `r` resume, `n` niceness, `h` help.

## Tests and evidence

```bash
npm ci --ignore-scripts --prefix electron-gui
npm test --prefix electron-gui
npm audit --prefix electron-gui --audit-level=high
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo build --locked --manifest-path src-tauri/Cargo.toml
```

Locally executed: **9 JavaScript tests passed**, one real-signal integration test was skipped because this environment runs as root, and **3 Rust tests passed**. Rust builds, malformed-input/EOF CLI checks, and a live read-only `/proc` sample also passed. The integration test only controls a child it creates and runs under a regular Linux user in CI. Updated Electron dependencies reported **zero npm audit findings** at review time. An audit is not a proof of security. [Full validation record](docs/VALIDATION.md).

The original [GUI recording](electron-gui/assets/output.gif) and [project report](docs/original-report.pdf) show historical team work. They are not screenshots or validation of this revised build. An interactive Electron desktop session has not been verified in this environment.

## Layout and design tradeoffs

- `src-tauri/src/main.rs`, `TUI.rs`, `safety.rs`: CLI, TUI, and shared guards/CSV handling.
- `electron-gui/`: privileged main process, preload boundary, process service, renderer, and tests.
- `src/`, Tauri config/icons: retained starter scaffold; optional `desktop-template` feature is not a supported launch path.
- `docs/`: findings, validation, threat model, source inventory, and attribution.

The review keeps the three original interfaces rather than replacing the project with a new application. The CLI and Electron remain separate implementations, so semantic drift is a remaining maintenance cost. Further priorities are atomic Linux process handles, stronger GUI lifecycle tests, persistent opt-in audit events, and measured detector evaluation rather than adding unverified security features.

## Attribution and development

Original report: **Aly Elaswad, Ismail Sabry, and Omar Ganna**. Source fork: [Kancipher/Elreqaba-LPM](https://github.com/Kancipher/Elreqaba-LPM), upstream [alyelaswad/Elreqaba-LPM](https://github.com/alyelaswad/Elreqaba-LPM). [Provenance and licensing](docs/PROVENANCE.md) explain this standalone copy and why no new license was assigned.

Use an improvement branch and a pull request. Test controls only against disposable owned child processes, avoid exporting real command lines, and update the validation record when behavior changes. Security reports should describe the affected path and a synthetic reproduction without including credentials.
