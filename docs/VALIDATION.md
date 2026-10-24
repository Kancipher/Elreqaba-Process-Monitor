# Validation record

Executed locally on 2026-10-23/24 using Node 24.19.0, npm 11.9.0, Rust 1.99.1 and a Linux environment running as UID 0. Evidence files contain synthetic checks and build/audit output, not user process tables or credentials.

| Check actually executed | Result | Evidence/limit |
| --- | --- | --- |
| `npm test` in electron-gui | 9 passed, 1 skipped | `evidence/javascript-tests.log`; root is intentionally prohibited from real control |
| `cargo test --locked` | 3 passed | `evidence/rust-tests.log` |
| `cargo build --locked` | Passed | `evidence/rust-build.log` |
| CLI malformed PID/niceness and tracking input | Clean exit; errors reported | `evidence/cli-input-check.log`; no real process signalled |
| CLI EOF with 3-second timeout | Exit 0, no busy loop | `evidence/cli-eof-check.log` |
| Live read-only `/proc` snapshot | Returned 16 processes with positive RSS values in the observed sample | Count is a single environment sample, not a benchmark; private names were not retained |
| Node syntax checks: main, preload, renderer | Passed | Parser validation only |
| `npm audit` for updated electron-gui lock | Zero findings | `evidence/dependency-audit.json`; includes development dependencies |
| Tracked-file credential/config scan | Executed before commit | Narrow pattern check, not proof of no secrets |

Tests include malicious HTML process names, retained delegated/group controls, integer priority validation, same-user/root/read-only guards, PID reuse rejection, shell-free argument handling, RSS conversion, CPU sample deltas, CSV escaping/formula neutralization and proc names containing spaces/parentheses.

The integration test creates one disposable child, enumerates it, pauses/resumes it, changes its nice value and terminates it. It skips when run as root. Dropping UID inside this environment was unavailable (`setresuid` failed), so no local real-signal pass is claimed. It is included for a regular-user Linux CI runner.

An interactive Electron session, packaged installer, Windows/macOS build, complete UI coverage, Rust advisory audit and detector accuracy/benchmark were **not** verified. Downloading the Electron runtime or passing unit tests is not an interactive desktop test. Historical recording/report evidence remains historical.

CI is defined in `.github/workflows/verify.yml` with read-only repository permissions and pinned action revisions. Hosted results must be checked separately on the pull request; the existence of a workflow is not a passing run.
