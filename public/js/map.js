import { esc, capHex } from './utils.js';

/**
 * Stylized interactive SVG map of Greater Monrovia showing the Atlantic coast,
 * Mesurado River, Bushrod Island, Sinkor, Congo Town, and Paynesville corridor.
 */
export function renderMonroviaMap(stations = [], { selectedId = null, dark = false } = {}) {
  const ocean = dark ? '#082E38' : '#CFE6EE';
  const land = dark ? '#143F32' : '#EEF2EA';
  const park = dark ? '#19523F' : '#DCE7DA';
  const road = dark ? 'rgba(255,255,255,0.22)' : '#FFFFFF';
  const river = dark ? '#0B3E4C' : '#BBDCE7';
  const labelColor = dark ? 'rgba(255,255,255,0.52)' : '#5F7368';

  const pins = stations.map((s) => {
    const cx = (Number(s.map_x || 50) / 100) * 600;
    const cy = (Number(s.map_y || 50) / 100) * 380;
    const color = capHex(s.fill_percent, s.status);
    const isSel = Number(selectedId) === Number(s.id);
    const shortName = s.name.split(' ')[0];

    return `
      <g class="map-pin ${isSel ? 'is-selected' : ''}" data-station-id="${s.id}" role="button" tabindex="0" aria-label="${esc(s.name)} (${s.status})">
        <title>${esc(s.name)} — ${s.fill_percent}% full (${esc(s.status)})</title>
        <circle class="pin-pulse" cx="${cx}" cy="${cy}" r="${isSel ? 20 : 14}" fill="${color}" opacity="${isSel ? 0.34 : 0.18}" />
        <circle class="pin-core" cx="${cx}" cy="${cy}" r="${isSel ? 10 : 8}" fill="${color}" stroke="#FFFFFF" stroke-width="${isSel ? 3 : 2}" />
        <text x="${cx}" y="${cy + 21}" text-anchor="middle" font-size="9.5" font-weight="700"
          fill="${dark ? '#FFFFFF' : '#15221B'}" stroke="${dark ? '#072E22' : '#FFFFFF'}" stroke-width="2.5" paint-order="stroke">${esc(shortName)}</text>
      </g>
    `;
  }).join('');

  return `
    <div class="mcc-map-wrap">
      <svg class="mcc-map-svg" viewBox="0 0 600 380" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Interactive map of Monrovia waste stations">
        <!-- Atlantic Ocean -->
        <rect width="600" height="380" fill="${ocean}" />

        <!-- Subtle coastal grid lines -->
        <g stroke="${dark ? 'rgba(255,255,255,0.05)' : 'rgba(11,79,58,0.05)'}" stroke-width="1">
          <line x1="0" y1="95" x2="600" y2="95" />
          <line x1="0" y1="190" x2="600" y2="190" />
          <line x1="0" y1="285" x2="600" y2="285" />
          <line x1="150" y1="0" x2="150" y2="380" />
          <line x1="300" y1="0" x2="300" y2="380" />
          <line x1="450" y1="0" x2="450" y2="380" />
        </g>

        <!-- Main Peninsula & Mainland (Monrovia, Sinkor, Congo Town, Paynesville) -->
        <path d="M 118 205
                 Q 135 162 182 152
                 Q 240 135 280 96
                 Q 315 55 335 0
                 L 600 0 L 600 380 L 470 380
                 Q 435 318 392 288
                 Q 328 248 250 245
                 Q 160 238 118 205 Z" fill="${land}" />

        <!-- Bushrod Island -->
        <path d="M 185 138
                 Q 188 86 210 38
                 Q 225 12 246 0
                 L 310 0
                 Q 296 58 282 95
                 Q 262 132 214 146 Z" fill="${land}" />

        <!-- Mesurado River & Stockton Creek -->
        <path d="M 178 154 Q 250 142 292 108 Q 332 76 376 112 Q 430 154 510 138"
              fill="none" stroke="${river}" stroke-width="14" stroke-linecap="round" />

        <!-- Green belt / wetland patches -->
        <ellipse cx="445" cy="185" rx="54" ry="26" fill="${park}" opacity="0.7" />
        <ellipse cx="520" cy="120" rx="45" ry="28" fill="${park}" opacity="0.65" />

        <!-- Major Roads (Tubman Blvd, Somalia Dr, UN Drive) -->
        <g fill="none" stroke="${road}" stroke-width="3.2" stroke-linecap="round" opacity="0.85">
          <!-- UN Drive / Cape Montserrado -->
          <path d="M 134 202 Q 178 182 228 188" />
          <!-- Tubman Blvd (Sinkor -> Congo Town -> Paynesville) -->
          <path d="M 228 188 Q 305 215 390 250 Q 438 238 468 206" />
          <!-- Somalia Drive -->
          <path d="M 222 142 Q 268 114 335 122 Q 405 148 468 206" stroke-width="2.6" />
          <!-- Red Light -> Whein Town Corridor -->
          <path d="M 468 206 L 515 152" stroke-width="2.4" stroke-dasharray="5 4" />
        </g>

        <!-- District Labels -->
        <g font-size="9" font-weight="700" letter-spacing="0.09em" fill="${labelColor}" text-transform="uppercase">
          <text x="200" y="34">BUSHROD</text>
          <text x="200" y="45">ISLAND</text>
          <text x="150" y="180">CENTRAL</text>
          <text x="275" y="232">SINKOR</text>
          <text x="366" y="274">CONGO TOWN</text>
          <text x="454" y="246">PAYNESVILLE</text>
          <text x="34" y="328" font-style="italic" opacity="0.72" font-size="10">ATLANTIC OCEAN</text>
        </g>

        <!-- Station Pins -->
        ${pins}
      </svg>
    </div>
  `;
}

export function bindMapClicks(container, onSelect) {
  container.querySelectorAll('.map-pin').forEach((pin) => {
    const id = Number(pin.dataset.stationId);
    pin.addEventListener('click', () => onSelect(id));
    pin.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(id);
      }
    });
  });
}
