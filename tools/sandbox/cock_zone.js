// the pass point: a box in the air on the racing line behind the resting rider
function drawZone(z) {
  const rgb = z.col.join(','), n = 4, lo = 0.75, hi = 1.75, fill = 'rgba(' + rgb + ',.13)', edge = 'rgba(' + rgb + ',.9)';
  const at = (i, h, lift) => pos3(z.s0 + (z.s1 - z.s0) * i / n, h, lift);
  for (let i = 0; i < n; i++) {
    poly3([at(i, z.h0, 0.03), at(i + 1, z.h0, 0.03), at(i + 1, z.h1, 0.03), at(i, z.h1, 0.03)], 'rgba(' + rgb + ',.22)');
    poly3([at(i, z.h0, lo), at(i + 1, z.h0, lo), at(i + 1, z.h0, hi), at(i, z.h0, hi)], fill);
    poly3([at(i, z.h1, lo), at(i + 1, z.h1, lo), at(i + 1, z.h1, hi), at(i, z.h1, hi)], fill);
    poly3([at(i, z.h0, hi), at(i + 1, z.h0, hi), at(i + 1, z.h1, hi), at(i, z.h1, hi)], fill);
    for (const h of [z.h0, z.h1]) for (const l of [lo, hi]) line3(at(i, h, l), at(i + 1, h, l), 0.035, edge);
  }
  for (const i of [0, n]) { poly3([at(i, z.h0, lo), at(i, z.h1, lo), at(i, z.h1, hi), at(i, z.h0, hi)], fill); line3(at(i, z.h0, lo), at(i, z.h1, lo), 0.035, edge); line3(at(i, z.h1, lo), at(i, z.h1, hi), 0.035, edge); line3(at(i, z.h1, hi), at(i, z.h0, hi), 0.035, edge); line3(at(i, z.h0, hi), at(i, z.h0, lo), 0.035, edge); }
}

