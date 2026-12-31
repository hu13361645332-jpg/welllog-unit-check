"""Optional smoke tests of lasio 0.34 files, not a reference-parser comparison."""
import argparse
import collections
import hashlib
import json
import pathlib
import subprocess
import tarfile
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=pathlib.Path)
parser.add_argument("--mode", choices=("cli", "replacement"), default="cli",
                    help="actual strict-byte CLI (default), or historical replacement-text audit")
args = parser.parse_args()
root = pathlib.Path(__file__).resolve().parents[1]
expected = "4d746f9683ef8c1eae1844b36f6e28260924071012066a649f4191bd777f0b4f"
if hashlib.sha256(args.archive.read_bytes()).hexdigest() != expected:
    raise SystemExit("Expected the original lasio 0.34 sdist from PyPI")

# Do not extract paths from the archive or execute code from it.
files = []
with tarfile.open(args.archive) as tar:
    for member in tar:
        if member.isfile() and member.name.lower().endswith(".las"):
            files.append((member.name, tar.extractfile(member).read()))

if args.mode == "replacement":
    script = """
const files = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const {audit} = require('./check.js');
console.log(JSON.stringify(files.map(f=>{
  const r=audit([f]);
  return [f.name, r.errors[0]?.error.split(' ')[0] || 'parsed', r.logs[0]?.rows];
})));
"""
    rows = json.loads(subprocess.check_output(
        ["node", "-e", script], cwd=root,
        input=json.dumps([{"name": name, "text": data.decode("utf-8", "replace")}
                          for name, data in files]).encode("utf-8")))
else:
    rows = []
    # Write only one known temporary filename, preserving original bytes.
    with tempfile.TemporaryDirectory() as folder:
        fixture = pathlib.Path(folder) / "fixture.las"
        for name, data in files:
            fixture.write_bytes(data)
            run = subprocess.run(["node", "cli.js", "--strict", str(fixture)],
                                 cwd=root, stdout=subprocess.PIPE, check=False)
            report = json.loads(run.stdout)
            if run.returncode == 2 and len(report["errors"]) == 1 and not report["logs"]:
                status = report["errors"][0]["error"].split()[0]
                rows.append((name, status, None))
            elif run.returncode in (0, 1) and not report["errors"] and len(report["logs"]) == 1:
                status = "accepted_with_findings" if run.returncode == 1 else "accepted_clean"
                rows.append((name, status, report["logs"][0]["rows"]))
            else:
                raise SystemExit("Unexpected CLI result for " + name)

print("mode:", args.mode)
for name, status, count in rows:
    if "/standards/examples/" in name:
        print(name, status, count)
counts = collections.Counter(r[1] for r in rows)
print("examined:", len(rows), "statuses:", dict(sorted(counts.items())))
if args.mode == "cli":
    accepted = counts["accepted_clean"] + counts["accepted_with_findings"]
    invalid = counts["INVALID_UTF8"]
    print("decodable:", len(rows) - invalid, "invalid UTF-8:", invalid,
          "parser rejects after decoding:", len(rows) - invalid - accepted,
          "accepted:", accepted)
