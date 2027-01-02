# WellLog Unit Check

**[Try online now](https://hu13361645332-jpg.github.io/welllog-unit-check/)** · **[Download offline HTML](https://github.com/hu13361645332-jpg/welllog-unit-check/releases/latest/download/WellLog-Unit-Check.html)** · No upload: files are processed locally in your browser.

[中文指南](README.zh-CN.md) · [Validation notes](docs/validation.md) · [Contributing](CONTRIBUTING.md)

**Check units and well splits before training a lithology model.** One team exports neutron porosity as 0.18 and another as 18. Renaming both columns to CNL makes them look compatible. This offline tool flags the conflicting headers and shows the reference factor before you merge them.

Open the downloaded HTML directly in a current browser, or open **index.html** after extracting the repository. No account, server, package installation or network connection is needed. The interface supports English and Chinese.

![Synthetic well B with independent CNL, AC, CAL and GR tracks](docs/tracks.svg)

*The blank intervals in the synthetic well are deliberate. The plot leaves missing values and large depth jumps open.*

## Latest offline release: v0.1.3

Recognizes neutron porosity `VOL/VOL` as a fraction and adds LAS 2.0 warnings for contradictory repeated STEP headers, start/stop unit conflicts, and a STEP direction opposite to a complete monotone depth trace. In those STEP conflict cases, observed spacing and direction are used when available. Findings do not prove records were lost, and input data is never rewritten. See the [validation scope](docs/validation.md).

## Try it in two minutes

1. In **Two wells**, compare NPHI with CNL, DT with AC and CALI with CAL. Review the three unit differences. The values remain in their original units.
2. Select **bravo.csv**. Inspect the missing CNL samples on lines 6 and 7 and the duplicate depth on line 13.
3. Choose **Split demo**. Two files from SYNTHETIC-A are assigned to different splits. They share five distinct depth bins from 1008 to 1010 m. For an unseen-well test, keep all intervals of this well in one split.
4. Drop your own files together to replace the demo. Export a JSON report, save the selected plot as SVG or use browser printing for PDF.

## Input contract

One well or interval per UTF-8 file. Supply LAS 1.2 or 2.0 with VERS and WRAP, or comma-delimited numeric CSV with a header. Wrapped LAS needs a separate depth line per record. The browser accepts up to 10 MiB per batch. Larger files may require the CLI and sufficient RAM.

```csv
MD[m],NPHI[v/v],DT[us/ft],CALI[in],GR[API]
1200.0,0.18,78.1,8.55,63
1200.5,0.17,79.4,8.52,65
```

| Family | Accepted mnemonics | Examples of reference conversion |
|---|---|---|
| Depth | MD, DEPT, DEPTH | ft × 0.3048 → m |
| Neutron | NPHI, NPH, CNL, NEUT | VOL/VOL = v/v; % × 0.01 → v/v |
| Sonic slowness | DT, DTC, AC | µs/ft ÷ 0.3048 → µs/m |
| Caliper | CALI, CAL, CALIPER | in × 25.4 → mm |

Other numeric curves receive basic statistics. GR also appears on the plot. Unknown units in the four families trigger a warning. Confirm mnemonic conventions, matrix, datum and tool calibration with the source before converting values.

### Optional split audit

Select one file ending in `.split.csv` along with all referenced logs. Use one row per unique basename, including its extension. Names are case-sensitive. Well IDs are trimmed and uppercased. Supported roles are train, validation and test.

```csv
file,well_id,split
alpha.las,SYNTHETIC-A,train
alpha-test.csv,SYNTHETIC-A,test
bravo.csv,SYNTHETIC-B,validation
```

The [sample manifest](examples/fold.split.csv) deliberately contains a conflict. Every cross-role pair for the same well is flagged even if its depths do not overlap. Verify well IDs and depth references yourself. A clean result cannot rule out other leakage.

## Command line

Use Node.js 22 or 24 from the repository root. No npm install step.

```sh
node cli.js examples/alpha.las examples/bravo.csv
node cli.js --strict examples/alpha.las examples/alpha-test.csv examples/bravo.csv examples/fold.split.csv
node --test
node build.js
```

The second command intentionally exits with 1. Exit 0 means processing completed, 1 means findings in strict mode, and 2 means an input failed. The build regenerates the demo, SVG preview and standalone `welllog-offline.html`.

**Privacy.** Files are processed locally. The JSON includes basenames, well IDs when provided, statistics and sample line numbers. SVG and printed output may include identifying information and measurements. Treat all exports as data. Only synthetic fixtures are included here.

MIT licensed. See [limitations and reproducible checks](docs/validation.md).
