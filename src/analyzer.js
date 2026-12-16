/* Packet Loss Analyzer • numeric core and CSV import. No browser APIs required. */
const PacketAnalysis = (() => {
  'use strict';
  const LIMITS = { rows: 200000, bytes: 16 * 1024 * 1024, groups: 256, columns: 64 };
  const bitsAllowed = [0, 8, 16, 24, 32];
  const fail = (msg) => {
    throw new Error(msg);
  };
  const mod = (n, m) => ((n % m) + m) % m;
  function delimiter(text) {
    const counts = { ',': 0, '\t': 0, ';': 0 };
    let quoted = false;
    for (const ch of text.trimStart()) {
      if (ch === '"') quoted = !quoted;
      if (!quoted && /[\r\n]/.test(ch)) break;
      if (!quoted && Object.hasOwn(counts, ch)) counts[ch]++;
    }
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  }

  // Read records in file order. Quoted separators, doubled quotes and CRLF are allowed.
  function parseCSV(raw, sep = 'auto') {
    if (typeof raw !== 'string' || !raw.trim()) fail('Choose a nonempty log with a header row.');
    if (raw.length > LIMITS.bytes || new TextEncoder().encode(raw).length > LIMITS.bytes)
      fail('File exceeds 16 MiB. Split it into smaller runs.');
    if (raw.includes('\0')) fail('Save your data as a UTF-8 delimited text file.');
    const text = raw.replace(/^\uFEFF/, '');
    const delim = sep === 'auto' ? delimiter(text) : sep;
    if (![',', ';', '\t'].includes(delim)) fail('Unknown delimiter.');
    const records = [];
    let field = '',
      row = [],
      inQuotes = false,
      closed = false;
    const cell = () => {
      if (row.length >= LIMITS.columns) fail('A record has more than 64 fields.');
      row.push(field.trim());
      field = '';
      closed = false;
    };
    const end = () => {
      cell();
      if (row.length > 1 || row[0] !== '') records.push(row);
      if (records.length > LIMITS.rows + 1) fail('This log exceeds 200,000 data rows.');
      row = [];
    };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch !== '"') field += ch;
        else if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          closed = true;
        }
      } else if (ch === delim) cell();
      else if (ch === '\r' || ch === '\n') {
        end();
        if (ch === '\r' && text[i + 1] === '\n') i++;
      } else if (closed) {
        if (!/\s/.test(ch))
          fail('Unexpected text after a closing quote in record ' + (records.length + 1) + '.');
      } else if (ch === '"') {
        if (field.trim()) fail('Unexpected quote in record ' + (records.length + 1) + '.');
        field = '';
        inQuotes = true;
      } else field += ch;
      if (field.length > 4096) fail('A field exceeds 4,096 characters. Remove unrelated columns.');
    }
    if (inQuotes) fail('An opening quote is missing its closing quote.');
    if (field || row.length || closed) end();
    if (records.length < 2) fail('Include a header and at least one data record.');
    const headers = records.shift();
    if (
      headers.some((s) => !s || s.length > 100 || /[\r\n]/.test(s)) ||
      new Set(headers.map((s) => s.toLowerCase())).size !== headers.length
    )
      fail('Use distinct, nonempty column names up to 100 characters long.');
    if (headers.every((s) => /^\d+$/.test(s)))
      fail('The first row must contain column names, for example sequence.');
    const bad = records.findIndex((row) => row.length !== headers.length);
    if (bad !== -1)
      fail(
        'Data row ' +
          (bad + 1) +
          ' has ' +
          records[bad].length +
          ' fields. Expected ' +
          headers.length +
          '. Check the separator or quotes.',
      );
    return { headers, records, delimiter: delim };
  }

  function guess(headers) {
    const clean = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const find = (list) => clean.findIndex((h) => list.includes(h));
    return {
      seq: find([
        'sequence',
        'seq',
        'sequencenumber',
        'seqno',
        'seqnum',
        'counter',
        'packetnumber',
        'packetseq',
        'packetsequence',
        'sequenceid',
        'seqid',
        'sequenceno',
      ]),
      stream: find([
        'stream',
        'streamid',
        'source',
        'sourceid',
        'device',
        'deviceid',
        'sensor',
        'sensorid',
        'node',
        'nodeid',
        'channel',
      ]),
      session: find(['session', 'sessionid', 'run', 'runid', 'boot', 'bootid', 'segment']),
    };
  }

  function label(value, column, row) {
    if (!value || value.length > 80 || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value))
      fail('Data row ' + row + ' needs a valid ' + column + ' label (1–80 printable characters).');
    return value;
  }

  // Map each wrapped counter to the nearest position relative to the current
  // high-water mark. This needs a known modulus and displacements < half a cycle.
  function observe(g, raw, row) {
    const { modulus, high } = g;
    let seq = raw;
    if (modulus && high !== null) {
      let delta = mod(raw - high, modulus);
      if (delta === modulus / 2)
        fail(
          'Data row ' +
            row +
            ' is exactly half a cycle from the highest counter. Split this ambiguous run or correct the counter size.',
        );
      if (delta > modulus / 2) delta -= modulus;
      seq = high + delta;
    }
    if (high !== null && seq < high) {
      g.maxBack = Math.max(g.maxBack, high - seq);
      if (raw === 0 && high - seq > 1) g.zeroBack = true;
    }
    g.rows++;
    if (g.seen.has(seq)) {
      g.duplicates++;
      return;
    }
    if (high !== null && seq < high) g.late++;
    g.seen.add(seq);
    if (high === null || seq > high) g.high = seq;
  }

  function finalize(g) {
    const positions = [...g.seen].sort((a, b) => a - b);
    delete g.seen;
    const first = positions[0],
      last = positions[positions.length - 1];
    const expected = last - first + 1,
      received = positions.length;
    const gaps = [];
    let longest = 0,
      worstStart = 0;
    // Store offsets, not a dense bitmap. A billion absent counters cost one gap.
    for (let i = 0; i < positions.length; i++) {
      positions[i] -= first;
      const size = i ? positions[i] - positions[i - 1] - 1 : 0;
      if (size) {
        const start = positions[i - 1] + 1;
        gaps.push({ start, size });
        if (size > longest) {
          longest = size;
          worstStart = start;
        }
      }
    }
    const warnings = [];
    if (expected === 1)
      warnings.push('Only one distinct number. Loss between arrivals cannot be estimated.');
    if (g.zeroBack || g.maxBack >= 32)
      warnings.push(
        'Counter moved back by up to ' +
          g.maxBack +
          '. Check for a restart or wrong wrap setting. Separate runs with a session column.',
      );
    if (longest >= 1000 && longest >= received)
      warnings.push(
        'A very large jump dominates this log. Check counter step, restarts and wrap settings.',
      );
    if (g.duplicates >= 10 && g.duplicates > 0.2 * g.rows)
      warnings.push(
        'Many repeats. Confirm that separate streams or sessions have distinct labels.',
      );
    return Object.assign(g, {
      first,
      expected,
      received,
      missing: expected - received,
      loss: expected > 1 ? (100 * (expected - received)) / expected : null,
      wraps: g.modulus ? Math.floor(last / g.modulus) - Math.floor(first / g.modulus) : 0,
      positions,
      gaps,
      longest,
      worstStart,
      warnings,
    });
  }

  function analyze(table, cfg) {
    const { headers, records } = table;
    const { seq, stream = -1, session = -1, bits = 0, interval = null } = cfg;
    if (!bitsAllowed.includes(bits)) fail('Select a supported counter size.');
    if (
      interval !== null &&
      (!Number.isFinite(interval) || interval < 0.001 || interval > 86400000)
    )
      fail('Use an interval between 0.001 and 86,400,000 ms, or leave it blank.');
    const fields = [seq, stream, session];
    if (seq < 0 || fields.some((x) => !Number.isInteger(x) || x < -1 || x >= headers.length))
      fail('Choose a sequence column.');
    const used = fields.filter((v) => v >= 0);
    if (new Set(used).size !== used.length) fail('Choose a different column for each field.');
    const groups = new Map();
    const modulus = bits ? 2 ** bits : 0;
    for (let i = 0; i < records.length; i++) {
      const r = records[i],
        number = i + 1;
      const device = stream === -1 ? 'Stream 1' : label(r[stream], 'stream', number);
      const run = session === -1 ? '' : label(r[session], 'session', number);
      const key = JSON.stringify([device, run]);
      const raw = Number(r[seq]);
      if (!/^\d+$/.test(r[seq]) || !Number.isSafeInteger(raw) || raw >= (modulus || 2 ** 32))
        fail(
          'Data row ' +
            number +
            ' needs a whole sequence number from 0 to ' +
            ((modulus || 2 ** 32) - 1) +
            '. Check the mapped field and counter size.',
        );
      if (!groups.has(key)) {
        if (groups.size >= LIMITS.groups)
          fail('At most 256 stream and session combinations are supported.');
        groups.set(key, {
          device,
          run,
          modulus,
          rows: 0,
          high: null,
          seen: new Set(),
          duplicates: 0,
          late: 0,
          maxBack: 0,
          zeroBack: false,
        });
      }
      observe(groups.get(key), raw, number);
    }
    return { streams: [...groups.values()].map(finalize), rows: records.length, bits, interval };
  }

  function counter(g, offset) {
    return g.modulus ? mod(g.first + offset, g.modulus) : g.first + offset;
  }

  function lowerBound(array, target) {
    let a = 0,
      b = array.length;
    while (a < b) {
      const mid = (a + b) >>> 1;
      if (array[mid] < target) a = mid + 1;
      else b = mid;
    }
    return a;
  }

  // Half-open bins partition [start, end) exactly, even with uneven widths.
  function histogram(g, start, end, count) {
    if (
      ![start, end, count].every(Number.isInteger) ||
      start < 0 ||
      start >= end ||
      end > g.expected ||
      count < 1 ||
      count > 4096
    )
      fail('Invalid chart range.');
    const n = Math.min(count, end - start);
    const bins = [];
    let a = start,
      left = lowerBound(g.positions, a);
    for (let i = 0; i < n; i++) {
      const b = i + 1 === n ? end : start + Math.floor(((i + 1) / n) * (end - start));
      const right = lowerBound(g.positions, b);
      bins.push({ start: a, end: b, missing: b - a - (right - left) });
      a = b;
      left = right;
    }
    return bins;
  }

  // Windows advance one position. For every block of k received positions, the
  // window starts containing the whole block form a closed interval. Count their
  // union in linear time, even if the run spans an enormous counter gap.
  function windowTest(g, width, minimum) {
    if (
      ![width, minimum].every(Number.isSafeInteger) ||
      minimum < 1 ||
      minimum > width ||
      width > 1e6
    )
      fail('Use whole numbers with 1 ≤ required ≤ window size ≤ 1,000,000.');
    const total = Math.max(0, g.expected - width + 1);
    let usable = 0,
      last = -1;
    const p = g.positions;
    for (let i = minimum - 1; total && i < p.length; i++) {
      const left = Math.max(last + 1, p[i] - width + 1);
      const right = Math.min(total - 1, p[i - minimum + 1]);
      if (right >= left) {
        usable += right - left + 1;
        last = right;
      }
    }
    return { total, usable, failed: total - usable };
  }

  // Exports always use anonymous ordinal identifiers, never imported labels,
  // filenames, free text or unselected columns.
  function csv(result, rule, detail = false) {
    const header = detail
      ? 'stream,start_offset,first_missing_seq,last_missing_seq,missing,interval_ms,estimated_gap_ms'
      : 'stream,rows,unique_received,expected,missing,loss_percent,bursts,longest_packets,interval_ms,longest_estimated_ms,duplicates,out_of_order,wraps,counter_bits,review_flags,window_width,required,windows,below_required';
    const ms = result.interval;
    const duration = (n) => (ms == null ? '' : Number((ms * n).toPrecision(12)));
    const lines = [header];
    result.streams.forEach((g, i) => {
      const id = 'S' + (i + 1);
      if (detail) {
        for (const gap of g.gaps)
          lines.push(
            [
              id,
              gap.start,
              counter(g, gap.start),
              counter(g, gap.start + gap.size - 1),
              gap.size,
              ms,
              duration(gap.size),
            ].join(','),
          );
      } else {
        const t = windowTest(g, rule.width, rule.minimum);
        lines.push(
          [
            id,
            g.rows,
            g.received,
            g.expected,
            g.missing,
            g.loss === null ? '' : Number(g.loss.toPrecision(10)),
            g.gaps.length,
            g.longest,
            ms,
            duration(g.longest),
            g.duplicates,
            g.late,
            g.wraps,
            result.bits || '',
            g.warnings.length,
            rule.width,
            rule.minimum,
            t.total,
            t.total ? t.failed : '',
          ].join(','),
        );
      }
    });
    return lines.join('\r\n') + '\r\n';
  }

  return { LIMITS, parseCSV, guess, analyze, counter, histogram, windowTest, csv };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PacketAnalysis;
