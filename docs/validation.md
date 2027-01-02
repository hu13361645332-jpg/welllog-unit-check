# Validation and limits

## Reproduce the checks

Run `node --test` from the project root. Tests cover numeric input, missing values, units, wrapped records, split manifests, CLI exit codes and offline HTML behavior with a simulated DOM. Browser rendering and print dialogs need separate manual testing.

For an independent parser smoke test, download the **lasio 0.34 source distribution** from [PyPI](https://pypi.org/project/lasio/0.34/#files) outside the project. With Python 3.7+ and Node 22+ installed, run the following.

```sh
python docs/check-fixtures.py /path/to/lasio-0.34.tar.gz --mode cli
python docs/check-fixtures.py /path/to/lasio-0.34.tar.gz --mode replacement
```

The script verifies the archive digest, reads regular files ending in .las and processes each separately. The default CLI mode writes original bytes to a single fixed temporary filename and invokes the actual CLI with `--strict`; exit 0 is accepted without findings, exit 1 is accepted with findings, and exit 2 is rejected. The legacy replacement mode decodes with UTF-8 replacement and calls the text parser directly; it is not an encoding acceptance test. Neither mode extracts archive paths or runs code from the archive. Third-party fixtures are excluded from this repository.

Historical fixture run from v0.1.0 (not a compatibility claim for later releases):

| Original archive subset | Parsed | Examined |
|---|---:|---:|
| LAS 1.2 standard examples | 5 | 5 |
| LAS 2.0 standard examples indexed by depth | 3 | 3 |
| LAS 2.0 standard example indexed by time | 0 | 1 |
| LAS 3.0 standard examples | 0 | 2 |
| All .las files including the rows above and test fixtures | 80 | 144 |

The full run returned 30 NO_DATA, 10 LAS_VERSION_WRAP, 9 ROW_WIDTH, 6 COLUMN_NAMES, 5 LAS_CURVE and 4 DEPTH_COLUMN errors. These are the first parser errors, not independently classified causes. The archive contains unsupported and edge-case inputs. “Parsed” means the parser produced a report. No comparison of all decoded values with a reference implementation was made. These counts describe compatibility only.

## Strict-byte compatibility smoke run (2026-12-31)

Reproduced against the frozen v0.1.1 commit `b3cff33` and the post-endpoint-fix commit `61b813a`, using the verified same 144-member source archive and Node 24. This harness can be copied into the respective checkout under `docs/` to reproduce a prior release without changing its code.

| Outcome (files, not rows) | v0.1.1 | Endpoint fix |
|---|---:|---:|
| All examined | 144 | 144 |
| Invalid UTF-8 (rejected before parsing) | 18 | 18 |
| Decodable | 126 | 126 |
| Parser rejects among decodable | 50 | 50 |
| Accepted without findings | 44 | 34 |
| Accepted with findings | 32 | 42 |
| Total accepted | 76 | 76 |
| Legacy replacement-text parsed (separate mode) | 78 | 78 |

Both strict-byte runs report identical rejection counts: 17 NO_DATA, 10 LAS_VERSION_WRAP, 7 DEPTH_COLUMN, 6 COLUMN_NAMES, 5 LAS_CURVE and 5 ROW_WIDTH, excluding the 18 INVALID_UTF8. The standard examples accepted are all five LAS 1.2 and all three depth-indexed LAS 2.0 files, including those with findings. The time-indexed LAS 2.0 and the two LAS 3.0 examples remain outside scope. The endpoint change leaves acceptance counts unchanged but reports findings for 10 more files. These are diagnostic counts, not a measure of measurement accuracy or proof of full LAS conformance. The old 80/144 baseline used replacement decoding and older parser rules; it is not a strict-byte comparison.

## v0.1.2 regression scope

The v0.1.2 patch adds LAS 2.0 start/stop comparisons and checks for absent or unrecognized STEP units and substantially oversized STEP declarations. The synthetic regression suite covers these cases and controls, including bilingual offline reporting. The archive counts above are historical results for the named commits, not a new broad compatibility claim.

## v0.1.3 regression scope

This patch adds the exact neutron-porosity `VOL/VOL` alias, contradictory repeated LAS 2.0 STEP headers, recognized STRT/STOP unit conflicts, and a conservative STEP sign-disagreement warning for complete monotone traces. The four changes have synthetic positive and negative controls, including CLI and both offline UI languages. The existing 144-file archive outcomes above refer only to the named historical commits; they do not establish full LAS compatibility or measurement accuracy for this release.

## Interpretation

- Use the header scaling factors only after establishing that two curves measure the same quantity on a compatible basis. PU is interpreted as percentage points. No imputation or unit rewriting is performed.
- Empty cells, NA, N/A, NULL and NaN are missing. The numeric sentinel is LAS NULL when specified, otherwise −999.25. Other non-numeric values are counted separately.
- A single explicitly present LAS 2.0 well-header STEP with a missing or non-finite/non-numeric value is flagged at that header line; the existing observed-spacing fallback remains unchanged. A valid zero is not an invalid value. Missing STEP headers, repeated STEP headers and other LAS versions are outside this value check. A nonzero LAS STEP sets spacing and direction unless its recognized unit conflicts with the recognized depth-index unit. For LAS 2.0 with a recognized depth-index unit, a finite nonzero STEP with a blank or unrecognized unit is also unverified. Both cases report the STEP header line and discard the declared spacing and direction without modifying the input. For LAS 2.0 with one recognized same-unit well-header STEP, complete strictly monotone depths and at least four intervals, also flag an oversized STEP if its magnitude exceeds 1.5 times the observed median and at least four and 80% of intervals agree with that median within max(1e-8 depth units, 1% of the median). Use the observed spacing and direction in this high-support case; ambiguous and duplicate declarations are outside this oversized-STEP check. Also flag a single finite, nonzero, non-null same-unit LAS 2.0 well-header STEP when at least four finite adjacent deltas in a complete, unique, strictly monotone depth trace all have the opposite sign. Report the declared and observed directions at the STEP header and use observed spacing and direction. Mixed directions, missing or duplicate depths, and repeated or unverified STEP declarations are outside this sign check. For LAS 2.0, if all repeated well-header STEP declarations contain finite, non-null-sentinel values in the recognized depth-index unit (including equivalent aliases), but their signed values differ, flag the contradictory header lines and use observed spacing/direction when available. Equal repetitions and mixed, malformed or unknown-unit duplicates are outside this contradiction check. This is not proof of missing records. For fallback, use the median absolute nonzero delta and the majority direction, breaking ties by the first delta. Forward jumps larger than 1.5 times the spacing are flagged. Irregular sampling can produce warnings. Exact repeated depths are flagged across the whole file.
- For LAS 2.0, a unique finite, non-null STRT or STOP declaration with a recognized unit conflicting with the recognized depth-index unit is flagged at its header line, with both raw unit strings; numeric values are not converted or compared. Equivalent F/FT aliases are accepted. If the units agree, compare the declared value with the actual first or last physical record, respectively, and report disagreements with header and record line numbers. Missing boundary depths prevent the numeric comparison, but not a recognized header-unit conflict. Ambiguous declarations and unknown units are outside these endpoint checks. Nothing is automatically corrected.
- Findings store up to five physical line numbers, using the start line for a wrapped record. Plotting uses the first five supported nonempty tracks and retains first, last and extreme points within contiguous depth pixel bins.
- The split audit uses manifest IDs, without matching aliases from headers. Shared depth counts intersect sets of depths in metres rounded to integer millimetres. Unknown depth units or absent depth values yield null. Input depths must use comparable datums. A match is a review signal. It cannot establish identical observations or quantify model bias.
- LAS 3.0, time-indexed logs, multiple data sections, multiline CSV fields and mixed-well rows are outside scope. The parser holds one or more inputs in memory.
