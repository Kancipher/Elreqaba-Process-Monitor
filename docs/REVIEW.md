# Technical and recruiter review

Review of the supplied archive, source, dependencies, report, historical GUI recording, and accessible fork metadata. Assessment date: 2026-10-24. Scores are reviewer judgments, not measured industry ratings. Original source archives are preserved separately; see [provenance](PROVENANCE.md).

## Initial assessment

The original project contains substantive Rust process inspection and a large Electron UI, plus an unused Tauri starter. It has a credible operating-systems contribution, but security and reproducibility defects made it unsuitable for a featured cybersecurity portfolio entry without repair. There were no meaningful automated tests in the archive.

### Confirmed issues, in priority order

1. A GitHub credential was embedded in package metadata. Remove it from the new copy and have the owner revoke it if still active. No revocation is claimed.
2. The Electron renderer had Node integration enabled, context isolation disabled, and remote unpinned JavaScript. Dynamic HTML included process metadata.
3. Main-process IPC values were interpolated into shell commands, with automatic sudo retries. No adequate PID/UID/sender boundary existed.
4. CLI pause/resume accepted PID 0 or wrapped u32 values, risking process-group signaling. Invalid tracking input panicked; EOF could spin forever.
5. RSS memory was inferred incorrectly from a percentage in the GUI; Rust exports/tables used inconsistent units. Process names were not safely escaped for CSV.
6. Process-action result channels did not match the renderer's listeners. Inline group handlers and a nonstandard `:contains` selector caused reliability problems.
7. The CLI build unconditionally pulled in unrelated Tauri desktop requirements. The GUI launcher depended on the working directory and installed dependencies on launch.
8. TUI `/proc` parsing assumed names contained no spaces/parentheses; system-info unit labels and refresh-thread lifecycle had errors.
9. `restart_if_failed` was documented as supervision but performed a one-time check and reconstructed a command string for xterm.
10. Generated process telemetry was present and Cargo.lock was ignored. Dependencies included obsolete Electron 27 and old packaging tools.

## Changes implemented

- `electron-gui/main.js`, `preload.js`: sandboxed/context-isolated window, restricted channels, trusted main-frame checks, navigation/new-window denial, bounded tracking, matching action-result channels and nonoverlapping refreshes.
- `process-service.js`: direct `/proc` sampling in bounded batches, CPU deltas using CLK_TCK, correct RSS bytes, strict numeric validation, same-user controls, read-only default and start-identity checks. No shell or automatic sudo.
- `index.html`, `renderer.js`: extracted scripts, local dependencies and CSP, escaped process labels, DOMPurify, delegated buttons, repaired group untracking and priority modal behavior.
- `src-tauri/src/safety.rs`, `main.rs`, `TUI.rs`: shared guards, PID validation, EOF handling, no invalid-track panic, unit/CSV fixes, safer one-shot restarts, more robust stat parsing and joined updater thread.
- Cargo/package manifests and lockfiles: default Rust build independent of the optional Tauri scaffold; updated Electron/build dependencies and removed unused root Express dependency.
- Tests, CI, launcher, ignore rules, credential/config checks, architecture/security/validation/provenance documentation.
- Original report moved to `docs/original-report.pdf` without editing its bytes. Generated `put.csv` is excluded; the original remains in the supplied archive/inventory.

## Before and after

Scale: 0 absent/unverifiable; 1 seriously weak; 2 incomplete; 3 competent with material limits; 4 strong/reproducible within stated scope; 5 unusually complete and independently validated. Equal-weight mean is only a portfolio comparison aid.

| Dimension | Original /5 | Reviewed /5 | Reason |
| --- | ---: | ---: | --- |
| Technical quality | 3 | 3.5 | Real three-interface project; corrected metrics/control paths, still duplicated implementations |
| Security | 1 | 3.5 | Removed major injection/escalation paths; PID races and untested desktop paths remain |
| Reproducibility | 2 | 4 | Lockfiles, default CLI build, clear Linux target and CI |
| Testing | 0 | 3.5 | Rust/JS/security tests and build checks; full interactive desktop validation remains |
| Documentation | 2 | 4.5 | Accurate architecture, setup, controls, evidence and limits |
| Career relevance | 3 | 4 | Stronger security-engineering narrative grounded in Linux/process boundaries |
| **Mean** | **1.83** | **3.83** | Reviewer judgment; no production-readiness claim |

## Recruiter value

Best fit: security engineering, application security/DevSecOps, Linux infrastructure security. Supporting fit: SOC/IR through process-state reasoning and endpoint visibility. It does not by itself demonstrate threat detection coverage, cloud IAM, network defense, or formal compliance work.

Impressive evidence: low-level process inspection plus a cross-process GUI security boundary, reproducible adversarial tests, and an honest explanation of PID identity races. Weak points: large legacy renderer, no validated detector, duplicated Rust/Node logic and pending desktop validation. Feature this ahead of the baby-monitor project for general entry-level security roles after reviewing the UI and resolving publication rights.

## Future work, not implemented

Atomic pidfd-based process actions; selected-start binding for all priority paths; request IDs for concurrent IPC actions; full Electron desktop lifecycle/accessibility tests; consolidated monitoring/control semantics; optional privacy-aware structured audit events; labelled data and accuracy evaluation for idle warnings; cross-platform implementations only if actually built/tested.

## Resume candidates

Use only statements that match your actual contribution and that you can explain. This was a team project; the current review includes AI-assisted implementation and must not be presented as historical solo work.

- Contributed to a Linux process monitor combining a Rust CLI/TUI with an Electron interface for CPU/RSS analysis, PID relationships, filtering, and process tracking.
- Hardened local process-control paths with PID/UID validation, start-identity checks, read-only defaults, restricted Electron IPC, and shell-free signals/priority operations.
- Added regression coverage for metadata injection, malformed PID/niceness input, CSV formula escaping, and process identity checks, with reproducible Rust/Node build and CI commands.

## Interview explanation

“This was a team Linux process-monitoring project. Rust provides the CLI and terminal UI; Electron independently samples Linux process data for charts and grouping. The most important security boundary is between process metadata, the renderer, and operating-system actions. The review restricts IPC, removes shell/sudo fallbacks, and requires explicit same-user control. I would explain the memory-unit bug, why PID 0 is dangerous, and why checking a start time reduces but does not eliminate PID reuse races. I would distinguish the original parts I personally built from the later review changes, and show the executed tests and remaining desktop-validation limit.”
