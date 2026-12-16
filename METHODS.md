# How the numbers work

## Start with the unit being counted

One position is one expected transmission. The sender advances a counter by one even if a receiver misses that transmission. A CSV row must represent a received packet. If a file already includes explicit rows for lost packets, remove those placeholder rows before importing it.

Use one stream label per sender counter and one session label per restart. Keep the log in the order in which packets arrived. The first distinct stream/session pair becomes S1, the second S2, and so on. This ID stays consistent across exports of the same analysis.

## A small example

Suppose the recorded counters are 20, 21, 24, 23, 24, 27 in arrival order.

| Quantity | Value | Reason |
| --- | ---: | --- |
| Arrival rows | 6 | All rows count. |
| Unique received | 5 | The second 24 is a duplicate. |
| Out of order | 1 | The first 23 arrives after 24. |
| Expected | 8 | Positions 20 through 27 are in range. |
| Missing | 3 | Positions 22, 25 and 26 never arrive. |
| Loss | 37.5% | Three missing out of eight expected. |
| Bursts | 2 | The gap at 22 is separate from 25–26. |
| Longest burst | 2 | Positions 25 and 26 are consecutive. |

The expected count is the largest unwrapped position minus the smallest, plus one. Loss percentage is 100 times the missing count divided by the expected count. With a single distinct position the display uses a dash because there is no interval over which to infer loss.

The first observation of an unseen position below the previous maximum counts as out of order. Repeated observations count as duplicates only. A late arrival can close a gap even if it was too late for a particular application. The tool measures eventual availability and has no deadline model.

## Time and chart bins

Offset zero is the lowest observed sequence position. Each gap covers a number of expected slots. At a fixed interval of 20 ms, a gap of two positions represents 40 ms of missing data. The interval between the two neighboring successful transmissions would be 60 ms under ideal fixed timing. Neither figure establishes a measured interruption on the receiver clock.

The timeline partitions the visible span into adjacent bins. Each bin includes its left boundary and excludes its right boundary. The last axis label marks the end of the last slot. Orange bars count missing positions and green ticks mark full bins. Bins change with viewport width and zoom. For exact contiguous loss lengths use the burst table. Totals, window tests and exports always use the full observed span.

## Counter rollover and restarts

For an 8-bit counter the sequence 254, 255, 0, 1 is continuous. The sequence 254, 1 has two missing positions, 255 and 0. The same principle applies to 16-, 24- and 32-bit counters.

In rollover mode, each raw value maps to the nearest position relative to the highest unwrapped counter seen so far. The absolute displacement must be less than half a cycle. An exact half-cycle difference is ambiguous and stops import. Longer jumps can be misinterpreted, and whole unobserved cycles cannot be recovered. A sensor reboot can look like wrap or reordering. Always supply separate session labels when the counter resets.

Review flags are prompts for inspection. They appear with one distinct position, a backward step of at least 32 positions, a return to zero more than one position behind the maximum, a gap of 1,000 or more at least as large as the unique count, or at least ten duplicates making up more than 20% of all rows. A flag does not change the count or split the stream. Absence of a flag cannot validate the input.

## Sliding windows

For a span of N positions, width W and minimum K, there are max(0, N − W + 1) windows. Each advances by one position. A window passes if at least K positions are present. The required count may range from 1 to W, and W can be at most 1,000,000. A stream shorter than W has no full windows.

The implementation sorts unique observed offsets and visits blocks of K consecutive observations in this sorted list. If the first observation is at a and the last at b, the window starts containing them lie between b − W + 1 and a, inclusive. Clip that interval to [0, N − W]. The size of the union of these intervals equals the number of passing windows. This calculation requires one pass over the observations and avoids allocating space for each missing slot.

The tests compare the result with direct counting for every possible interior loss pattern in observed spans of 2 through 10 positions and every valid in-range pair of W and K.

## Export notes

The stream summary reports rounded loss percentages, counts, wrap choices, review flag counts and the active window rule. The burst CSV uses zero-based offsets within each stream and inclusive first and last missing sequence numbers. A burst can cross zero, in which case the last displayed number is smaller than the first. Timing fields are blank if no interval was supplied. A zero window count leaves the below-threshold field blank.

The printable report lists all streams with anonymous IDs and shows one timeline plus up to ten of the selected stream’s longest bursts. Saving a PDF from a browser may include local paths or dates in the page headers and footers. Check print preview before sharing.
