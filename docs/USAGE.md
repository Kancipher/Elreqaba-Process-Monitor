# Command and interface reference

[README](../README.md) · [Setup](SETUP.md) · [Security](SECURITY.md)

## Rust CLI

Commands are entered at the program's prompt, not as shell subcommands. Parsing splits on whitespace, so avoid spaces in output paths.

| Command | Behavior |
| --- | --- |
| `get_os` | Print the host OS |
| `ptable` | Print a CPU-sorted process snapshot |
| `ptable <path.csv>` | Export a snapshot, including RSS in MiB |
| `track_process <pid> <path.csv> <seconds>` | Sample a PID for a requested positive duration; memory is in bytes |
| `log <pid>` | Wait for the first observed state change or disappearance, then return |
| `get_process_command <pid>` | Display a process command line locally using `ps` |
| `kill <pid>` | Request SIGTERM when control is enabled |
| `pause <pid>`, `resume <pid>` | Request SIGSTOP/SIGCONT when control is enabled |
| `change_nice <pid> <-20..19>` | Request a niceness change, subject to kernel permissions |
| `restart_if_failed <pid>` | One manual restart check against a same-user startup snapshot |
| `tui`, `gui`, `exit` | Enter the terminal UI, launch installed Electron, or exit |

Start with read-only commands:

```text
get_os
ptable
exit
```

For CSV tracking, substitute the PID of a disposable owned process in `track_process <pid> sample.csv 10`. Output files are created/truncated, so choose a new scratch filename. CSV process-name cells are quoted and formula prefixes are neutralized, but exported process data can still be private. Do not commit it. GUI telemetry omits full argv; `get_process_command` explicitly displays arguments and can reveal credentials.

### Signal, priority, and restart semantics

Controls require [explicit opt-in](SETUP.md#explicit-process-control-opt-in). SIGTERM is a request; a program may handle or ignore it. A successful signal call does not establish that the process exited. Lower numeric niceness means higher priority; reducing a process's existing nice value normally requires privileges and can fail even within the accepted -20..19 range.

The GUI compares displayed `/proc` start ticks before acting. TUI signals check the selected process start time. CLI signal/priority actions and TUI priority changes recheck ownership but do not bind to a displayed start snapshot. All check-to-use races remain; no atomic pidfd guarantee is provided.

`restart_if_failed` is not a background supervisor. When control is enabled at CLI startup, it records same-user executable/argv/working-directory information. A later manual check may spawn a missing process once. It preserves argument boundaries and the captured directory, but cannot reconstruct the original environment, privileges, descriptors, terminal, or service configuration. Use a service manager for real supervision.

`log` is not a durable audit stream: it stops after one observed transition/disappearance. The initial “created” message records observation time, not proof of the process's actual creation time.

## Cursive terminal UI

| Key | Action |
| --- | --- |
| `q` | Leave TUI |
| `u` | Pause/resume display updates, without pausing processes |
| `s` | Show system information |
| `t` | Toggle process-tree view |
| `f` | Choose a filter or clear the active filter |
| `k`, `p`, `r` | Terminate, pause, or resume selected process, subject to guards |
| `n` | Open niceness dialog |
| `h` | Show help |

Select a row to view process details; column headers support sorting. The actual action callbacks use lowercase keys, even where retained help text shows uppercase letters. The updater refreshes in the background and is joined when the interface exits.

## Electron desktop

The desktop interface provides resource charts, process search/grouping, tracked-process charts, and guarded individual/group actions. Main-process snapshots are refreshed every two seconds without overlapping refreshes; manual refresh also uses that guard. Tracking is capped at 256 entries.

CPU values are sample deltas: the first per-process sample is zero, and multi-core processes can exceed 100%. RSS is sampled in bytes and formatted for display. Idle/starter warnings use heuristics; low CPU use is not evidence of malware, failure, or a safe termination decision.

The original [GUI recording](../electron-gui/assets/output.gif) illustrates historical team functionality. The revised interactive desktop and all retained UI paths have not been validated in this environment.
