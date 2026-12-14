/**
 * Logo (D-54): Kaptan arması kalkanı + "Captain's Challenge:" / "ShipMaze" yazısı. Tamamen SVG (lisans riski yok).
 */

/**
 * D-54: "Kaptan arması" — altın kenarlı kalkan; üstte kaptan şapkası, altta köşeli labirent ve çıkışa giden tekne.
 * 200×200 kutuda çizilir (0..200). Tamamen SVG, Azaleasan'a ait.
 */
export function shieldSVG(id = 'sh'): string {
  return `<defs>
      <linearGradient id="${id}-navy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14465f"/><stop offset="1" stop-color="#071c29"/></linearGradient>
      <linearGradient id="${id}-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".5" stop-color="#d8a843"/><stop offset="1" stop-color="#8f6118"/></linearGradient>
    </defs>
    <path d="M100 6 L182 33 V96 C182 148 147 180 100 196 C53 180 18 148 18 96 V33Z" fill="url(#${id}-gold)"/>
    <path d="M100 17 L171 40 V96 C171 141 141 169 100 184 C59 169 29 141 29 96 V40Z" fill="url(#${id}-navy)"/>
    <path d="M56 66 C69 46 131 46 144 66 L137 77 C121 66 79 66 63 77Z" fill="#f4f4f0"/>
    <path d="M61 77 C80 88 120 88 139 77 L135 88 C116 98 84 98 65 88Z" fill="#1c1e22"/>
    <circle cx="100" cy="63" r="6.5" fill="url(#${id}-gold)"/>
    <g fill="none" stroke="#9fe3e6" stroke-width="4.5" stroke-linecap="round">
      <path d="M54 106h42M110 106h36M54 106v30M146 106v18M74 120h52M74 120v26M126 120v26M54 154h54M92 136v18M108 136h18"/>
    </g>
    <path d="M70 146 C80 152 96 161 110 159" stroke="#fff" stroke-width="2.2" stroke-dasharray="3 4" fill="none"/>
    <g transform="translate(120 159) rotate(90)"><path d="M0 -11 C4.5 -4 5.5 4 3.3 9 L-3.3 9 C-5.5 4 -4.5 -4 0 -11Z" fill="#fff"/></g>`;
}

/** Küçük rozet (menü başlığı): viewBox -104..104 içinde kalkan. */
export function badgeSVG(): string {
  return `<g transform="translate(-100 -100)">${shieldSVG('bd')}</g>`;
}

/** Büyük logo (ilk açılış): kalkan + "Captain's Challenge:" + "ShipMaze". */
export function logoSVG(cls = 'logo'): string {
  return `<svg class="${cls}" viewBox="0 0 360 300" role="img" aria-label="Captain's Challenge: ShipMaze">
    <defs><filter id="lg-sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#000" flood-opacity=".45"/></filter></defs>
    <g transform="translate(110 4) scale(.7)" filter="url(#lg-sh)">${shieldSVG('lg')}</g>
    <text x="180" y="186" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="22" fill="#f3e4b8">Captain's Challenge:</text>
    <text x="180" y="238" text-anchor="middle" font-family="'Arial Black', 'Trebuchet MS', system-ui, sans-serif" font-weight="900" font-size="50" fill="#ffd166" stroke="#5a3a0a" stroke-width="1.5" paint-order="stroke" filter="url(#lg-sh)">ShipMaze</text>
  </svg>`;
}
