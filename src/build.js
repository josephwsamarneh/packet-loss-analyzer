/* Rebuild with "node src/build.js". Node 18+ and no external packages. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { make } = require('./examples.js');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const write = (name, data) => fs.writeFileSync(path.join(__dirname, '..', name), data);
const assemble = () =>
  read('layout.html').replace(/@@([a-z.]+)@@/g, (_, file) => read(file).trimEnd());
if (require.main === module) {
  write('Packet-Loss-Analyzer.html', assemble());
  write('example.csv', make(0).text);
  write('equal-loss.svg', require('./figure.js')());
}
module.exports = assemble;
