# Testing and validation

[README](../README.md) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md)

## Reproduce the checks

From the repository root:

```bash
npm ci --ignore-scripts --no-fund --no-audit --prefix electron-gui
npm test --prefix electron-gui
npm audit --prefix electron-gui --audit-level=high
node --check electron-gui/main.js
node --check electron-gui/preload.js
node --check electron-gui/renderer.js
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo build --locked --manifest-path src-tauri/Cargo.toml
python3 tools/check_repository.py
```

The last check uses `git ls-files`: run it in an actual checkout. Its narrow credential/config patterns are not an exhaustive secrets audit. Dependency audits describe known advisories at execution time, not complete application security.

## Presentation pass — 30 October 2026

Executed against the unchanged main-branch implementation at `4eac4083dce5e76ec177014f1cb1f44e5df2e209`, recovered from GitHub file views into a local source snapshot. Environment: Linux, UID 0, Node 24.22.1, npm 11.9.0.

| Executed check | Result | Scope |
| --- | --- | --- |
| Locked npm install with scripts disabled | Passed | 325 packages installed; no Electron runtime/desktop launch implied |
| Existing Node test suite | 9 passed, 1 skipped, 0 failed | Real-signal child integration intentionally skips root |
| Main/preload/renderer syntax checks | All passed | Parser validation only |
| `npm audit --audit-level=high` | Exit 0; zero findings at all severities | Unchanged Electron lockfile, including development dependencies |
| [Read-only live service demo](DEMO.md) | Exit 0; valid snapshot and default control rejection | Private names/argv omitted; no signal sent |

The JavaScript suite covers strict PID/action/niceness validation, read-only/root/credential/UID guards, PID identity changes, shell-free operations, RSS conversion, CPU deltas, HTML-injection handling, delegated grouped controls, and priority modal validation. Service unit tests inject synthetic readers/signals/commands. JSDOM tests exercise selected renderer paths; they do not run the Electron sandbox.

The regular-user integration test creates one disposable child and enumerates, pauses, resumes, renices, and terminates it. Its local skip is not a passing signal test. The existing Linux CI includes that test under the hosted runner's regular account.

## Earlier review and CI

[VALIDATION.md](VALIDATION.md) remains the historical 23–24 October record: 3 Rust tests, Rust build, CLI EOF/malformed-input checks, JavaScript results, and dependency evidence. Rust was **not rerun locally** in this presentation pass because Cargo was unavailable. No fresh local Rust result is claimed.

The existing [workflow](../.github/workflows/verify.yml) runs on pushes, pull requests, and manual dispatch with read-only repository permissions and pinned action revisions. It installs Node 24, runs tests/audit/syntax and repository checks, installs stable Rust, tests/builds Rust, and exercises malformed CLI input. Check the current PR's results separately; a workflow file alone is not a passing run.

## Remaining validation limits

An interactive revised Electron desktop, all GUI lifecycle paths, packaged installers, Windows/macOS, Rust advisory auditing, and detector accuracy/performance are not verified here. Start-time checks do not eliminate PID check-to-use races. The project is a local monitoring utility, not a validated detection/remediation platform.

For future changes, use a branch/PR, test actions only on disposable owned children, and record environment, date, exact commit, commands, failures, and skips. Keep private telemetry and full command lines out of evidence. Security reports should use synthetic reproductions without credentials.
