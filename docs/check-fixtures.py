"""Optional local smoke test. Reads the official lasio 0.34 source archive without extracting it."""
import collections
import hashlib
import json
import pathlib
import subprocess
import sys
import tarfile

archive = pathlib.Path(sys.argv[1])
expected = "4d746f9683ef8c1eae1844b36f6e28260924071012066a649f4191bd777f0b4f"
if hashlib.sha256(archive.read_bytes()).hexdigest() != expected:
    raise SystemExit("Expected the original lasio 0.34 sdist from PyPI")
files = []
with tarfile.open(archive) as tar:
    for member in tar:
        if member.isfile() and member.name.lower().endswith(".las"):
            data = tar.extractfile(member).read().decode("utf-8", "replace")
            files.append({"name": member.name, "text": data})
script = """
const files = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const {audit} = require('./check.js');
console.log(JSON.stringify(files.map(f=>{
  const r=audit([f]);
  return [f.name, r.errors[0]?.error.split(' ')[0] || 'parsed', r.logs[0]?.rows];
})));
"""
rows = json.loads(subprocess.check_output(
    ["node", "-e", script], cwd=pathlib.Path(__file__).resolve().parents[1],
    input=json.dumps(files).encode("utf-8")))
for name, status, count in rows:
    if "/standards/examples/" in name:
        print(name, status, count)
print(len(rows), dict(collections.Counter(r[1] for r in rows)))
