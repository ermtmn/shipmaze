/**
 * Logo: pirinç dümen çemberi içinde dairesel bir deniz labirenti, ortasından çıkan beyaz gemi;
 * altında kurdele üzerinde "CAPTAIN'S CHALLENGE" ve büyük "SHIPMAZE" yazısı. Tamamen SVG (lisans riski yok).
 */

/** Dairesel labirent duvarları: halkalar (boşluklu) + kısa radyal duvarlar, deterministik. */
function mazePaths(cx: number, cy: number, r0: number, rings: number, gap: number): string {
  let d = '';
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pt = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  for (let i = 0; i < rings; i++) {
    const r = r0 + i * gap;
    const openings = 1 + (i % 2);
    const start = rnd() * Math.PI * 2;
    const segs = openings;
    for (let s = 0; s < segs; s++) {
      const a0 = start + (s / segs) * Math.PI * 2 + 0.38;
      const a1 = start + ((s + 1) / segs) * Math.PI * 2 - 0.0;
      d += `M${pt(r, a0)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(r, a1)} `;
    }
    if (i < rings - 1) {
      const walls = 3 + i * 2;
      for (let w = 0; w < walls; w++) {
        const a = start + (w / walls) * Math.PI * 2 + rnd() * 0.4 + 0.6;
        d += `M${pt(r, a)} L${pt(r + gap, a)} `;
      }
    }
  }
  return d;
}

/** Yalnızca rozet (dümen + labirent + gemi), viewBox -100..100. Uygulama ikonunda da kullanılır. */
export function badgeSVG(): string {
  const spokes = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const c = Math.cos(a), s = Math.sin(a);
    return `<line x1="${(c * 78).toFixed(1)}" y1="${(s * 78).toFixed(1)}" x2="${(c * 94).toFixed(1)}" y2="${(s * 94).toFixed(1)}" stroke="#7a4a22" stroke-width="9" stroke-linecap="round"/>
      <ellipse cx="${(c * 97).toFixed(1)}" cy="${(s * 97).toFixed(1)}" rx="8" ry="5.4" transform="rotate(${i * 45} ${(c * 97).toFixed(1)} ${(s * 97).toFixed(1)})" fill="#9a5f2c" stroke="#4d2c10" stroke-width="1.5"/>`;
  }).join('');
  return `
    <defs>
      <radialGradient id="lg-sea" cx="45%" cy="35%" r="75%"><stop offset="0" stop-color="#3fb6c8"/><stop offset=".55" stop-color="#11607a"/><stop offset="1" stop-color="#062a3c"/></radialGradient>
      <linearGradient id="lg-brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".45" stop-color="#d9a441"/><stop offset="1" stop-color="#7d5418"/></linearGradient>
      <linearGradient id="lg-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a2632c"/><stop offset="1" stop-color="#5c3414"/></linearGradient>
    </defs>
    ${spokes}
    <circle r="80" fill="url(#lg-wood)" stroke="#3c220c" stroke-width="2"/>
    <circle r="72" fill="url(#lg-sea)" stroke="url(#lg-brass)" stroke-width="5"/>
    <circle r="80" fill="none" stroke="url(#lg-brass)" stroke-width="3.5"/>
    <path d="${mazePaths(0, 0, 18, 5, 11)}" fill="none" stroke="#e8fbff" stroke-opacity=".9" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M-62 30 C-40 22 -20 38 0 30 C20 22 40 38 62 30" fill="none" stroke="#bff4ff" stroke-opacity=".35" stroke-width="2"/>
    <g transform="rotate(-28)">
      <path d="M0 -16 C6 -9 6.5 -2 6 10 L-6 10 C-6.5 -2 -6 -9 0 -16Z" fill="#fbfdff" stroke="#0d2b3a" stroke-width="1.6"/>
      <rect x="-3" y="-3" width="6" height="6" rx="1" fill="#1d3f50"/>
      <path d="M-4 10 L4 10 L0 28Z" fill="#ffffff" fill-opacity=".35"/>
    </g>`;
}

/** Tam logo (rozet + kurdele + yazı). */
export function logoSVG(cls = 'logo'): string {
  return `<svg class="${cls}" viewBox="0 0 360 300" role="img" aria-label="Captain's Challenge: ShipMaze">
    <defs>
      <linearGradient id="lg-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".5" stop-color="#ffcf4d"/><stop offset="1" stop-color="#c98a17"/></linearGradient>
      <linearGradient id="lg-ribbon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8433b"/><stop offset="1" stop-color="#8e1f1c"/></linearGradient>
      <filter id="lg-sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#000" flood-opacity=".45"/></filter>
    </defs>
    <g transform="translate(180 108) scale(.98)" filter="url(#lg-sh)">${badgeSVG()}</g>
    <g filter="url(#lg-sh)">
      <path d="M44 200 L78 200 L78 232 L44 232 L58 216Z" fill="#7a1715"/>
      <path d="M316 200 L282 200 L282 232 L316 232 L302 216Z" fill="#7a1715"/>
      <path d="M78 222 L78 232 L90 222Z M282 222 L282 232 L270 222Z" fill="#3d0b0a"/>
      <path d="M70 186 Q180 178 290 186 L290 222 Q180 214 70 222Z" fill="url(#lg-ribbon)" stroke="#5a1210" stroke-width="2"/>
      <text x="180" y="209" text-anchor="middle" textLength="196" lengthAdjust="spacingAndGlyphs" font-family="Georgia, 'Times New Roman', serif" font-size="15" font-weight="700" fill="#fff4d6">CAPTAIN'S CHALLENGE</text>
      <text x="180" y="284" text-anchor="middle" textLength="300" lengthAdjust="spacingAndGlyphs" font-family="'Arial Black', 'Trebuchet MS', system-ui, sans-serif" font-size="56" font-weight="900" fill="url(#lg-gold)" stroke="#3a2306" stroke-width="3" paint-order="stroke">SHIPMAZE</text>
    </g>
  </svg>`;
}
