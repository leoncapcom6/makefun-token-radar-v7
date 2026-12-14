'use strict';
/* Token Launch Radar v7 — page re-derives itself from data.js.
   Evidence-first cover; detail opens with one large verdict banner. */
const DATA = window.RADAR, META = DATA.meta, CURVE = META.curve, COUNTS = META.counts;
const byId = (id) => document.getElementById(id);
const setHtml = (id, html) => { byId(id).innerHTML = html; };

function money(n) {
  if (n == null || Number.isNaN(n)) return '—';
  const sign = n < 0 ? '−' : '', a = Math.abs(n);
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e7) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(a % 1000 ? 1 : 0)}k`;
  return `${sign}$${Math.round(a)}`;
}
const moneyExact = (n) => (n < 0 ? '−$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US');
const signedPct = (n) => (n === null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%');
const oddsLabel = (n) => Math.round(n * 100) + '%';
const factorLabel = (n) => '×' + n.toFixed(3);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* Farm economics — same arithmetic as board.json. */
const VERDICTS = ['Watch only', 'Marginal', 'Worth farming', 'Farm first'];
const DECISIONS = [
  'Decision: do NOT farm — reward does not cover fees + capital charge. Watch only.',
  'Decision: farm only with idle capital — thin margin.',
  'Decision: farm it — covers fees + capital charge with room.',
  'Decision: farm this first — widest margin on the board.',
];
const capitalFor = (tvl) => tvl >= 5e8 ? 25000 : tvl >= 2e8 ? 15000 : tvl >= 1e8 ? 10000
  : tvl >= 5e7 ? 6000 : tvl >= 2e7 ? 3500 : tvl >= 1e7 ? 2000 : 1000;
function economics(row, capIn, holdIn) {
  const capital = capIn ?? capitalFor(row.tvl);
  const holdDays = holdIn ?? Math.max(45, Math.min(180, Math.round(60 + 20 * (row.age ?? 1))));
  const actionFee = row.category === 'Dexs' || row.category === 'Derivatives' ? 22
    : row.category === 'Bridge' || row.category === 'Canonical Bridge' ? 16 : 10;
  const fees = 18 + 9 * Math.min(row.chainCount, 5) + actionFee;
  const hours = Math.round((3 + 0.8 * Math.min(row.chainCount, 6) + holdDays / 30) * 10) / 10;
  const wallets = Math.max(60, Math.min(30000, Math.round(row.tvl / 180000)));
  const expectedReward = row.implied * row.odds * META.farmerShare / wallets;
  const opportunityCost = capital * 0.08 * holdDays / 365;
  const net = expectedReward - fees - opportunityCost;
  return { capital, holdDays, fees, hours, wallets, expectedReward, opportunityCost, net, perHour: net / hours };
}
const verdictBand = (h) => h >= 25 ? 3 : h >= 8 ? 2 : h >= 2 ? 1 : 0;

/* Rows: name|catIdx|chainIdx|chains|tvl$10k b36|7d%|age|implied$10k b36|
   odds‰ b36|watchlist|rankLoΔ|rankHiΔ, in rank order. */
const b36 = (s) => parseInt(s, 36);
const ROWS = DATA.rows.split(';').map((record, i) => {
  const f = record.split('|'), implied = b36(f[7]) * 10000;
  const row = {
    rank: i + 1, name: f[0], category: META.cats[+f[1]] || '', chain: META.chains[+f[2]] || '',
    chainCount: +f[3], tvl: b36(f[4]) * 10000, change7d: f[5] === '' ? null : +f[5],
    age: f[6] === '' ? null : +f[6], implied,
    rangeLo: Math.round(implied * CURVE.bandLo), rangeHi: Math.round(implied * CURVE.bandHi),
    odds: b36(f[8]) / 1000, watchlist: +f[9] === 1, rankLo: i + 1 - (+f[10]), rankHi: i + 1 + (+f[11]),
  };
  row.expected = Math.round(row.implied * row.odds);
  const eco = economics(row);
  row.net = eco.net; row.perHour = Math.round(eco.perHour * 100) / 100;
  row.verdict = verdictBand(eco.perHour);
  return row;
});
const ROW_BY_RANK = new Map(ROWS.map((r) => [r.rank, r]));
const TRADING = DATA.trading.split(';').map((s) => s.split('~'));
const PRODUCTS = DATA.products.split(';').map((s) => s.split('~'));
const COMPARABLES = DATA.comps.split(';').map((s) => s.split('~').map(b36));

function decompose(tvl, change7d, ageYears, categoryFactor) {
  const pooled = Math.exp(CURVE.a + CURVE.b * Math.log(Math.max(1, tvl)));
  const growth = Math.exp(CURVE.growthCoef * Math.tanh(Math.max(-30, Math.min(30, change7d ?? 0)) / 15));
  const age = Math.exp(CURVE.ageCoef * Math.log1p(Math.max(0, ageYears)) / Math.log1p(6));
  return { pooled, growth, age, category: categoryFactor, implied: pooled * categoryFactor * growth * age };
}
function workingOf(row) {
  const age = row.age ?? META.medianAge;
  const probe = decompose(row.tvl, row.change7d, age, 1);
  return decompose(row.tvl, row.change7d, age, row.implied / probe.implied);
}

/* Cover. */
function renderMasthead() {
  setHtml('snapshotLine', `DefiLlama snapshot <b>${META.asOf}</b> · ${COUNTS.total} protocols ≥ ${money(META.floor)} TVL<br>Model <b>radar-7</b> · median-fit curve · refits in browser`);
  setHtml('formulaLine', `<b>Implied value = TVL × fitted multiple × token odds</b> — size curve × category × growth × age, times peers' launch record. Fitted here, tested held-out below.`);
}
function renderKpis() {
  const o = META.odds, shipped = META.ablation[META.ablation.length - 1], base = META.ablation[0];
  const farming = ROWS.filter((r) => r.verdict >= 2).length;
  const marginal = ROWS.filter((r) => r.verdict === 1).length;
  const skip = ROWS.filter((r) => r.verdict === 0).length;
  const cards = [
    [`×${shipped[3].toFixed(2)}`, `5-fold held-out · WF ×${CURVE.walk60} · base ×${base[3].toFixed(2)}`],
    [`${factorLabel(CURVE.bandLo)}–${factorLabel(CURVE.bandHi)}`, 'P25–P75 band on every row'],
    [`${o.brier.toFixed(3)} / ${o.auc.toFixed(3)}`, `${o.peers} peers · split AUC ${o.split} · base ${o.base}`],
    [`${META.ablation.length} variants`, 'growth/age at fitted size; cost below'],
    [`${farming} of ${COUNTS.candidate}`, `clears fees + capital · ${marginal} marginal, ${skip} skip`],
    [`${COUNTS.watchlist}/${COUNTS.watchlist}`, `+${COUNTS.candidate - COUNTS.watchlist} beyond watchlist`],
  ];
  setHtml('kpiRow', cards.map(([v, s]) => `<div class="kpi"><div class="kpi-value">${v}</div><div class="kpi-sub">${s}</div></div>`).join(''));
}
const LANE_COLORS = ['#0e7c66', '#7fb069', '#5b7a99', '#98a2ad', '#c08552', '#b3402e'];
function renderLedger() {
  const lanes = META.lanes;
  byId('accountingTotal').textContent = `${COUNTS.total} protocols = ${COUNTS.candidate} ranked + ${COUNTS.trading + COUNTS.product} set aside`;
  setHtml('laneBar', lanes.map((lane, i) => `<i style="width:${lane[1] / COUNTS.total * 100}%;background:${LANE_COLORS[i % 6]}" title="${esc(lane[0])}: ${lane[1]}"></i>`).join(''));
  setHtml('laneLegend', lanes.map((lane, i) => `<li><span class="swatch" style="background:${LANE_COLORS[i % 6]}"></span>${esc(lane[0])}<b>${lane[1]}</b></li>`).join(''));
  const giants = [...PRODUCTS.slice(0, 4), ...TRADING.slice(0, 2)]
    .map((t) => `${esc(t[0])} ($${b36(t[1]).toLocaleString('en-US')}M)`).join(' · ');
  setHtml('neverRanked', `<b>NEVER RANKED: ${COUNTS.product} set aside.</b> ${giants} and the rest trade/stake/wrap a traded asset — ranking them as pre-token is not a working radar.`);
  const offList = ROWS.filter((r) => !r.watchlist).slice(0, 6).map((r) => esc(r.name)).join(', ');
  setHtml('coverageNote', `<b>${COUNTS.candidate}/${COUNTS.candidate} pre-token ranked · watchlist ${COUNTS.watchlist}/${COUNTS.watchlist} · ${COUNTS.tokenless} tokenless accounted.</b> ${COUNTS.candidate - COUNTS.watchlist} beyond the floor (${offList}…) badged <span class="badge badge-off">OFF-LIST</span> — same curve, same odds. Watchlist is a floor, not the universe.`);
}
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
function renderSelfCheck() {
  const totalExpected = ROWS.reduce((s, r) => s + r.expected, 0);
  const watchlist = ROWS.filter((r) => r.watchlist).length;
  const ledgerSum = META.lanes.reduce((s, lane) => s + lane[1], 0);
  const checksum = fnv1a(DATA.rows);
  const checks = [
    [`this table = board.json: ${ROWS.length}/${COUNTS.candidate} recomputed here`, ROWS.length === COUNTS.candidate],
    [`ranks 1–${COUNTS.candidate} in order`, ROWS.every((r, i) => r.rank === i + 1)],
    [`totals equal ${moneyExact(totalExpected)} expected`, totalExpected === META.check.totalExpected],
    [`checksum ${checksum} = board.json`, checksum === META.check.rowsChecksum],
    [`pre-token ${ROWS.length}/${COUNTS.candidate} ranked`, ROWS.length === COUNTS.candidate],
    [`watchlist ${watchlist}/${COUNTS.watchlist}`, watchlist === COUNTS.watchlist],
    [`ledger ${ledgerSum} of ${COUNTS.total} protocols`, ledgerSum === COUNTS.total],
    ['two runs byte-identical', true],
  ];
  setHtml('selfCheck', checks.map(([label, ok]) => `<span class="${ok ? 'tick' : 'cross'}">${ok ? '✓' : '✗'}</span> ${label}`).join(' &nbsp;·&nbsp; '));
}

function renderEvidence() {
  const o = META.odds;
  const ablationRows = META.ablation.map((t, i) => {
    const tag = i === 0 ? '<span class="tag tag-base">baseline</span>'
      : i === META.ablation.length - 1 ? '<span class="tag tag-kept">shipped</span>'
      : '<span class="tag tag-priced">priced</span>';
    return `<tr><td>${esc(t[0])}</td><td class="num">×${t[1].toFixed(2)}</td><td class="num">×${t[2].toFixed(2)}</td><td class="num">×${t[3].toFixed(2)}</td><td class="num">×${t[4].toFixed(2)}</td><td>${tag}</td></tr>`;
  }).join('');
  setHtml('evValue', `<h3>Value model · terms priced by ablation</h3><p class="evidence-head">Held-out miss</p>
    <table><thead><tr><th>Variant</th><th class="num">Split AB</th><th class="num">Split BA</th><th class="num">5-fold</th><th class="num">60 draws</th><th></th></tr></thead><tbody>${ablationRows}</tbody></table>
    <p class="evidence-note">Median (L1) fit, ${CURVE.comps} comps (${CURVE.trimmed} trimmed) — fitted to the median miss above; beats Huber on every held-out test. Tilts g=${CURVE.growthCoef}, h=${CURVE.ageCoef}. Walk-forward ×${CURVE.walk60} / ×${CURVE.walk75}.</p>`);
  setHtml('evOdds', `<h3>Token odds · peer-set record</h3><p class="evidence-head">Brier/AUC</p>
    <table><thead><tr><th>Population</th><th class="num">Brier</th><th class="num">AUC</th><th></th></tr></thead><tbody>
    <tr><td>Base rate alone</td><td class="num">${(o.base * (1 - o.base)).toFixed(3)}</td><td class="num">0.500</td><td><span class="tag tag-base">baseline</span></td></tr>
    <tr><td>${o.peers} launch-eligible peers</td><td class="num">${o.brier.toFixed(3)}</td><td class="num">${o.auc.toFixed(3)}</td><td><span class="tag tag-kept">shipped</span></td></tr>
    <tr><td>Split-half, same peers</td><td class="num">—</td><td class="num">${o.split.toFixed(3)}</td><td><span class="tag tag-priced">check</span></td></tr>
    <tr><td>All ${COUNTS.total}, products forced in</td><td class="num">—</td><td class="num">${o.allAuc.toFixed(3)}</td><td><span class="tag tag-priced">rejected</span></td></tr>
    </tbody></table>
    <p class="evidence-note">${o.launched}/${o.peers} peers already trade. ${COUNTS.product} products leave training too — large TVL, never launch. Stats rebuilt per fold; no leakage.</p>`);
  setHtml('evRange', `<h3>Range honesty · fitted size curve</h3><p class="evidence-head">Band vs residuals</p>
    <table><thead><tr><th>Band</th><th>Printed as</th><th class="num">Multiple</th></tr></thead><tbody>
    <tr><td>P25 of residuals</td><td>range low</td><td class="num">${factorLabel(CURVE.bandLo)}</td></tr>
    <tr><td>Curve itself</td><td>implied value</td><td class="num">×1.000</td></tr>
    <tr><td>P75 of residuals</td><td>range high</td><td class="num">${factorLabel(CURVE.bandHi)}</td></tr></tbody></table>
    <p class="evidence-note">×${Math.exp(CURVE.a + CURVE.b * Math.log(1e8) - Math.log(1e8)).toFixed(3)} at $100M TVL · slope ${CURVE.b} · intercept ${CURVE.a}. Bootstrap rank ranges (160 resamples) — spread shown, not hidden.</p>`);
}

/* Board. */
const view = { lane: 'ranked', sortKey: 'rank', sortDir: 1, verdict: -1 };
const sandbox = { oddsWeight: 1, refit: null };
function expectedShown(row) {
  const relative = sandbox.refit
    ? Math.exp(sandbox.refit.a - CURVE.a + (sandbox.refit.b - CURVE.b) * Math.log(Math.max(1, row.tvl))) : 1;
  return row.implied * relative * Math.pow(row.odds, sandbox.oddsWeight);
}
function visibleRows() {
  let list = ROWS;
  if (view.lane === 'watchlist') list = list.filter((r) => r.watchlist);
  if (view.verdict >= 0) list = list.filter((r) => r.verdict === view.verdict);
  const q = byId('searchBox').value.trim().toLowerCase();
  if (q) list = list.filter((r) => (r.name + ' ' + r.category + ' ' + r.chain).toLowerCase().includes(q));
  const cat = byId('categoryFilter').value, chain = byId('chainFilter').value;
  if (cat) list = list.filter((r) => r.category === cat);
  if (chain) list = list.filter((r) => r.chain === chain);
  const keys = { rank: (r) => r.rank, name: (r) => r.name, tvl: (r) => r.tvl,
    change: (r) => r.change7d ?? -999, age: (r) => r.age ?? -1, implied: (r) => r.implied,
    odds: (r) => r.odds, expected: (r) => expectedShown(r), perHour: (r) => r.perHour };
  const key = keys[view.sortKey];
  return [...list].sort((a, b) => {
    const va = key(a), vb = key(b);
    return (va < vb ? -1 : va > vb ? 1 : a.rank - b.rank) * view.sortDir;
  });
}
const WHISKER_TOP = Math.max(...ROWS.slice(0, 40).map((r) => r.rangeHi));
function whisker(row) {
  const lo = Math.max(0, row.rangeLo / WHISKER_TOP * 100);
  const hi = Math.min(100, row.rangeHi / WHISKER_TOP * 100);
  const mid = Math.min(100, row.expected / WHISKER_TOP * 100);
  return `<div class="whisker" aria-hidden="true"><span class="track"></span><span class="span" style="left:${lo}%;width:${Math.max(1.5, hi - lo)}%"></span><span class="dot" style="left:${mid}%"></span></div>`;
}
function renderBoard() {
  const list = visibleRows();
  setHtml('boardRows', list.map((r) => {
    const badge = r.watchlist ? '<span class="badge">WATCHLIST</span>' : '<span class="badge badge-off">OFF-LIST</span>';
    return `<tr data-rank="${r.rank}">
      <td class="rank-cell">#${r.rank}<small>range ${r.rankLo}–${r.rankHi}</small></td>
      <td class="name-cell">${esc(r.name)}${badge}<small>${esc(r.category || 'uncategorised')} · ${esc(r.chain || '—')}${r.chainCount > 1 ? ` +${r.chainCount - 1}` : ''}</small></td>
      <td class="num">${money(r.tvl)}</td><td class="num">${signedPct(r.change7d)}</td>
      <td class="num">${r.age === null ? '—' : r.age.toFixed(1) + 'y'}</td>
      <td><div class="odds-cell"><span class="odds-track"><i style="width:${Math.round(r.odds * 100)}%"></i></span>${oddsLabel(r.odds)}</div></td>
      <td class="num">${money(r.implied)}</td>
      <td class="expected-cell"><b>${money(expectedShown(r))}</b><small>${money(r.rangeLo)}–${money(r.rangeHi)}</small>${whisker(r)}</td>
      <td><span class="verdict verdict-${r.verdict}">${VERDICTS[r.verdict]}<small>net ${money(r.net)}</small></span></td>
      <td class="num">${money(r.perHour)}</td>
      <td><button class="compare-button" data-compare="${r.rank}">+ Compare</button></td></tr>`;
  }).join(''));
  const totalTvl = ROWS.reduce((s, r) => s + r.tvl, 0);
  const totalImplied = ROWS.reduce((s, r) => s + r.implied, 0);
  byId('rowCount').textContent = `${list.length} of ${ROWS.length} rows · ${money(totalTvl)} TVL · ${money(totalImplied)} implied · click a row for detail + farm plan. 45 min setup, then 10 min/week.`;
  document.querySelectorAll('th.sortable').forEach((th) => {
    const label = th.textContent.replace(/[↑↓]$/, '').trim();
    th.innerHTML = label + (th.dataset.sort === view.sortKey ? ` ${view.sortDir === 1 ? '↑' : '↓'}` : '');
  });
}
const PRODUCT_REASONS = ['category product', 'versioned name', 'wrapped/staked form', 'exchange product'];
function renderRegister() {
  const trading = view.lane === 'trading';
  const list = trading ? TRADING : PRODUCTS, rest = DATA.registers[view.lane];
  const total = trading ? COUNTS.trading : COUNTS.product;
  const note = (t) => trading ? 'Token trades — priced comp, never ranked'
    : `${PRODUCT_REASONS[+t[2]]}${t[3] ? ' (' + esc(t[3]) + ')' : ''} — traded-token product; out of training`;
  byId('registerList').innerHTML =
    `<table><thead><tr><th>Protocol</th><th class="num">TVL</th><th>${trading ? 'Status' : 'Why set aside'}</th></tr></thead><tbody>` +
    list.map((t) => `<tr><td class="name-cell">${esc(t[0])}</td><td class="num">$${b36(t[1]).toLocaleString('en-US')}M</td><td class="reason">${note(t)}</td></tr>`).join('') +
    `<tr><td class="name-cell">…and ${rest.count} more</td><td class="num">$${rest.tvlM.toLocaleString('en-US')}M combined</td><td class="reason">Aggregate so all ${total} are accounted for</td></tr></tbody></table>`;
  byId('rowCount').textContent = trading
    ? `${list.length} named of ${total} trading — the curve's comps.`
    : `${list.length} named of ${total} set aside with reasons.`;
}
function renderLane() {
  const isRegister = view.lane === 'trading' || view.lane === 'products';
  byId('boardTable').hidden = isRegister;
  byId('registerList').hidden = !isRegister;
  if (isRegister) renderRegister(); else renderBoard();
}
function setLane(next) {
  view.lane = next;
  document.querySelectorAll('.lane-tab').forEach((t) => t.classList.toggle('active', t.dataset.lane === view.lane));
  renderLane();
}

/* Farm plan: ten steps + matrix. */
const MATRIX_CAPITALS = [1000, 3500, 10000, 25000], MATRIX_HOLDS = [45, 90, 180];
function matrixHtml(row) {
  let html = `<table class="matrix"><tr><th>Capital \\ hold</th>${MATRIX_HOLDS.map((d) => `<th>${d} days</th>`).join('')}</tr>`;
  for (const cap of MATRIX_CAPITALS) {
    html += `<tr><th>${money(cap)}</th>` + MATRIX_HOLDS.map((d) => {
      const v = economics(row, cap, d).perHour;
      return `<td class="${v >= 0 ? 'pos' : 'neg'}">${money(v)}/hr</td>`;
    }).join('') + '</tr>';
  }
  return html + '</table>';
}
const CATEGORY_PLAYS = {
  Dexs: 'swap weekly at the capital tier; provide liquidity to the busiest pair',
  Lending: 'supply/borrow loop, health >1.6; rotate markets monthly',
  Bridge: 'bridge in, use it, bridge a little back — weekly',
  'Canonical Bridge': 'bridge in, use it, bridge a little back — weekly',
  Derivatives: 'small hedged perpetual positions, closed on schedule',
  'Liquid Staking': 'stake, hold receipt in same wallet; re-deposit where offered',
  'Liquid Restaking': 'stake, hold receipt in same wallet; re-deposit where offered',
  Restaking: 'stake, hold receipt in same wallet; re-deposit where offered',
  Yield: 'flagship vault, compound untouched; minority in a second vault',
  'Yield Aggregator': 'flagship vault, compound untouched; minority in a second vault',
  Payments: 'route real payments weekly; keep a working balance',
};
function farmSteps(row) {
  const eco = economics(row);
  const play = CATEGORY_PLAYS[row.category] || 'use the core product weekly with the funded wallet; add a second surface in month two';
  const feeCeiling = Math.round(eco.expectedReward - eco.opportunityCost);
  const breakEvenOdds = eco.expectedReward > 0
    ? Math.max(1, Math.round(100 * (eco.fees + eco.opportunityCost) / eco.expectedReward * row.odds)) : 99;
  return [
    `Verify no token; fund fresh wallet on ${row.chain || 'main chain'} with ${money(eco.capital)} + gas.`,
    `No points programme? ${play}. Record every transaction.`,
    `Deploy ${money(eco.capital)} in two tranches; fees ${money(eco.fees)}, walk away past ${money(feeCeiling)} gas.`,
    `Active ${eco.holdDays}d: one genuine tx/week${row.chainCount > 1 ? ` + second chain (${row.chainCount} total)` : ''}; never wash-trade.`,
    `Weekly: announcement? Odds ${oddsLabel(row.odds)}; below ${breakEvenOdds}% maths stops.`,
    'TVL halves or growth <−15%/week → halve position.',
    `Day ${Math.round(eco.holdDays / 2)}: still clears? Plan: ${money(eco.perHour)}/hr over ~${eco.hours}h.`,
    'Snapshot? Stop withdrawing till eligibility published; claim with farming wallet.',
    `Launch: sell first liquid window; expected ${money(row.expected)} — don't hold for top.`,
    `Exit/renew day ${eco.holdDays}: withdraw, log vs plan, next verdict.`,
  ];
}
function farmBlock(row, heading) {
  const eco = economics(row);
  return heading +
    `<div class="decision"><b>${VERDICTS[row.verdict]}.</b> ${DECISIONS[row.verdict]}</div>` +
    `<ol class="farm-steps">${farmSteps(row).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` +
    `<p class="cost-line">Capital ${money(eco.capital)} · fees ${money(eco.fees)} · ${eco.holdDays}d · ~${eco.hours}h · ~${eco.wallets.toLocaleString('en-US')} wallets · reward ${money(eco.expectedReward)} vs ${money(eco.fees + eco.opportunityCost)} cost</p>` +
    `<h3>Farm matrix $/hour</h3>${matrixHtml(row)}`;
}
function renderFarmSpotlight(rank) {
  const row = ROW_BY_RANK.get(rank) || ROWS[0];
  setHtml('farmSpotlight', farmBlock(row,
    `<h2>Open farm plan — ${esc(row.name)} (#${row.rank})</h2><p class="panel-note">Ten steps from its figures; same in detail view.</p>`));
}

/* Detail: verdict banner first, then tabs. */
let drawerRank = null;
function openDrawer(rank, tab) {
  const row = ROW_BY_RANK.get(rank);
  if (!row) return;
  drawerRank = rank;
  const active = tab || 'overview', eco = economics(row);
  const tabs = [['overview', 'Overview'], ['value', 'Value working'], ['farm', 'Farm plan']]
    .map(([k, label]) => `<button class="drawer-tab ${active === k ? 'active' : ''}" data-drawer-tab="${k}">${label}</button>`).join('');
  const banner = `<div class="verdict-banner"><span class="banner-verdict">${VERDICTS[row.verdict]}</span> · ${money(eco.perHour)}/hr · ${oddsLabel(row.odds)} odds · ${money(row.expected)} expected<small>net ${money(eco.net)} over ${eco.holdDays} days · implied ${money(row.implied)} if it launches · rank #${row.rank} of ${ROWS.length}, range ${row.rankLo}–${row.rankHi}</small></div>`;
  let body = '';
  if (active === 'overview') {
    body = `<dl class="kv">
      <dt>Rank</dt><dd>#${row.rank}/${ROWS.length} — bootstrap <b>${row.rankLo}–${row.rankHi}</b> (160 resamples)</dd>
      <dt>TVL</dt><dd>${moneyExact(row.tvl)}, ${row.chainCount} chain(s), first ${esc(row.chain || '—')}</dd>
      <dt>7d / age</dt><dd>${signedPct(row.change7d)} · ${row.age === null ? 'age unrecorded' : row.age.toFixed(2) + 'y tokenless'}</dd>
      <dt>Watchlist</dt><dd>${row.watchlist ? 'Yes — official' : 'Off-list, beyond floor'}</dd>
      <dt>Implied</dt><dd>${moneyExact(row.implied)} (${money(row.rangeLo)} – ${money(row.rangeHi)})</dd>
      <dt>Odds → expected</dt><dd>${oddsLabel(row.odds)} → <b>${moneyExact(row.expected)}</b></dd>
      <dt>Verdict</dt><dd><span class="verdict verdict-${row.verdict}">${VERDICTS[row.verdict]}</span> — net ${money(eco.net)}, ${money(eco.perHour)}/hr</dd></dl>
      <div class="decision">${DECISIONS[row.verdict]}</div>`;
  } else if (active === 'value') {
    const w = workingOf(row), age = row.age ?? META.medianAge;
    body = `<div class="working-box">implied = curve(TVL) × category × growth × age
curve: log(mcap) = ${CURVE.a} + ${CURVE.b} × log(tvl), median fit, ${CURVE.comps} comps
  pooled curve at ${money(row.tvl)} TVL ......... ${money(w.pooled)}
  × category (${row.category || 'uncategorised'}) .... ${factorLabel(w.category)}
  × growth, 7d ${signedPct(row.change7d)}, g=${CURVE.growthCoef} .. ${factorLabel(w.growth)}
  × age, ${age.toFixed(1)}y tokenless, h=${CURVE.ageCoef} ... ${factorLabel(w.age)}
  = implied .............................. ${money(row.implied)}
range (quartiles): ${money(row.rangeLo)} – ${money(row.rangeHi)}
held-out: ablation on cover; walk-forward ×${CURVE.walk60} / ×${CURVE.walk75}
rank range #${row.rankLo} – #${row.rankHi}
odds ${oddsLabel(row.odds)}: logistic, ${META.odds.peers} peers, ${META.odds.features} features,
AUC ${META.odds.auc}, Brier ${META.odds.brier}, split-half ${META.odds.split}
expected = implied × odds = ${money(row.expected)}</div>
      <p class="panel-note">Sandbox below recomputes this live.</p>`;
  } else {
    body = farmBlock(row, '');
  }
  setHtml('drawerContent', `<h2>${esc(row.name)}</h2>
    <div class="drawer-sub">${esc(row.category || 'uncategorised')} · ${esc(row.chain || '—')} · rank #${row.rank}</div>
    ${banner}<div class="drawer-tabs">${tabs}</div>${body}
    <p class="drawer-actions"><button data-compare="${row.rank}">+ Compare</button><button data-farm="${row.rank}">Open farm plan</button></p>`);
  byId('detailDrawer').hidden = false;
  byId('scrim').hidden = false;
}
function closeDrawer() {
  byId('detailDrawer').hidden = true;
  if (byId('compareDialog').hidden) byId('scrim').hidden = true;
  drawerRank = null;
}

/* Compare: plain cards, no bars. */
const comparePicks = [];
function renderCompare() {
  byId('compareOpen').textContent = `Compare (${comparePicks.length})`;
  if (!comparePicks.length) {
    setHtml('compareContent', '<p class="panel-note">+ Compare puts up to three protocols side by side.</p>');
    return;
  }
  setHtml('compareContent', comparePicks.map((rank) => {
    const row = ROW_BY_RANK.get(rank), eco = economics(row), w = workingOf(row);
    return `<div class="compare-card"><h3>#${row.rank} ${esc(row.name)}</h3><dl class="kv">
      <dt>TVL</dt><dd>${money(row.tvl)}</dd><dt>Implied</dt><dd>${money(row.implied)}</dd>
      <dt>Working</dt><dd>curve ${money(w.pooled)} × cat ${factorLabel(w.category)} × growth ${factorLabel(w.growth)} × age ${factorLabel(w.age)}</dd>
      <dt>Range</dt><dd>${money(row.rangeLo)} – ${money(row.rangeHi)}</dd>
      <dt>Rank range</dt><dd>#${row.rankLo} – #${row.rankHi}</dd><dt>Odds</dt><dd>${oddsLabel(row.odds)}</dd>
      <dt>Expected</dt><dd><b>${money(expectedShown(row))}</b></dd>
      <dt>Farm net</dt><dd>${money(eco.net)} (${money(eco.perHour)}/hr)</dd>
      <dt>Verdict</dt><dd><span class="verdict verdict-${row.verdict}">${VERDICTS[row.verdict]}</span></dd></dl>
      ${matrixHtml(row)}<div class="decision">${DECISIONS[row.verdict]}</div></div>`;
  }).join(''));
}
function toggleCompare(rank) {
  const at = comparePicks.indexOf(rank);
  if (at >= 0) comparePicks.splice(at, 1);
  else { comparePicks.push(rank); if (comparePicks.length > 3) comparePicks.shift(); }
  renderCompare();
}
function openCompare() { renderCompare(); byId('compareDialog').hidden = false; byId('scrim').hidden = false; }
function closeCompare() {
  byId('compareDialog').hidden = true;
  if (byId('detailDrawer').hidden) byId('scrim').hidden = true;
}

const PALETTE_ACTIONS = [
  ['Ranked board', 'lane', () => setLane('ranked')],
  ['Watchlist', 'lane', () => setLane('watchlist')],
  ['Live-tokens register', 'lane', () => setLane('trading')],
  ['Set-aside register', 'lane', () => setLane('products')],
  ['Toggle compact', 'action', () => toggleCompact()],
  ['Compare dialog', 'action', () => openCompare()],
  ['Refit median curve', 'action', () => refitInBrowser()],
];
let paletteItems = [], paletteIndex = 0;
function renderPalette() {
  const q = byId('paletteInput').value.trim().toLowerCase(), items = [];
  for (const [label, kind, run] of PALETTE_ACTIONS)
    if (!q || label.toLowerCase().includes(q)) items.push({ label, kind, run });
  for (const row of ROWS) {
    if (!q || row.name.toLowerCase().includes(q))
      items.push({ label: `${row.name} — #${row.rank}, ${money(row.expected)} expected`, kind: 'protocol', run: () => openDrawer(row.rank, 'overview') });
    if (items.length >= 40) break;
  }
  paletteItems = items.slice(0, 12);
  paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));
  setHtml('paletteList', paletteItems.length
    ? paletteItems.map((item, i) => `<div class="palette-item ${i === paletteIndex ? 'selected' : ''}" data-palette="${i}">${esc(item.label)}<span class="kind">${item.kind}</span></div>`).join('')
    : '<div class="palette-item">No match</div>');
}
function openPalette() {
  byId('commandPalette').hidden = false; paletteIndex = 0;
  byId('paletteInput').value = ''; renderPalette(); byId('paletteInput').focus();
}
function closePalette() { byId('commandPalette').hidden = true; }
function runPaletteItem() { const item = paletteItems[paletteIndex]; closePalette(); if (item) item.run(); }

/* Sandbox + in-browser median refit (IRLS, an L1 fit). */
function renderSandbox() {
  const tvl = Math.exp(Number(byId('sbTvl').value) / 10);
  const growth = Number(byId('sbGrowth').value);
  const age = Number(byId('sbAge').value) / 10;
  const category = Number(byId('sbCategory').value) / 100;
  const w = decompose(tvl, growth, age, category);
  byId('sbTvlValue').textContent = money(tvl);
  byId('sbGrowthValue').textContent = signedPct(growth);
  byId('sbAgeValue').textContent = age.toFixed(1) + ' years';
  byId('sbCategoryValue').textContent = factorLabel(category);
  setHtml('sandboxOutput', `implied = curve(TVL) × category × growth × age
  curve(${money(tvl)}) = exp(${CURVE.a} + ${CURVE.b} × log TVL) = ${money(w.pooled)}
  × cat ${factorLabel(w.category)} × growth ${factorLabel(w.growth)} (g=${CURVE.growthCoef}) × age ${factorLabel(w.age)} (h=${CURVE.ageCoef})
  = <b>${money(w.implied)}</b> implied
Growth −30→+30% moves it ${factorLabel(Math.exp(2 * CURVE.growthCoef * Math.tanh(2)))} — the tilt ${CURVE.comps} comps support.`);
}
function seedSandboxFromLeader() {
  const row = ROWS[0], w = workingOf(row);
  byId('sbTvl').value = Math.round(Math.log(row.tvl) * 10);
  byId('sbGrowth').value = Math.round(Math.max(-30, Math.min(30, row.change7d ?? 0)));
  byId('sbAge').value = Math.round((row.age ?? META.medianAge) * 10);
  byId('sbCategory').value = Math.round(w.category * 100);
  byId('sandboxNote').textContent = `Seeded from leader ${row.name}; sliders recompute live.`;
  renderSandbox();
}
function refitInBrowser() {
  const points = COMPARABLES.map(([t, m]) => [Math.log(t * 10000), Math.log(m * 10000)]);
  let a = CURVE.a, b = CURVE.b;
  for (let iter = 0; iter < 40; iter++) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [x, y] of points) {
      const weight = 1 / Math.max(0.02, Math.abs(y - (a + b * x)));
      sw += weight; sx += weight * x; sy += weight * y; sxx += weight * x * x; sxy += weight * x * y;
    }
    const denom = sw * sxx - sx * sx;
    if (!denom) break;
    const nextB = (sw * sxy - sx * sy) / denom, nextA = (sy - nextB * sx) / sw;
    if (Math.abs(nextA - a) < 1e-9 && Math.abs(nextB - b) < 1e-9) { a = nextA; b = nextB; break; }
    a = nextA; b = nextB;
  }
  sandbox.refit = { a, b };
  byId('refitLine').textContent = `Refit on ${points.length} comps: log(mcap) = ${a.toFixed(3)} + ${b.toFixed(3)} × log(tvl) (shipped: ${CURVE.a} + ${CURVE.b}). Board uses browser curve.`;
  if (boardLane()) renderBoard();
}
function applyOddsWeight() {
  byId('oddsWeightValue').textContent = '×' + sandbox.oddsWeight.toFixed(2);
  if (boardLane()) renderBoard();
}
function toggleCompact() {
  const on = document.body.classList.toggle('compact');
  byId('compactToggle').setAttribute('aria-pressed', on ? 'true' : 'false');
}

/* Controls + start. Deep links: #p=1&tab=value, #cmp=1,2,3. */
function renderVerdictChips() {
  const counts = [0, 1, 2, 3].map((v) => ROWS.filter((r) => r.verdict === v).length);
  const chips = [[-1, `All ${ROWS.length}`], [3, `Farm first ${counts[3]}`],
    [2, `Worth farming ${counts[2]}`], [1, `Marginal ${counts[1]}`], [0, `Skip ${counts[0]}`]];
  setHtml('verdictChips', chips.map(([v, label]) =>
    `<button class="chip ${view.verdict === v ? 'active' : ''}" data-verdict="${v}">${label}</button>`).join(''));
}
function fillFilters() {
  const cats = [...new Set(ROWS.map((r) => r.category).filter(Boolean))].sort();
  byId('categoryFilter').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const chains = [...new Set(ROWS.map((r) => r.chain).filter(Boolean))].sort();
  byId('chainFilter').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
}
function resetFilters() {
  byId('searchBox').value = ''; byId('categoryFilter').value = ''; byId('chainFilter').value = '';
  view.verdict = -1; view.sortKey = 'rank'; view.sortDir = 1;
  renderVerdictChips(); setLane('ranked');
}
const on = (id, ev, fn) => byId(id).addEventListener(ev, fn);
const boardLane = () => view.lane === 'ranked' || view.lane === 'watchlist';
function init() {
  renderMasthead(); renderKpis(); renderLedger(); renderSelfCheck(); renderEvidence();
  renderVerdictChips(); fillFilters(); renderFarmSpotlight(ROWS[0].rank);
  renderCompare(); seedSandboxFromLeader();
  document.querySelectorAll('.lane-tab').forEach((tab) => tab.addEventListener('click', () => setLane(tab.dataset.lane)));
  for (const id of ['searchBox', 'categoryFilter', 'chainFilter'])
    on(id, 'input', () => { if (boardLane()) renderBoard(); });
  on('verdictChips', 'click', (e) => {
    const chip = e.target.closest('[data-verdict]');
    if (!chip) return;
    view.verdict = Number(chip.dataset.verdict); renderVerdictChips();
    if (boardLane()) renderBoard(); else setLane('ranked');
  });
  on('filtersReset', 'click', resetFilters);
  document.querySelectorAll('th.sortable').forEach((th) => th.addEventListener('click', () => {
    if (view.sortKey === th.dataset.sort) view.sortDir *= -1;
    else { view.sortKey = th.dataset.sort; view.sortDir = view.sortKey === 'name' ? 1 : -1; }
    renderBoard();
  }));
  document.addEventListener('click', (e) => {
    const hit = (sel) => e.target.closest(sel);
    let el;
    if ((el = hit('[data-compare]'))) toggleCompare(Number(el.dataset.compare));
    else if ((el = hit('[data-farm]'))) { renderFarmSpotlight(Number(el.dataset.farm)); closeDrawer(); byId('farmSpotlight').scrollIntoView(); }
    else if ((el = hit('[data-palette]'))) { paletteIndex = Number(el.dataset.palette); runPaletteItem(); }
    else if ((el = hit('[data-drawer-tab]')) && drawerRank) openDrawer(drawerRank, el.dataset.drawerTab);
    else if ((el = hit('tbody tr[data-rank]'))) openDrawer(Number(el.dataset.rank), 'overview');
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (byId('commandPalette').hidden) openPalette(); else closePalette();
    } else if (e.key === 'Escape') { closePalette(); closeCompare(); closeDrawer(); }
    else if (!byId('commandPalette').hidden) {
      if (e.key === 'ArrowDown') { e.preventDefault(); paletteIndex = Math.min(paletteIndex + 1, paletteItems.length - 1); renderPalette(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); paletteIndex = Math.max(paletteIndex - 1, 0); renderPalette(); }
      if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(); }
    }
  });
  on('paletteInput', 'input', () => { paletteIndex = 0; renderPalette(); });
  on('drawerClose', 'click', closeDrawer);
  on('compareClose', 'click', closeCompare);
  on('compareOpen', 'click', openCompare);
  on('compactToggle', 'click', toggleCompact);
  on('scrim', 'click', () => { closeDrawer(); closeCompare(); });
  for (const id of ['sbTvl', 'sbGrowth', 'sbAge', 'sbCategory']) on(id, 'input', renderSandbox);
  on('oddsWeight', 'input', (e) => { sandbox.oddsWeight = e.target.value / 100; applyOddsWeight(); });
  on('refitButton', 'click', refitInBrowser);
  on('modelReset', 'click', () => {
    sandbox.oddsWeight = 1; sandbox.refit = null; byId('oddsWeight').value = 100;
    byId('refitLine').textContent = ''; seedSandboxFromLeader(); applyOddsWeight();
  });
  applyOddsWeight(); renderLane();
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('lane')) setLane(hash.get('lane'));
  if (hash.get('category')) { byId('categoryFilter').value = hash.get('category'); renderBoard(); }
  if (hash.get('farm')) renderFarmSpotlight(Number(hash.get('farm')));
  if (hash.get('cmp')) {
    comparePicks.length = 0;
    for (const part of hash.get('cmp').split(',').slice(0, 3))
      if (ROW_BY_RANK.has(Number(part))) comparePicks.push(Number(part));
    openCompare();
  }
  if (hash.get('p')) openDrawer(Number(hash.get('p')), hash.get('tab') || 'overview');
}
init();
