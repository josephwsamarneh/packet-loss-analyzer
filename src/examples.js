/* Deterministic synthetic arrival logs. No recordings or hardware are needed. */
const PacketExamples = (() => {
  'use strict';
  const names = ['Field sensor trial', 'Equal loss, different gaps', 'Counter rollover'];
  function make(index) {
    const rows = ['stream,sequence'];
    function emit(name, first, size, bursts, repeats = [], swapped = [], wrap = 0) {
      const missing = new Set();
      for (const [at, count] of bursts) for (let i = 0; i < count; i++) missing.add(i + at);
      const seq = (n) => (wrap ? (first + n) % wrap : first + n);
      for (let i = 0; i < size; i++) {
        if (missing.has(i)) continue;
        if (swapped.includes(i) && !missing.has(i + 1) && i < size - 1) {
          rows.push(name + ',' + seq(i + 1), name + ',' + seq(i));
          i++;
        } else {
          rows.push(name + ',' + seq(i));
          if (repeats.includes(i)) rows.push(name + ',' + seq(i));
        }
      }
    }
    let bits = 0,
      interval = 100;
    if (index === 0) {
      emit(
        'Orchard',
        12000,
        6000,
        [
          [102, 2],
          [213, 1],
          [350, 3],
          [419, 1],
          [675, 2],
          [750, 5],
          [828, 9],
          [917, 4],
          [965, 2],
          [1024, 1],
          [1218, 3],
          [1540, 1],
          [1599, 2],
          [1802, 2],
          [1910, 4],
          [2010, 10],
          [2085, 3],
          [2168, 1],
          [2376, 2],
          [2508, 1],
          [2798, 1],
          [2942, 2],
          [3188, 2],
          [3253, 4],
          [3311, 10],
          [3414, 23],
          [3519, 7],
          [3618, 3],
          [3873, 1],
          [4138, 4],
          [4325, 2],
          [4456, 1],
          [4623, 2],
          [4882, 5],
          [5017, 12],
          [5081, 4],
          [5274, 2],
          [5369, 1],
          [5592, 3],
          [5748, 2],
          [5884, 1],
        ],
        [188, 1267, 2344, 4890],
        [392, 804, 1534, 4001, 5341],
      );
      emit(
        'Greenhouse',
        42000,
        6000,
        [
          [127, 1],
          [398, 2],
          [569, 1],
          [1125, 2],
          [1467, 4],
          [1713, 1],
          [2138, 1],
          [2502, 3],
          [2599, 1],
          [2898, 1],
          [3787, 2],
          [4201, 1],
          [4530, 3],
          [4852, 1],
          [5598, 2],
        ],
        [5, 1983, 2000],
        [20, 642],
      );
      emit(
        'Pump station',
        900,
        6000,
        [
          [78, 1],
          [189, 2],
          [1394, 5],
          [1478, 4],
          [1744, 2],
          [1911, 1],
          [2441, 3],
          [2533, 8],
          [2643, 14],
          [2767, 4],
          [3057, 1],
          [3391, 1],
          [4448, 1],
          [4618, 2],
          [4865, 4],
          [4980, 7],
          [5103, 2],
          [5213, 1],
          [5609, 1],
          [5798, 2],
        ],
        [],
        [765, 1250, 4567],
      );
    } else if (index === 1) {
      emit(
        'Scattered',
        0,
        1000,
        Array.from({ length: 10 }, (_, n) => [50 + 100 * n, 1]),
      );
      emit('Consecutive', 0, 1000, [[500, 10]]);
      interval = 25;
    } else {
      bits = 8;
      interval = 200;
      emit(
        'Meter A',
        205,
        680,
        [
          [20, 1],
          [49, 6],
          [117, 1],
          [212, 2],
          [370, 3],
          [490, 1],
          [562, 4],
          [605, 1],
        ],
        [77, 300],
        [14, 306],
        256,
      );
      emit(
        'Meter B',
        160,
        680,
        [
          [72, 2],
          [123, 7],
          [309, 2],
          [434, 1],
          [501, 2],
        ],
        [20, 540],
        [214, 351],
        256,
      );
    }
    return { text: rows.join('\n') + '\n', bits, interval, title: names[index] };
  }
  return { names, make };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PacketExamples;
