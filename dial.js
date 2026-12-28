// The drawing: a blade on the stone in front of a true protractor scale.
const W = 380, H = 232, X = 26, Y = 200, R = 306, MAX = 40;
const f = (n) => n.toFixed(1);

export class Dial {
  constructor(svg) { this.svg = svg; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); this.key = ''; }

  /** side 'B' is drawn mirrored; band is [from, to] or null; angle null hides the blade. */
  draw({ angle, side, band }) {
    const dir = side === 'B' ? -1 : 1, key = `${dir}|${band}`;
    if (key !== this.key) { this.key = key; this.scale(dir, band); }
    const blade = this.svg.querySelector('.blade');
    blade.style.display = angle === null ? 'none' : '';
    if (angle === null) return;
    const shown = Math.min(MAX + 3, Math.max(0, angle));
    blade.setAttribute('transform', `translate(${dir > 0 ? X : W - X} ${Y}) scale(${dir} 1) rotate(${-shown})`);
  }

  scale(dir, band) {
    const at = (a, r) => { const w = (a * Math.PI) / 180; return [(dir > 0 ? X : W - X) + dir * r * Math.cos(w), Y - r * Math.sin(w)]; };
    const p = (a, r) => at(a, r).map(f).join(' ');
    let marks = '', text = '';
    for (let a = 0; a <= MAX; a++) {
      const major = a % 5 === 0;
      marks += `M${p(a, R)}L${p(a, R + (major ? 13 : 7))}`;
      if (major && a) { const [x, y] = at(a, R + 25); text += `<text x="${f(x)}" y="${f(y + 4)}">${a}</text>`; }
    }
    const sweep = dir > 0 ? [0, 1] : [1, 0];
    const zone = band ? `<path class="band" d="M${p(band[0], 60)}L${p(band[0], R)}A${R} ${R} 0 0 ${sweep[0]} ${p(band[1], R)}L${p(band[1], 60)}A60 60 0 0 ${sweep[1]} ${p(band[0], 60)}Z"/>` : '';
    this.svg.innerHTML = `${zone}<path class="marks" d="${marks}"/><g class="numbers">${text}</g>
      <g class="blade"><path class="needle" d="M238 0H${R - 3}"/>
        <path class="steel" d="M0 0 L222 -6.4 Q232 -6.4 232 0 Q232 6.4 222 6.4 Z"/>
        <path class="bevel" d="M0 0 L26 -0.8 L26 0.8 Z"/>
        <g transform="translate(168 -5) rotate(-1.6)"><rect class="sensor" x="0" y="-15" width="46" height="15" rx="3"/><circle class="light" cx="8" cy="-7.5" r="2"/></g></g>
      <rect x="-1000" y="${Y}" width="${W + 2000}" height="${H - Y}" class="stone"/>`;
  }
}

/**
 * The report's picture of balance: the edge seen from the tip, spine up. Each face is
 * coloured as far as its share of time on target, so an uneven edge is seen at once.
 */
export function edgePicture(a, b) {
  const most = Math.max(a, b, 1e-6), len = 118;
  const face = (dir, v) => { const k = (v / most) * len, w = 0.27; return `<path class="done" d="M${f(150 + dir * 3)} ${f(150 - 3)}L${f(150 + dir * (3 + k * w))} ${f(147 - k * 0.96)}"/>`; };
  return `<svg class="edge" viewBox="0 0 300 160" role="img" aria-label="Edge from the front, left and right coloured by time on target"><path class="steel" d="M150 150L116 28V10H184V28Z"/>${face(-1, a)}${face(1, b)}</svg>`;
}
