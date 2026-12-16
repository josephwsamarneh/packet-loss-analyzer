'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../src/analyzer.js');
const { make } = require('../src/examples.js');
const assemble = require('../src/build.js');
const load = (name) =>
  fs.readFileSync(path.join(__dirname, '..', name), 'utf8').replace(/\r\n/g, '\n');
function run(data, options = {}) {
  const t = A.parseCSV(data);
  return A.analyze(t, { ...A.guess(t.headers), ...options });
}
const log = (xs, opts = {}) => run('seq\n' + xs.join('\n'), opts).streams[0];
const sample = (i) => {
  const { text, interval, bits } = make(i);
  return run(text, { interval, bits });
};
const rule = { width: 10, minimum: 8 };

test('distribution matches source files and example', () => {
  assert.equal(load('Packet-Loss-Analyzer.html'), assemble());
  assert.equal(load('example.csv'), make(0).text);
  assert.equal(load('equal-loss.svg'), require('../src/figure.js')());
});
test('main example reconciles arrivals and missing positions', () => {
  const r = sample(0),
    g = r.streams[0];
  assert.equal(r.rows, 17764);
  assert.deepEqual(
    [g.expected, g.received, g.missing, g.duplicates, g.late, g.longest, g.gaps.length],
    [6000, 5849, 151, 4, 5, 23, 41],
  );
  assert.equal(g.longest * r.interval, 2300);
  assert.equal(g.worstStart, 3414);
  assert.deepEqual(A.windowTest(g, 10, 8), { total: 5991, usable: 5785, failed: 206 });
});
test('two streams at one percent loss reverse order when the minimum changes', () => {
  const { streams: s } = sample(1);
  assert.deepEqual(
    s.map((g) => g.loss),
    [1, 1],
  );
  assert.deepEqual(
    s.map((g) => A.windowTest(g, 10, 8).failed),
    [0, 15],
  );
  assert.deepEqual(
    s.map((g) => A.windowTest(g, 10, 10).failed),
    [100, 19],
  );
});
test('duplicate arrivals count once, late arrivals repair holes', () => {
  const g = log([42, 45, 44, 42, 43, 45, 47]);
  assert.deepEqual(
    [g.received, g.expected, g.duplicates, g.late, g.missing, g.longest],
    [5, 6, 2, 2, 1, 1],
  );
  assert.equal(A.counter(g, g.gaps[0].start), 46);
});
test('a complete unordered log has no loss', () => {
  const g = log([14, 11, 13, 12, 10]);
  assert.deepEqual([g.duplicates, g.late, g.loss, g.gaps.length], [0, 4, 0, 0]);
  assert.equal(A.windowTest(g, 5, 5).usable, 1);
});
test('bounds come from the received minimum and maximum', () => {
  const g = log([1000, 1002]);
  assert.equal(g.expected, 3);
  assert.equal(g.missing, 1);
  assert.deepEqual(A.windowTest(g, 4, 3), { total: 0, failed: 0, usable: 0 });
  assert.equal(log([13, 13]).loss, null);
  assert.equal(log([13]).warnings.length, 1);
});
test('stream and session labels partition interleaved counters', () => {
  const r = run('device,boot,seq\nA,1,19\nB,1,2\nA,2,0\nA,1,21\nA,2,1\nB,1,3');
  assert.deepEqual(
    r.streams.map((s) => [s.device, s.run, s.missing]),
    [
      ['A', '1', 1],
      ['B', '1', 0],
      ['A', '2', 0],
    ],
  );
});
test('handles every supported counter width and gaps across zero', () => {
  for (const bits of [8, 16, 24, 32]) {
    const n = 2 ** bits;
    const g = log([n - 3, n - 2, 1, 2], { bits });
    assert.equal(g.wraps, 1);
    assert.equal(g.longest, 2);
    assert.equal(A.counter(g, 2), n - 1);
    assert.equal(A.counter(g, 3), 0);
    assert.throws(() => log([0, n / 2], { bits }), /half a cycle/);
  }
});
test('late packets from the preceding counter cycle can arrive first or last', () => {
  const g = log([0, 2, 255, 1, 254, 255, 3], { bits: 8 });
  assert.deepEqual(
    [g.first, g.expected, g.late, g.duplicates, g.missing, g.wraps],
    [-2, 6, 3, 1, 0, 1],
  );
  assert.equal(A.counter(g, 0), 254);
});
test('several counter cycles do not turn into duplicate packets', () => {
  const g = sample(2).streams[0];
  assert.deepEqual([g.expected, g.missing, g.wraps, g.duplicates, g.late], [680, 19, 3, 2, 2]);
});
test('warnings surface apparent resets and unusual discontinuities', () => {
  assert.ok(log([150, 151, 0, 1, 2]).warnings.length > 0);
  assert.ok(log([1, 100000]).warnings.length > 0);
});
test('sparse gaps over the unsigned 32-bit range need two stored arrivals', () => {
  const g = log([0, 4294967295]);
  assert.equal(g.positions.length, 2);
  assert.equal(g.longest, 4294967294);
  assert.equal(A.windowTest(g, 10, 1).usable, 2);
  assert.equal(A.windowTest(g, 10, 2).usable, 0);
  assert.equal(
    A.histogram(g, 0, g.expected, 79).reduce((s, b) => s + b.missing, 0),
    g.missing,
  );
});
test('all interior loss patterns up to ten positions agree with a direct count', () => {
  for (let n = 2; n <= 10; n++) {
    for (let mask = 0; mask < 2 ** (n - 2); mask++) {
      const bits = Array.from(
        { length: n },
        (_, i) => i === 0 || i === n - 1 || !!(mask & (1 << (i - 1))),
      );
      const g = log(bits.flatMap((v, i) => (v ? [i] : [])));
      const lengths = bits
        .map(Number)
        .join('')
        .split('1')
        .filter((s) => s.length)
        .map((s) => s.length);
      assert.deepEqual(
        g.gaps.map((b) => b.size),
        lengths,
      );
      for (let w = 1; w <= n; w++) {
        for (let k = 1; k <= w; k++) {
          let passed = 0;
          for (let i = 0; i <= n - w; i++)
            if (bits.slice(i, i + w).filter(Boolean).length >= k) passed++;
          const t = A.windowTest(g, w, k);
          assert.equal(t.usable, passed);
          assert.equal(t.failed, n - w + 1 - passed);
        }
      }
    }
  }
});
test('bins partition selected ranges with exactly the right gap counts', () => {
  const g = log([13, 16, 18, 22, 25]);
  for (let i = 0; i < g.expected; i++)
    for (let j = i + 1; j <= g.expected; j++) {
      for (const n of [1, 3, 7, 14]) {
        const bins = A.histogram(g, i, j, n);
        assert.equal(bins[0].start, i);
        assert.equal(bins.at(-1).end, j);
        bins.forEach((b, k) => {
          if (k) assert.equal(b.start, bins[k - 1].end);
          assert.equal(
            b.missing,
            b.end - b.start - g.positions.filter((v) => v >= b.start && v < b.end).length,
          );
        });
      }
    }
});
test('BOM, CSV quoting, line endings, blank lines and other separators', () => {
  const t = A.parseCSV(
    '\uFEFF"stream";"Sequence Number";note\r\n"b;""e";1;"multi\nline"\r\n\r\n"b;""e";2;ok',
  );
  assert.equal(t.records[0][0], 'b;"e');
  assert.equal(t.records.length, 2);
  assert.equal(t.records[0][2], 'multi\nline');
  assert.equal(A.guess(t.headers).seq, 1);
  assert.equal(run('channel\tseq\nA\t1\nA\t4').streams[0].missing, 2);
});
test('malformed delimited data and ambiguous mappings are rejected', () => {
  for (const t of ['seq', '1\n2', 'seq,seq\n1,2', 'seq,x\n1', 'seq\n"1', 'seq\n"a"b', 'seq\n1\0'])
    assert.throws(() => A.parseCSV(t));
  assert.throws(() => run('seq\n1', { seq: 0, stream: 0 }), /different column/);
  assert.throws(() => run('data\n1'), /Choose a sequence/);
  assert.throws(() => run('device,seq\n,1'), /stream label/);
});
test('rejects bad inputs without coercing blank or malformed counters to zero', () => {
  for (const s of ['', '1e5', '3.0', '-1', '+3', '4294967296', '0xFF', 'NaN'])
    assert.throws(() => run('seq,x\n' + s + ',hello'), /whole sequence/);
  assert.throws(() => log([256], { bits: 8 }));
  assert.throws(() => log([1, 2], { interval: 0 }));
  assert.throws(() => log([1, 2], { bits: 9 }));
  const g = log([1, 2]);
  for (const [w, k] of [
    [1, 2],
    [0, 0],
    [2, -1],
    [2, 0.5],
    [1000001, 1],
  ])
    assert.throws(() => A.windowTest(g, w, k));
  assert.throws(() => A.histogram(g, 0, 3, 1));
});
test('CSV exports omit input labels, arbitrary text and ignored columns', () => {
  const r = run('stream,sequence,note\n=private,1,red\n=private,5,blue');
  for (const detail of [true, false])
    assert.doesNotMatch(A.csv(r, rule, detail), /private|\bred\b|blue/);
  assert.equal(A.csv(r, rule, true).split('\r\n')[1], 'S1,1,2,4,3,,');
  const w = run('seq\n254\n1', { bits: 8, interval: 25 });
  assert.equal(A.csv(w, rule, true).split('\r\n')[1], 'S1,1,255,0,2,25,50');
});
test('protects basic size limits', () => {
  assert.throws(() => A.parseCSV('seq\n' + '1\n'.repeat(A.LIMITS.rows + 1)), /200,000/);
  assert.throws(() => A.parseCSV('x\n' + 'a'.repeat(4097)), /4,096/);
  assert.throws(
    () => run('seq,stream\n' + Array.from({ length: 257 }, (_, i) => '1,s' + i).join('\n')),
    /256/,
  );
});
