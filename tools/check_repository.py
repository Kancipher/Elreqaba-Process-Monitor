"""Check tracked files for credential patterns and accidentally committed local config."""
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parents[1]
paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().split("\0")
patterns = [re.compile(rb"gh[pousr]_" + rb"[A-Za-z0-9]{20,}"),
            re.compile(rb"github_pat_" + rb"[A-Za-z0-9_]{20,}"),
            re.compile(rb"https?://[^\s/@:]+:[^\s/@]+@"),
            re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")]
failures = []
for name in filter(None, paths):
    path = root / name
    if path.name == "secrets.h" or (path.name.startswith(".env") and path.name != ".env.example"):
        failures.append(name + ": local configuration must not be tracked")
    if not path.is_file():
        continue
    data = path.read_bytes()
    if any(pattern.search(data) for pattern in patterns):
        failures.append(name + ": potential credential pattern (value withheld)")
if failures:
    raise SystemExit("\n".join(failures))
print("Tracked-file credential/config checks passed; this is not an exhaustive secrets audit.")
