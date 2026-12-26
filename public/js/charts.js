import { esc, fmtLRD, fmtKg } from './utils.js';

export function renderHorizontalBars(items = [], { valueKey = 'revenue_lrd', format = fmtLRD, defaultColor = '#0E6245' } = {}) {
  const max = Math.max(1, ...items.map((i) => Number(i[valueKey] || 0)));
  if (!items.length) {
    return `<div class="empty-state"><p>No data yet.</p></div>`;
  }
  return `
    <div class="bar-list">
      ${items.map((item) => {
        const val = Number(item[valueKey] || 0);
        const pct = Math.max(val > 0 ? 4 : 0, Math.round((val / max) * 100));
        return `
          <div class="bar-row">
            <div class="bar-row-top">
              <strong>${esc(item.name)}</strong>
              <span>${format(val)}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pct}%;background:${esc(item.color || defaultColor)}"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export function renderTrendChart(days = []) {
  if (!days.length) {
    return `<div class="empty-state"><p>No recent collections yet.</p></div>`;
  }
  const maxRev = Math.max(100, ...days.map((d) => Number(d.revenue_lrd || 0)));
  const w = 520;
  const h = 190;
  const padL = 16;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const slot = plotW / days.length;
  const barW = Math.min(44, slot * 0.56);

  const bars = days.map((d, i) => {
    const rev = Number(d.revenue_lrd || 0);
    const barH = Math.max(4, Math.round((rev / maxRev) * plotH));
    const x = padL + i * slot + (slot - barW) / 2;
    const y = padT + plotH - barH;
    const label = d.day.slice(5);
    return `
      <g>
        <title>${esc(d.day)}: ${fmtLRD(rev)} (${fmtKg(d.total_kg)})</title>
        <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="6" fill="#0E6245" />
        <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#34473D">${rev >= 1000 ? (rev / 1000).toFixed(1) + 'k' : rev}</text>
        <text x="${x + barW / 2}" y="${h - 12}" text-anchor="middle" font-size="10" font-weight="600" fill="#6B7E74">${esc(label)}</text>
      </g>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="7-day revenue trend chart">
      <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#DCE4DE" stroke-width="1" />
      ${bars}
    </svg>
  `;
}
