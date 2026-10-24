# Security design and limitations

## Assets and trust boundaries

Process names/arguments are untrusted input. Process lists and CSVs can disclose private activity. The Electron renderer must not gain arbitrary Node, shell, filesystem, network, or privilege-escalation access. A user who explicitly enables actions may signal their own processes; the operating system remains the final authorization boundary.

| Threat | Implemented control | Remaining limit |
| --- | --- | --- |
| Process metadata becomes HTML/JavaScript | Escaping at dynamic text boundaries, DOMPurify, no inline event handlers, local-only script CSP | A desktop session and every legacy UI path have not been exercised |
| Renderer invokes arbitrary IPC/OS commands | Allowlisted preload channels, main-frame sender checks, independent PID/action/niceness validation | Same-user renderer compromise remains serious when control is explicitly enabled |
| Shell command injection | Signals use `process.kill`; commands use fixed executables and argument arrays | System executables and the host OS are trusted |
| Accidental process-group/negative PID signaling | PID >1, <= signed i32 max, not self; no string coercion | This protects the signal API, not every OS race |
| Cross-user or root control | Explicit opt-in, root/changed-credential rejection, all UID fields must match | Not designed for multi-user administrative remediation |
| Reused/stale PID | GUI start-tick checks; TUI selected start-time verification for signals | Check-to-use races remain; use pidfds for atomic guarantees. Niceness in the TUI rechecks ownership but lacks selected start-time binding |
| Privilege escalation through retries | Removed automatic `sudo`; failures reported | Lowering niceness can legitimately fail |
| Spreadsheet formula injection | Quoted CSV process-name cells with dangerous prefix neutralization | Other consumers may interpret CSV differently; review exported data before sharing |
| Credential exposure in repository | Removed URL credentials; ignored local/generated files; tracked-file checks | Original archives/upstream history may still contain the exposed token. Owner must revoke it if active |
| Dependency supply-chain issues | Lockfiles, updated Electron, pinned CI action commits, npm audit | Audits cover known advisories, not complete application security |

## Scope of assurance

This is a reviewed educational process utility, not a sandbox, EDR, forensic agent, privilege broker, or tamper-resistant audit service. No security certification, penetration-test coverage claim, or validated idle-detection accuracy is made. Linux is the reviewed target. Run it under your regular account, and test actions with disposable child processes.

No real exposed credential was used or tested. Revocation and checking account history are owner actions; sanitizing this new copy cannot revoke a token or remove it from someone else's history.

## Upstream guidance used

- Electron security: https://www.electronjs.org/docs/latest/tutorial/security
- Electron context isolation: https://www.electronjs.org/docs/latest/tutorial/context-isolation

The restricted bridge follows the principle that isolated renderers should receive narrow operations rather than raw `ipcRenderer` access.
