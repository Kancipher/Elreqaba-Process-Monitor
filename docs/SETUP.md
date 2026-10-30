# Setup

[README](../README.md) · [Usage](USAGE.md) · [Tests](TESTING.md)

## Requirements

| Interface | Requirements |
| --- | --- |
| All reviewed interfaces | Linux with mounted `/proc`; use a regular account |
| Rust CLI/TUI | Current stable Rust/Cargo; `ps`, `renice`, and `whoami` for relevant commands; a terminal for Cursive |
| Electron | Node.js 22.12+ (CI uses 24), npm, `/usr/bin/getconf`, `/usr/bin/renice`, and a normal graphical Linux session |
| JavaScript tests without desktop | Node.js 22.12+; install with `--ignore-scripts` as below |

Obtain a checkout with access to this repository. Commands below start from its root. It is currently private; a link alone does not grant access. Windows/macOS packaging fields and the optional Tauri template are retained historical material, not validated targets.

## Rust CLI and terminal UI

```bash
cargo build --locked --manifest-path src-tauri/Cargo.toml
cargo run --locked --manifest-path src-tauri/Cargo.toml
```

Enter `get_os`, `ptable`, or `tui` at the interactive prompt. `q` leaves the TUI; `exit` leaves the CLI. See [command reference](USAGE.md).

The default build does not require GTK/WebKit. `src-tauri` is the historical directory name; do not use the optional `desktop-template` feature as the supported desktop launch path.

## Electron desktop

```bash
cd electron-gui
npm ci
npm start
```

`npm ci` downloads Electron's official runtime and honors the lockfile. This is a separate installation from the retained root frontend scaffold. Running npm commands only at the root does not install the Electron application.

After installation, the Rust CLI's `gui` command can launch the GUI through `src-tauri/launch-gui.sh`. The launcher resolves its own directory and does not install dependencies on launch. A terminal-only environment can run tests and the [service demo](DEMO.md), but that is not an interactive Electron test. Do not disable Electron's sandbox to work around running as root.

## Explicit process-control opt-in

Monitoring starts with controls disabled. Launch the chosen interface from a regular account with an explicit environment variable:

```bash
# From the repository root
ELREQABA_ALLOW_CONTROL=1 cargo run --locked --manifest-path src-tauri/Cargo.toml
```

Or, from `electron-gui`:

```bash
ELREQABA_ALLOW_CONTROL=1 npm start
```

Root and changed-credential sessions remain prohibited. Test only a disposable process you own. PID 0, PID 1, self, out-of-range PIDs, and cross-user processes are rejected by the control guards. Kernel permission errors remain errors; there is no automatic `sudo` fallback. [Security design and residual risks](SECURITY.md).

## Desktop-free JavaScript validation

From the repository root:

```bash
npm ci --ignore-scripts --no-fund --no-audit --prefix electron-gui
npm test --prefix electron-gui
```

This installs test dependencies without downloading the Electron runtime through its install script. Use the normal desktop installation above before `npm start`.
