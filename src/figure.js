/* Static, accessible README chart, generated from the same example as the app. */
'use strict';
const A = require('./analyzer.js');
const { make } = require('./examples.js');

module.exports = function figure() {
  const table = A.parseCSV(make(1).text);
  const streams = A.analyze(table, A.guess(table.headers)).streams;
  const lines = streams.map((g, i) => {
    const start = 119 + i * 71;
    const bars = A.histogram(g, 0, g.expected, 100).map((b, k) => {
      const color = b.missing === 0 ? '#30ad97' : b.missing === 1 ? '#ffd077' : '#ff855a';
      const height = b.missing === 0 ? 12 : b.missing === 1 ? 23 : 36;
      return (
        '<rect x="' +
        (206 + 8.15 * k).toFixed(2) +
        '" y="' +
        (start - height) +
        '" width="6.15" height="' +
        height +
        '" rx="1.4" fill="' +
        color +
        '"/>'
      );
    });
    return [
      '<text x="34" y="' +
        (start - 9) +
        '" font-weight="bold" font-size="19">' +
        g.device +
        '</text>',
      '<text x="34" y="' +
        (start + 12) +
        '" font-size="14" fill="#b9d4d6">' +
        g.gaps.length +
        ' × ' +
        g.longest +
        ' missing</text>',
      ...bars,
    ].join('\n');
  });
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1056 282" width="1056" height="282" role="img" aria-labelledby="title desc">',
    '<title id="title">Two streams with one percent packet loss</title>',
    '<desc id="desc">Ten isolated losses appear in ten different bins. One consecutive burst fills a single bin. Both streams have 990 received packets out of 1,000 expected.</desc>',
    '<rect width="1056" height="282" rx="18" fill="#10292f"/>',
    '<g font-family="Arial, Helvetica, sans-serif" fill="#f4fcfc">',
    '<text x="34" y="46" font-size="27" font-weight="bold">Two streams with 1% packet loss</text>',
    '<text x="1020" text-anchor="end" y="44" font-size="17" fill="#b9d4d6">990 of 1,000 received in each stream</text>',
    '<path d="M34 68H1022M34 221H1022" stroke="#305158"/>',
    ...lines,
    '<g font-size="16" fill="#d9ebeb">',
    '<text x="34" y="258">Each bar represents 10 expected packets</text>',
    '<rect x="478" y="246" width="12" height="12" rx="2" fill="#30ad97"/><text x="500" y="258">All received</text>',
    '<rect x="663" y="246" width="12" height="12" rx="2" fill="#ffd077"/><text x="685" y="258">1 missing</text>',
    '<rect x="843" y="246" width="12" height="12" rx="2" fill="#ff855a"/><text x="865" y="258">10 missing</text>',
    '</g></g></svg>',
    '',
  ].join('\n');
};
