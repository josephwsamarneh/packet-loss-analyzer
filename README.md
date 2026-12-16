# Packet Loss Analyzer

An offline tool for finding gaps in CSV logs from wireless sensors, IoT devices and other numbered data streams. Compare devices, locate bursts of consecutive loss and see whether enough packets arrived to fill a processing window.

By [Joseph W Samarneh](https://josephwsamarneh.com/)

## Open the analyzer

1. Download [Packet-Loss-Analyzer.html](Packet-Loss-Analyzer.html) using the file page’s **Download raw file** button. You can also download the repository ZIP and extract it.
2. Open the saved HTML file in a modern desktop browser. It runs as a single file, with no installation, account or internet connection required.
3. Try the example that opens automatically. Select any stream, then choose **Locate** beside a burst to zoom in. Select **Reset** to return to the full run.

## Try a one-minute experiment

![Two streams with 1% packet loss. Ten isolated losses affect ten separate sections of the first stream. Ten consecutive losses fill one section of the second.](equal-loss.svg)

Two receivers each recorded 990 of 1,000 packets. One log has ten isolated gaps. The other has one gap ten packets long. Which stream has more usable data?

Open **Examples → Equal loss, different gaps → Window test**. Keep the window size at 10. Change the required count from 8 to 10 and select **Run test**.

| Packets required | Windows below the minimum, scattered | Windows below the minimum, consecutive |
| --- | ---: | ---: |
| 8 of 10 | 0 of 991 | 15 of 991 |
| 10 of 10 | 100 of 991 | 19 of 991 |

At the stricter setting, one isolated loss can affect ten windows. Neighboring losses affect many of the same windows. That overlap reverses the ordering even though both logs still have 1% loss. A failed window says how much data was available. Whether a real event went undetected requires a separate test.

## Use your own log

Select **Import CSV** and either choose a file or paste rows. Include a header and keep the original arrival order. Each row represents a received packet. Use a sender counter that advances by one per transmission. A receiver-generated row number cannot reveal missing transmissions.

```csv
stream,session,sequence
Probe A,1,101
Probe A,1,103
Probe A,1,104
Probe A,1,103
Probe B,1,80
Probe B,1,82
Probe B,1,81
```

| Column | Purpose |
| --- | --- |
| `sequence` | Required unsigned integer. Select the corresponding column if your log uses a different heading. |
| `stream` | Optional sender or channel. Each distinct counter needs its own label. |
| `session` | Optional run identifier. Change this label when a counter restarts. |

Probe A has one missing packet and one duplicate. Probe B has no missing packets because 81 arrived late. The program preserves arrival order when identifying late arrivals, then checks the final set of counters for loss.

For a fixed-rate stream, enter the nominal **packet interval in milliseconds** to estimate the time covered by each gap. Leave it blank if the cadence varies or devices have different rates. Select a counter width only for known rollovers. Other columns, including timestamps, are ignored in the calculations.

The included [example.csv](example.csv) reproduces the field trial with a 100 ms interval and no rollover. All three built-in examples are synthetic.

## Read and export results

- **Streams** shows the loss estimate for each independent counter. Select a stream to switch the dashboard.
- **Loss timeline** shows the missing count per bin. Drag to zoom. You can also use the arrow keys to inspect bins, Enter to zoom and Escape to reset.
- **Loss bursts** lists each contiguous missing range. Sort it by length or start position.
- **Window test** compares every stream under the same minimum packet requirement.
- **Data checks** shows duplicates, out-of-order arrivals and wraps. Check the input if an unexpected jump dominates a result.
- **Export** downloads a summary CSV, a complete burst CSV or a standalone HTML report. Open the report and use your browser’s Print command to save a PDF.

### Limits and privacy

Loss is estimated between the first and last observed sequence positions. The analyzer cannot infer unseen packets at either end, identify the physical cause of a gap or distinguish intentional skips from losses. Read [How the numbers work](METHODS.md) before interpreting rollovers or restarts.

The analyzer processes a completed log in the current tab. It contains no live capture, network requests, remote assets, persistent log storage or analytics. Reloading clears the working data. Exports replace labels with IDs such as S1. Burst reports retain sequence numbers, so review the output before sharing.

Supported inputs are UTF-8 CSV, TSV and semicolon-delimited text. Limits are 16 MiB, 200,000 data records, 64 columns and 256 stream/session combinations per file.

## Build and test

The portable HTML is already built. To work on the source, use Node.js 18 or newer. No packages are required.

```sh
node src/build.js
node --test tests/analyzer.test.js
```

The build combines the layout, style, analyzer, examples and interface from [src](src/) into the portable HTML and regenerates the example CSV and comparison chart. The [tests](tests/analyzer.test.js) check the distribution against its source, compare the window calculation with direct counting and exercise parsing, reordering, counter wrap, large sparse gaps and export behavior.

Developed with AI assistance. The test fixtures and sample logs are synthetic.
