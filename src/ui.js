/* View and interaction code. All state is per tab and is discarded on reload. */
(() => {
  'use strict';
  const A = PacketAnalysis;
  const $ = (id) => document.getElementById(id);
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 3 });
  function pct(n) {
    if (n === null) return '—';
    if (n > 0 && n < 0.005) return '<0.01%';
    if (n < 100 && n > 99.995) return '>99.99%';
    return n.toFixed(2) + '%';
  }
  function duration(ms) {
    if (ms === null) return '—';
    if (ms === 0) return '0 ms';
    if (ms < 1000) return fmt(ms) + ' ms';
    if (ms < 60000) return fmt(ms / 1000) + ' s';
    if (ms < 3600000) return fmt(ms / 60000) + ' min';
    if (ms < 86400000) return fmt(ms / 3600000) + ' h';
    return fmt(ms / 86400000) + ' d';
  }
  function esc(s) {
    return String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  }
  function timeMark(offset, ms) {
    if (ms === null) return '+' + fmt(offset);
    // Minute:second notation, extended to hours when needed.
    const micro = Math.round(offset * ms * 1000);
    if (!Number.isSafeInteger(micro)) return duration(offset * ms);
    const seconds = Math.floor(micro / 1e6);
    const fraction = String(micro % 1e6)
      .padStart(6, '0')
      .replace(/0+$/, '');
    const two = (n) => String(n).padStart(2, '0');
    const hours = Math.floor(seconds / 3600);
    return (
      (hours ? hours + ':' + two(Math.floor(seconds / 60) % 60) : Math.floor(seconds / 60)) +
      ':' +
      two(seconds % 60) +
      (fraction ? '.' + fraction : '')
    );
  }
  const glyphs = {
    shield: 'M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6Z M8 12l3 3 5-6',
    upload: 'M12 16V3m-5 5 5-5 5 5 M4 15v5h16v-5',
    download: 'M12 3v13m-5-5 5 5 5-5 M4 15v5h16v-5',
    left: 'm14 6-6 6 6 6',
    right: 'm10 6 6 6-6 6',
    down: 'm6 9 6 6 6-6',
    up: 'm6 15 6-6 6 6',
    minus: 'M5 12h14',
    plus: 'M5 12h14 M12 5v14',
    x: 'M6 6l12 12M6 18 18 6',
    book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    layers: 'M2 7l10-5 10 5-10 5Z M2 12l10 5 10-5M2 17l10 5 10-5',
    sliders: 'M3 6h6m4 0h8M3 12h12m4 0h2M3 18h1m4 0h13 M9 4h4v4H9z M15 10h4v4h-4z M4 16h4v4H4z',
    loss: 'M3 5v14h18M6 7l5 5 3-3 7 7m-6 0h6v-6',
    gap: 'M4 5v14M20 5v14M4 12h16M8 8l-4 4 4 4m8-8 4 4-4 4',
    burst: 'M3 13h3l3-9 5 16 3-11 2 4h2',
    file: 'M6 2h8l5 5v15H6z M14 2v6h5M9 13h7m-7 4h5',
    table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
    zoom: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6M7 10h6M10 7v6',
    check: 'M5 12l4 4L19 6',
  };
  function icon(id, size = 18) {
    return (
      '<svg aria-hidden="true" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="' +
      glyphs[id] +
      '"/></svg>'
    );
  }
  all('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
  const idFor = (i) => 'S' + (i + 1);
  const streamLabel = (g) => g.device + (g.run ? ' / ' + g.run : '');
  const plural = (n, s) => fmt(n) + ' ' + s + (n === 1 ? '' : 's');
  const msFor = (n, log) => (log.interval === null ? null : n * log.interval);
  const list = (entries) =>
    entries.map(([a, b]) => '<div><dt>' + esc(a) + '</dt><dd>' + esc(b) + '</dd></div>').join('');
  let source,
    result,
    selected = 0,
    range,
    bins,
    page = 0,
    sort = 'size',
    asc = false;
  let rule = { width: 10, minimum: 8 };
  let ordered = [],
    activeBin = 0,
    drag = null,
    toastTimer;
  const current = () => result.streams[selected];
  function say(msg) {
    clearTimeout(toastTimer);
    $('notice').textContent = msg;
    $('notice').hidden = false;
    toastTimer = setTimeout(() => ($('notice').hidden = true), 3000);
  }
  function modal(id) {
    $(id).showModal();
    $(id).scrollTop = 0;
  }
  all('.close').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
  $('methodsBtn').onclick = $('guideBtn').onclick = () => modal('guide');
  $('examplesBtn').onclick = () => modal('examples');
  $('exportBtn').onclick = () => {
    $('saveSample').hidden = source.example === null;
    $('exportNote').textContent =
      'Current selection · ' +
      idFor(selected) +
      ' · Active window rule · ' +
      rule.minimum +
      ' of ' +
      rule.width +
      '. Reports cover the full log.';
    modal('exporter');
  };

  function setLog(src, configuration) {
    const ready = A.analyze(src.table, configuration); // Replace state only after successful validation.
    source = { ...src, cfg: configuration };
    result = ready;
    rule = { width: 10, minimum: 8 };
    $('widthInput').value = '10';
    $('requiredInput').value = '8';
    $('testError').hidden = true;
    $('runName').textContent = source.title;
    $('sourceTag').textContent = source.example === null ? 'CSV log' : 'Example';
    $('sourceTag').classList.toggle('loaded', source.example === null);
    $('runInfo').innerHTML = [
      plural(result.streams.length, 'stream'),
      fmt(result.rows) + ' log rows',
      result.interval === null ? 'Packet offsets' : duration(result.interval) + ' interval',
    ]
      .map((t) => '<span>' + esc(t) + '</span>')
      .join('');
    $('streamCount').textContent = result.streams.length;
    const small = result.streams.map((g) => A.histogram(g, 0, g.expected, 52));
    const max = Math.max(1, ...small.map((b) => Math.max(...b.map((t) => t.missing))));
    $('streamList').innerHTML = result.streams
      .map((g, i) => {
        const spark = small[i]
          .map((b, k) => {
            const h = b.missing ? Math.max(3, (23 * b.missing) / max) : 1.5;
            return (
              '<rect x="' +
              k * 4 +
              '" y="' +
              (24 - h) +
              '" width="2.9" height="' +
              h +
              '" rx=".9" fill="' +
              (b.missing ? '#e96c36' : '#6ba99f') +
              '"/>'
            );
          })
          .join('');
        return (
          '<button class="stream" aria-pressed="false" data-stream="' +
          i +
          '"><span class="flex"><span class="s-name">' +
          esc(streamLabel(g)) +
          '</span><span class="s-pct">' +
          esc(pct(g.loss)) +
          '</span></span>' +
          '<span class="s-meta">' +
          idFor(i) +
          ' · ' +
          fmt(g.received) +
          ' received' +
          (g.warnings.length ? ' · Review' : '') +
          '</span>' +
          '<svg class="s-graph" viewBox="0 0 ' +
          4 * small[i].length +
          ' 24" preserveAspectRatio="none" aria-hidden="true">' +
          spark +
          '</svg></button>'
        );
      })
      .join('');
    all('.stream').forEach((b, i) => (b.onclick = () => choose(i)));
    $('streamList').scrollTo(0, 0);
    sort = 'size';
    asc = false;
    showTab('burstTab');
    choose(0);
  }
  function example(i) {
    const log = PacketExamples.make(i);
    const table = A.parseCSV(log.text);
    setLog(
      { title: log.title, table, example: i },
      { ...A.guess(table.headers), bits: log.bits, interval: log.interval },
    );
  }
  const exDescriptions = [
    'Three streams · Compare isolated drops and longer bursts.',
    'Two streams · Explore the same 1% loss under two window rules.',
    'Eight-bit counters · Inspect gaps that cross zero.',
  ];
  $('exampleChoices').innerHTML = PacketExamples.names
    .map(
      (title, i) =>
        '<button class="choice">' +
        icon('layers') +
        '<span><strong>' +
        title +
        '</strong>' +
        exDescriptions[i] +
        '</span>' +
        icon('right') +
        '</button>',
    )
    .join('');
  all('#exampleChoices button').forEach(
    (b, i) =>
      (b.onclick = () => {
        example(i);
        $('examples').close();
        say('Example loaded');
      }),
  );

  function metric(name, value, note, symbol) {
    return (
      '<div class="metric"><span><i>' +
      icon(symbol) +
      '</i>' +
      name +
      '</span><strong' +
      (String(value).length > 8 ? ' class="long"' : '') +
      '>' +
      esc(value) +
      '</strong><small>' +
      esc(note) +
      '</small></div>'
    );
  }
  function choose(i) {
    selected = i;
    page = 0;
    const g = current(),
      ms = result.interval;
    all('.stream').forEach((b, k) => b.setAttribute('aria-pressed', String(i === k)));
    $('advisory').hidden = !g.warnings.length;
    $('advisory').textContent = g.warnings.join(' ');
    $('metrics').setAttribute('aria-label', 'Full stream · ' + streamLabel(g));
    $('metrics').innerHTML =
      metric(
        'Packet loss',
        pct(g.loss),
        g.expected === 1 ? 'Needs more data' : 'Over the full stream',
        'loss',
      ) +
      metric('Missing', fmt(g.missing), 'Of ' + fmt(g.expected) + ' expected', 'layers') +
      metric(
        'Longest gap',
        ms === null ? fmt(g.longest) : duration(msFor(g.longest, result)),
        ms === null
          ? g.longest === 1
            ? 'Packet'
            : 'Consecutive packets'
          : plural(g.longest, 'packet') + ' · estimated',
        'gap',
      ) +
      metric(
        'Loss bursts',
        fmt(g.gaps.length),
        plural(g.gaps.filter((b) => b.size === 1).length, 'single drop'),
        'burst',
      );
    $('logInfo').innerHTML = list([
      ['Selected stream', idFor(i)],
      ['Unique packets', fmt(g.received)],
      ['Duplicates', fmt(g.duplicates)],
      ['Out of order', fmt(g.late)],
      ['Counter', result.bits ? result.bits + '-bit' : 'No wrap'],
      ['Packet interval', ms === null ? 'Unset' : duration(ms)],
    ]);
    $('gapCount').textContent = fmt(g.gaps.length);
    const counts = [0, 0, 0, 0, 0];
    let longLoss = 0;
    for (const { size } of g.gaps) {
      counts[size === 1 ? 0 : size < 5 ? 1 : size < 10 ? 2 : size < 20 ? 3 : 4]++;
      if (size >= 5) longLoss += size;
    }
    const labels = ['1 pkt', '2–4', '5–9', '10–19', '20+'];
    const dist =
      '<div class="distlist">' +
      counts
        .map(
          (n, i) =>
            '<div><span>' +
            labels[i] +
            '</span><i><b style="width:' +
            (n / Math.max(1, ...counts)) * 100 +
            '%"></b></i><strong>' +
            fmt(n) +
            '</strong></div>',
        )
        .join('') +
      '</div>';
    $('distribution').innerHTML = g.missing
      ? dist +
        '<p><strong>' +
        fmt(longLoss) +
        ' of ' +
        fmt(g.missing) +
        '</strong> missing packets belong to bursts of five or more.</p>'
      : '<p>No internal gaps observed.</p>';
    $('checks').innerHTML =
      '<h3>' +
      esc(streamLabel(g)) +
      '</h3><dl>' +
      list([
        ['Arrival rows', fmt(g.rows)],
        ['First → last in sequence', A.counter(g, 0) + ' → ' + A.counter(g, g.expected - 1)],
        ['Unique packets', fmt(g.received)],
        ['Duplicates excluded', fmt(g.duplicates)],
        ['Out of order', fmt(g.late)],
        ['Largest backward step', plural(g.maxBack, 'position')],
        ['Counter wraps', fmt(g.wraps)],
        ['Counter size', result.bits ? result.bits + '-bit' : 'No wrap'],
        ['Interval', ms === null ? 'Unset' : duration(ms)],
      ]) +
      '</dl>' +
      '<p>Out-of-order counts include the first arrival of any unseen counter below the highest position so far. Duplicate rows count separately. A late packet that fills a gap is received.</p>' +
      '<p>Only gaps between observed positions are counted. Confirm a step of one, one session per restart, and the appropriate wrap setting before interpreting results.</p>';
    ordered = g.gaps.slice();
    sortBursts();
    renderWindows();
    setRange(0, g.expected);
  }

  // A bucket is one horizontal bin. Time is derived only from the nominal interval.
  function chartSVG(g, points, w, h, ms) {
    const left = 42,
      top = 13,
      ph = h - 44,
      pw = w - left - 14;
    const peak = Math.max(1, ...points.map((b) => b.missing));
    const unit = 10 ** Math.floor(Math.log10(Math.max(1, peak / 4)));
    const step = [1, 2, 2.5, 3, 5, 10]
      .map((m) => m * unit)
      .find((s) => s >= peak / 4 && Number.isInteger(s));
    const ticks = Math.ceil(peak / step),
      ceiling = ticks * step,
      gap = pw / points.length;
    const x0 = points[0].start,
      span = points[points.length - 1].end - x0;
    const compact = (n) =>
      n >= 1e12
        ? +(n / 1e12).toPrecision(2) + 'T'
        : n >= 1e9
          ? +(n / 1e9).toPrecision(2) + 'G'
          : n >= 1e6
            ? +(n / 1e6).toPrecision(2) + 'M'
            : n >= 1e4
              ? +(n / 1000).toPrecision(2) + 'k'
              : String(n);
    let out =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" aria-hidden="true" font-family="Arial,sans-serif" font-size="11.5" fill="#53696f">';
    for (let j = 0; j <= ticks; j++) {
      const y = top + ph * (1 - j / ticks);
      out +=
        '<path d="M' +
        left +
        ' ' +
        y +
        'h' +
        pw +
        '" stroke="#dbe4e4" stroke-dasharray="' +
        (j ? '3 4' : 'none') +
        '"/><text x="' +
        (left - 10) +
        '" y="' +
        (y + 4) +
        '" text-anchor="end">' +
        compact(step * j) +
        '</text>';
    }
    points.forEach((b, i) => {
      const x = left + ((b.start - x0) / span) * pw,
        width = ((b.end - b.start) / span) * pw;
      const tick = b.missing ? Math.max(3, (b.missing / ceiling) * ph) : 2.8;
      const bw = Math.max(0.5, Math.min(32, width * 0.73, gap * 1.25));
      out +=
        '<rect x="' +
        (x + (width - bw) / 2) +
        '" y="' +
        (top + ph - tick) +
        '" height="' +
        tick +
        '" width="' +
        bw +
        '" fill="' +
        (b.missing ? '#ed7140' : '#289785') +
        '" rx="' +
        Math.min(2, bw / 4, tick / 2) +
        '"/>';
    });
    const labelRoom =
      ms === null ? (g.expected > 1e6 ? 140 : 80) : ms * g.expected >= 3600000 || ms % 1 ? 146 : 80;
    const labels = Math.max(1, Math.min(span, 8, Math.floor(pw / labelRoom)));
    let prev = '';
    for (let j = 0; j <= labels; j++) {
      const pos = Math.round((j / labels) * span);
      const value = timeMark(x0 + pos, ms);
      const x = left + (pos / span) * pw;
      if (prev !== value)
        out +=
          '<text y="' +
          (h - 8) +
          '" x="' +
          x +
          '" text-anchor="' +
          (j === 0 ? 'start' : j === labels ? 'end' : 'middle') +
          '">' +
          value +
          '</text>';
      prev = value;
    }
    return out + '</svg>';
  }
  function setRange(start, end) {
    const n = current().expected;
    const size = Math.min(n, Math.max(1, Math.round(end - start)));
    start = Math.max(0, Math.min(n - size, Math.round(start)));
    range = { start, end: start + size };
    activeBin = 0;
    renderChart();
  }
  function renderChart() {
    if (!result) return;
    clearHover();
    const w = $('graph').clientWidth,
      h = $('graph').clientHeight;
    if (!w || !h) return;
    const g = current(),
      n = range.end - range.start;
    const num = Math.max(6, Math.min(112, Math.floor((w - 56) / 10)));
    bins = A.histogram(g, range.start, range.end, num);
    $('graph').innerHTML = chartSVG(g, bins, w, h, result.interval);
    const missed = bins.reduce((s, b) => s + b.missing, 0);
    const label = result.interval === null ? 'Packet offset' : 'Estimated elapsed time';
    $('chartLabel').innerHTML =
      '<strong>' +
      esc(streamLabel(g)) +
      '</strong> · ' +
      label +
      ' · ' +
      fmt(missed) +
      ' missing in view';
    $('zoomIn').disabled = n === 1;
    $('zoomOut').disabled = $('reset').disabled = n === g.expected;
    $('panLeft').disabled = range.start === 0;
    $('panRight').disabled = range.end === g.expected;
    $('plot').setAttribute('aria-valuemax', bins.length);
    activeBin = Math.min(activeBin, bins.length - 1);
    describe(activeBin);
  }
  function describe(i) {
    const b = bins[i],
      g = current();
    const info =
      'Offset +' +
      fmt(b.start) +
      (b.end === b.start + 1 ? '' : ' to +' + fmt(b.end - 1)) +
      '\nSequence ' +
      A.counter(g, b.start) +
      (b.end === b.start + 1 ? '' : ' → ' + A.counter(g, b.end - 1)) +
      '\n' +
      fmt(b.missing) +
      ' of ' +
      fmt(b.end - b.start) +
      ' missing' +
      (result.interval === null ? '' : '\nEstimated start ' + duration(msFor(b.start, result)));
    $('plot').setAttribute('aria-valuenow', i + 1);
    $('plot').setAttribute('aria-valuetext', info.replaceAll('\n', ', '));
    $('tip').textContent = info;
  }
  function clearHover() {
    $('cursor').hidden = $('selection').hidden = $('tip').hidden = true;
    drag = null;
  }
  function mark(el, first, last) {
    el.hidden = false;
    el.style.left = ((first - range.start) / (range.end - range.start)) * 100 + '%';
    el.style.width = ((last - first) / (range.end - range.start)) * 100 + '%';
  }
  function inspect(i) {
    const b = bins[i];
    activeBin = i;
    describe(i);
    mark($('cursor'), b.start, b.end);
    const tip = $('tip');
    tip.hidden = false;
    const box = $('plot').clientWidth;
    const px = ((b.start - range.start) / (range.end - range.start)) * box;
    tip.style.left =
      Math.max(
        0,
        Math.min(
          box - tip.offsetWidth,
          px + tip.offsetWidth + 24 > box ? px - tip.offsetWidth - 10 : px + 16,
        ),
      ) + 'px';
  }
  function atEvent(e) {
    const r = $('plot').getBoundingClientRect();
    const value = range.start + ((e.clientX - r.left) / r.width) * (range.end - range.start);
    const i = bins.findIndex((b) => b.end > value);
    return i < 0 ? bins.length - 1 : i;
  }
  function zoom(factor, at = (range.start + range.end) / 2) {
    const n = Math.max(1, Math.floor((range.end - range.start) * factor));
    const first = Math.floor(at - n / 2);
    setRange(first, first + n);
  }
  function pan(dir) {
    const n = Math.max(1, Math.floor((range.end - range.start) * 0.65)) * dir;
    setRange(range.start + n, range.end + n);
  }
  $('zoomIn').onclick = () => zoom(0.5);
  $('zoomOut').onclick = () => zoom(2);
  $('panLeft').onclick = () => pan(-1);
  $('panRight').onclick = () => pan(1);
  $('reset').onclick = () => setRange(0, current().expected);
  const plot = $('plot');
  plot.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    plot.setPointerCapture(e.pointerId);
    drag = { from: atEvent(e), x: e.clientX };
    inspect(drag.from);
  };
  plot.onpointermove = (e) => {
    if (!e.isPrimary) return;
    const i = atEvent(e);
    if (drag) {
      const lo = Math.min(drag.from, i),
        hi = Math.max(drag.from, i);
      mark($('selection'), bins[lo].start, bins[hi].end);
      $('tip').hidden = true;
    } else if (e.pointerType !== 'touch') inspect(i);
  };
  plot.onpointerup = (e) => {
    if (!drag || !e.isPrimary) return;
    const i = atEvent(e),
      from = drag.from,
      dist = Math.abs(drag.x - e.clientX);
    clearHover();
    if (dist > 5 && from !== i)
      setRange(bins[Math.min(i, from)].start, bins[Math.max(i, from)].end);
    else if (e.pointerType === 'touch') inspect(i);
    else zoom(0.25, (bins[i].start + bins[i].end) / 2);
  };
  plot.onpointercancel = clearHover;
  plot.onpointerleave = (e) => {
    if (!drag && e.pointerType !== 'touch') clearHover();
  };
  plot.onblur = clearHover;
  plot.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') inspect(Math.max(0, activeBin - 1));
    else if (e.key === 'ArrowRight') inspect(Math.min(bins.length - 1, activeBin + 1));
    else if (e.key === 'Home') inspect(0);
    else if (e.key === 'End') inspect(bins.length - 1);
    else if (e.key === 'Enter') zoom(0.25, (bins[activeBin].start + bins[activeBin].end) / 2);
    else if (e.key === 'Escape') setRange(0, current().expected);
    else return;
    e.preventDefault();
  };
  new ResizeObserver(() => renderChart()).observe($('graph'));

  const tabs = all('[role="tab"]');
  function showTab(id) {
    tabs.forEach((t) => {
      const on = t.id === id;
      $(t.getAttribute('aria-controls')).hidden = !on;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
    });
  }
  tabs.forEach((t, i) => {
    t.onclick = () => showTab(t.id);
    t.onkeydown = (e) => {
      const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (dir) {
        e.preventDefault();
        const next = tabs[(i + dir + tabs.length) % tabs.length];
        next.focus();
        showTab(next.id);
      }
    };
  });
  function sortBursts() {
    ordered.sort((a, b) => (asc ? 1 : -1) * (a[sort] - b[sort]) || a.start - b.start);
    page = 0;
    renderBursts();
  }
  function seqRange(g, b) {
    const left = A.counter(g, b.start),
      right = A.counter(g, b.start + b.size - 1);
    return b.size === 1 ? String(left) : left + ' – ' + right + (left > right ? ' ↻' : '');
  }
  function renderBursts() {
    const g = current(),
      start = page * 6,
      total = ordered.length,
      ms = result.interval;
    const heading = (name, key) =>
      '<th ' +
      (key === 'start' ? 'class="when" ' : '') +
      'aria-sort="' +
      (sort === key ? (asc ? 'ascending' : 'descending') : 'none') +
      '"><button data-sort="' +
      key +
      '">' +
      name +
      icon(sort === key && asc ? 'up' : 'down', 13) +
      '</button></th>';
    const pages = Math.ceil(total / 6);
    const rows = ordered.slice(start, start + 6).map((gap, k) => {
      const when = ms === null ? '+' + fmt(gap.start) : timeMark(gap.start, ms);
      return (
        '<tr><td><code>' +
        seqRange(g, gap) +
        '</code><span class="mobile-est">' +
        (ms === null ? 'Offset ' : 'Est. start ') +
        when +
        '</span></td><td><div class="burst-value"><span>' +
        fmt(gap.size) +
        '</span><i style="width:' +
        Math.max(4, (65 * gap.size) / g.longest) +
        'px"></i></div></td>' +
        (ms === null ? '' : '<td>' + duration(msFor(gap.size, result)) + '</td>') +
        '<td class="when">' +
        when +
        '</td><td><button class="text-btn" data-gap="' +
        (start + k) +
        '" aria-label="Locate burst at offset ' +
        gap.start +
        '">' +
        icon('zoom') +
        'Locate</button></td></tr>'
      );
    });
    $('burstTable').innerHTML = !total
      ? '<p class="empty">' +
        (g.expected === 1
          ? 'A second distinct sequence number is needed.'
          : 'No missing numbers between the first and last observed positions.') +
        '</p>'
      : '<table><thead><tr><th>Missing sequence</th>' +
        heading('Lost', 'size') +
        (ms === null ? '' : '<th>Est. gap</th>') +
        heading(ms === null ? 'Offset' : 'Est. start', 'start') +
        '<th><span class="sr-only">Show on timeline</span></th></tr></thead><tbody>' +
        rows.join('') +
        '</tbody></table>';
    $('paging').innerHTML = !total
      ? ''
      : '<span>' +
        fmt(start + 1) +
        '–' +
        fmt(Math.min(start + 6, total)) +
        ' of ' +
        plural(total, 'burst') +
        '</span>' +
        '<div class="pagebuttons"><span>' +
        fmt(page + 1) +
        ' / ' +
        fmt(pages) +
        '</span><button id="prev" aria-label="Previous bursts"' +
        (page ? '' : ' disabled') +
        '>' +
        icon('left') +
        '</button><button id="next" aria-label="Next bursts"' +
        (page + 1 === pages ? ' disabled' : '') +
        '>' +
        icon('right') +
        '</button></div>';
    if (total) {
      $('prev').onclick = () => {
        page--;
        renderBursts();
        $(page ? 'prev' : 'next').focus({ preventScroll: true });
      };
      $('next').onclick = () => {
        page++;
        renderBursts();
        $(page + 1 === pages ? 'prev' : 'next').focus({ preventScroll: true });
      };
    }
    all('[data-sort]').forEach(
      (b) =>
        (b.onclick = () => {
          const k = b.dataset.sort;
          asc = sort === k ? !asc : k === 'start';
          sort = k;
          sortBursts();
          document.querySelector('[data-sort="' + k + '"]').focus({ preventScroll: true });
        }),
    );
    all('[data-gap]').forEach(
      (b) =>
        (b.onclick = () => {
          const hit = ordered[+b.dataset.gap],
            pad = Math.max(5, hit.size);
          const end = Math.min(g.expected, hit.start + hit.size + pad);
          setRange(Math.max(0, hit.start - pad), end);
          const j = bins.findIndex((bin) => bin.end > hit.start);
          if (j >= 0) {
            plot.focus({ preventScroll: true });
            inspect(j);
          }
          $('timeline').scrollIntoView({ block: 'center', behavior: 'auto' });
        }),
    );
  }
  function renderWindows() {
    $('windowResults').innerHTML =
      '<h3>Required · ' +
      rule.minimum +
      ' of ' +
      rule.width +
      ' packets</h3>' +
      '<table><thead><tr><th>Stream</th><th>Windows</th><th>Below minimum</th><th>Usable</th></tr></thead><tbody>' +
      result.streams
        .map((g, i) => {
          const t = A.windowTest(g, rule.width, rule.minimum);
          return (
            '<tr' +
            (i === selected ? ' class="active"' : '') +
            '><td>' +
            idFor(i) +
            ' · ' +
            esc(streamLabel(g)) +
            '</td>' +
            (t.total
              ? '<td>' +
                fmt(t.total) +
                '</td><td>' +
                fmt(t.failed) +
                '</td><td>' +
                esc(pct((t.usable * 100) / t.total)) +
                '</td>'
              : '<td colspan="3">Shorter than one window</td>') +
            '</tr>'
          );
        })
        .join('') +
      '</tbody></table>';
  }
  $('testForm').onsubmit = (e) => {
    e.preventDefault();
    const next = {
      width: $('widthInput').valueAsNumber,
      minimum: $('requiredInput').valueAsNumber,
    };
    try {
      A.windowTest(current(), next.width, next.minimum);
      rule = next;
      $('testError').hidden = true;
      renderWindows();
    } catch (err) {
      $('testError').textContent = err.message;
      $('testError').hidden = false;
    }
  };

  // Import an entire log transactionally. Bad rows never silently disappear.
  let pending = null,
    rawText = '',
    serial = 0;
  function resetInput(text) {
    serial++;
    pending = null;
    rawText = '';
    $('file').value = '';
    $('mapPanel').hidden = true;
    $('apply').disabled = true;
    $('dropName').textContent = 'Choose a file or drop it here';
    $('useFile').setAttribute('aria-pressed', String(!text));
    $('useText').setAttribute('aria-pressed', String(text));
    $('drop').hidden = text;
    $('pastePanel').hidden = !text;
    importAlert('');
  }
  $('useFile').onclick = () => {
    if ($('drop').hidden) resetInput(false);
  };
  $('useText').onclick = () => {
    if ($('pastePanel').hidden) resetInput(true);
    $('pasted').focus();
  };
  $('pasted').oninput = () => {
    pending = null;
    rawText = '';
    $('mapPanel').hidden = true;
    $('apply').disabled = true;
    importAlert('');
  };
  $('parseText').onclick = () => {
    rawText = $('pasted').value;
    if (!rawText.trim()) return importAlert('Paste rows with a header first.');
    $('dropName').textContent = 'Pasted log';
    parseFile();
  };
  $('cancelImport').onclick = () => $('importer').close();
  const importAlert = (message) => {
    $('importError').textContent = message;
    $('importError').hidden = !message;
  };
  function loadFields(table, cfg) {
    for (const [id, defaultLabel] of [
      ['seq', 'Choose column'],
      ['stream', 'One stream'],
      ['session', 'One session'],
    ]) {
      $(id).replaceChildren(
        new Option(defaultLabel, '-1'),
        ...table.headers.map((h, i) => new Option(h, String(i))),
      );
      $(id).value = String(cfg[id] ?? -1);
    }
    $('bits').value = String(cfg.bits || 0);
    $('interval').value = cfg.interval ?? '';
    const cells = (xs, tag) =>
      xs.map((x) => '<' + tag + '>' + esc(x.slice(0, 100)) + '</' + tag + '>').join('');
    $('preview').innerHTML =
      '<p class="tiny">' +
      fmt(table.records.length) +
      ' rows · First ' +
      Math.min(3, table.records.length) +
      ' shown</p>' +
      '<table><thead><tr>' +
      cells(table.headers, 'th') +
      '</tr></thead><tbody>' +
      table.records
        .slice(0, 3)
        .map((row) => '<tr>' + cells(row, 'td') + '</tr>')
        .join('') +
      '</tbody></table>';
    $('mapPanel').hidden = false;
    $('apply').disabled = false;
  }
  function openImport(edit = false) {
    resetInput(false);
    $('pasted').value = '';
    $('sep').value = 'auto';
    $('fileArea').hidden = edit;
    $('importTitle').textContent = edit ? 'Analysis settings' : 'Import a log';
    if (edit) {
      pending = source;
      loadFields(source.table, source.cfg);
    }
    modal('importer');
  }
  function parseFile() {
    if (!rawText) return;
    importAlert('');
    try {
      const sep = $('sep').value;
      const table = A.parseCSV(rawText, sep === 'tab' ? '\t' : sep);
      pending = { table, example: null, title: $('dropName').textContent };
      loadFields(table, A.guess(table.headers));
    } catch (err) {
      pending = null;
      $('mapPanel').hidden = true;
      $('apply').disabled = true;
      importAlert(err.message);
    }
  }
  async function getFile(file) {
    if (!file) return;
    const id = ++serial;
    pending = null;
    rawText = '';
    $('apply').disabled = true;
    $('mapPanel').hidden = true;
    $('dropName').textContent = file.name;
    importAlert('');
    if (!file.size || file.size > A.LIMITS.bytes)
      return importAlert('Choose a nonempty file up to 16 MiB.');
    try {
      const bytes = await file.arrayBuffer();
      if (id !== serial) return;
      rawText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!rawText.trim()) return importAlert('The file is empty.');
      parseFile();
    } catch {
      importAlert('Unable to read this log. Save it as UTF-8 text and try again.');
    }
  }
  $('importBtn').onclick = () => openImport();
  $('settingsBtn').onclick = () => openImport(true);
  $('drop').onclick = () => {
    $('file').value = '';
    $('file').click();
  };
  $('file').onchange = (e) => getFile(e.target.files[0]);
  $('sep').onchange = parseFile;
  $('drop').ondragover = (e) => {
    e.preventDefault();
    $('drop').classList.add('drag');
  };
  $('drop').ondragleave = () => $('drop').classList.remove('drag');
  $('drop').ondrop = (e) => {
    e.preventDefault();
    $('drop').classList.remove('drag');
    if (e.dataTransfer.files.length !== 1) {
      resetInput(false);
      importAlert('Choose one log at a time.');
      return;
    }
    getFile(e.dataTransfer.files[0]);
  };
  $('importer').onclose = () => {
    serial++;
    rawText = '';
    pending = null;
    $('file').value = '';
    $('preview').replaceChildren();
    $('pasted').value = '';
    $('dropName').textContent = 'Choose a file or drop it here';
    for (const id of ['seq', 'stream', 'session']) $(id).replaceChildren();
  };
  $('apply').onclick = () => {
    if (!pending) return;
    if (!$('interval').reportValidity()) return;
    const cfg = {
      seq: +$('seq').value,
      stream: +$('stream').value,
      session: +$('session').value,
      bits: +$('bits').value,
      interval: $('interval').value === '' ? null : $('interval').valueAsNumber,
    };
    try {
      setLog(pending, cfg);
      $('importer').close();
      say('Log analyzed · Window rule set to 8 of 10');
    } catch (err) {
      importAlert(err.message);
    }
  };

  // Reports intentionally contain only computed values, anonymous IDs and fixed text.
  function report() {
    const g = current(),
      ms = result.interval;
    const title = source.example === null ? 'Imported log' : 'Synthetic example';
    const rows = result.streams
      .map((s, i) => {
        const t = A.windowTest(s, rule.width, rule.minimum);
        return (
          '<tr><td>' +
          idFor(i) +
          (s.warnings.length ? ' *' : '') +
          '</td><td>' +
          fmt(s.received) +
          '</td><td>' +
          fmt(s.expected) +
          '</td><td>' +
          fmt(s.missing) +
          '</td><td>' +
          esc(pct(s.loss)) +
          '</td><td>' +
          fmt(s.gaps.length) +
          '</td><td>' +
          fmt(s.longest) +
          '</td><td>' +
          fmt(s.duplicates) +
          '</td><td>' +
          fmt(s.late) +
          '</td><td>' +
          (t.total ? fmt(t.failed) + ' / ' + fmt(t.total) : '—') +
          '</td></tr>'
        );
      })
      .join('');
    const warnings = result.streams
      .map((s, i) =>
        s.warnings.length ? '<p>* ' + idFor(i) + ' · ' + esc(s.warnings.join(' ')) + '</p>' : '',
      )
      .join('');
    const largest = [...g.gaps].sort((a, b) => b.size - a.size || a.start - b.start).slice(0, 10);
    return (
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Packet loss report · ' +
      idFor(selected) +
      '</title><style>body{margin:32px auto;max-width:1020px;padding:0 20px;color:#162e35;font:14px/1.45 Arial,sans-serif}' +
      'h1,h2,p{margin:8px 0}h2{font-size:18px;margin-top:23px}strong{color:#00695d}p{color:#466067}svg{width:100%;max-height:200px}table{font-size:13px;width:100%;border-collapse:collapse;text-align:right}th,td{border-bottom:1px solid #dae5e5;padding:7px 6px}th:first-child,td:first-child{text-align:left}tr,figure{break-inside:avoid}figure{margin:8px 0}div{overflow:auto}small{display:block;margin-top:15px}@media print{body{margin:0;font-size:10pt;padding:0}div{overflow:visible}table{font-size:9pt}th,td{padding:4px}h2{break-after:avoid}svg{max-height:150px}}</style></head><body>' +
      '<strong>PACKET LOSS ANALYZER / 1.0</strong><h1>Packet loss report</h1><p>' +
      title +
      ' · ' +
      fmt(result.rows) +
      ' arrivals · ' +
      (result.bits ? result.bits + '-bit counter' : 'No wrap') +
      ' · ' +
      (ms === null ? 'No timing supplied' : duration(ms) + ' nominal interval') +
      '</p>' +
      '<h2>Stream comparison</h2><div><table><thead><tr><th>ID</th><th>Unique</th><th>Expected</th><th>Lost</th><th>Loss</th><th>Bursts</th><th>Max lost in a row</th><th>Duplicates</th><th>Late</th><th>Below rule / windows</th></tr></thead><tbody>' +
      rows +
      '</tbody></table></div>' +
      warnings +
      '<p>Windows advance one position. Each requires ' +
      rule.minimum +
      ' of ' +
      rule.width +
      ' packets. A dash means insufficient data.</p>' +
      '<figure><h2>' +
      idFor(selected) +
      ' · Loss timeline</h2><p>Missing packets per bin · ' +
      (ms === null ? 'Packet offsets' : 'Estimated elapsed time') +
      '</p>' +
      chartSVG(g, A.histogram(g, 0, g.expected, 90), 940, 190, ms) +
      '</figure>' +
      '<h2>' +
      idFor(selected) +
      ' · Largest bursts (' +
      largest.length +
      ' of ' +
      fmt(g.gaps.length) +
      ')</h2>' +
      (largest.length
        ? '<table><thead><tr><th>Offset</th><th>Missing sequence range</th><th>Lost</th><th>Est. duration</th></tr></thead><tbody>' +
          largest
            .map(
              (b) =>
                '<tr><td>' +
                fmt(b.start) +
                '</td><td>' +
                seqRange(g, b) +
                '</td><td>' +
                fmt(b.size) +
                '</td><td>' +
                duration(msFor(b.size, result)) +
                '</td></tr>',
            )
            .join('') +
          '</tbody></table>'
        : '<p>No internal gaps observed.</p>') +
      '<small>Loss = missing / expected within the observed sequence span. Duplicate counters count once. Late arrivals fill gaps. The model assumes unit steps and a separate stream for each session. Wrap mode requires displacements smaller than half a counter cycle. No loss can be inferred outside the observed range. Durations reflect missing slots at a fixed rate. They do not measure wall-clock downtime.</small></body></html>'
    );
  }
  function save(name, text, type = 'text/csv') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  $('template').onclick = $('getCSV').onclick = () =>
    save(
      'sequence-template.csv',
      'stream,session,sequence\r\nProbe A,1,101\r\nProbe A,1,103\r\nProbe A,1,104\r\n',
    );
  all('[data-save]').forEach(
    (b) =>
      (b.onclick = () => {
        const what = b.dataset.save;
        if (what === 'sample') save('sample.csv', PacketExamples.make(source.example).text);
        else if (what === 'report') save('packet-loss-report.html', report(), 'text/html');
        else save('packet-loss-' + what + '.csv', A.csv(result, rule, what === 'gaps'));
        $('exporter').close();
        if (what === 'report') say('Open the downloaded report to print or save as PDF.');
      }),
  );
  example(0);
})();
