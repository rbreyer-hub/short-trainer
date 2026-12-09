/* Scalp Lab: 10-second-bar scalping simulator (long + short), Level 2 / tape, bracket orders, journal */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt$ = (n, d = 2) => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtR = r => r == null || isNaN(r) ? '—' : (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(2) + 'R';
const signCls = n => n > 0 ? 'pos' : n < 0 ? 'neg' : '';
const c2 = p => Math.round(p * 100) / 100;
const P = p => p == null || isNaN(p) ? '—' : p.toFixed(2);

/* ================= Engine ================= */
const BARS = 540;      // 9:30 – 11:00 in 10-second bars
const OR_BARS = 30;    // 5-minute opening range
const CHOP_AT = 360;   // 10:30: volume and trend dry up
let rng = Math.random;
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = () => rng();
const between = (a, b) => a + rand() * (b - a);
const ri = (a, b) => Math.floor(between(a, b + 1));
const pick = a => a[Math.floor(rand() * a.length)];
function randn() { let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

const SCEN = {
  trend_up: {
    name: 'Trend Day Up', weight: 24,
    lesson: 'Buyers controlled the day. After the 5-minute opening range broke higher, price stayed above VWAP and the 9 EMA. The best scalps were longs on pullbacks to the 9 EMA or VWAP. Shorts were fighting the trend. After 10:30 the move stalled into chop.',
    build: () => ({ gap: between(0.012, 0.04), cat: pick(['beats earnings and raises full-year guidance', 'upgraded to Buy with a Street-high target', 'announces $5B buyback']),
      phases: [{ n: ri(28, 40), drift: 0, vol: 1.1, revert: 0.03 }, { n: 999, drift: between(0.2, 0.3), vol: 1, revert: 0.004, wave: ri(36, 60) }] })
  },
  trend_down: {
    name: 'Trend Day Down', weight: 22,
    lesson: 'Sellers controlled the day. Price broke the opening-range low and every bounce into the 9 EMA or VWAP got sold. The best scalps were shorts on those rejections. Longs ("it looks cheap") were the losing side. After 10:30 the move went flat.',
    build: () => ({ gap: -between(0.012, 0.045), cat: pick(['misses on revenue and cuts guidance', 'downgraded to Sell on demand checks', 'CFO departs unexpectedly']),
      phases: [{ n: ri(28, 40), drift: 0, vol: 1.1, revert: 0.03 }, { n: 999, drift: -between(0.2, 0.3), vol: 1, revert: 0.004, wave: ri(36, 60) }] })
  },
  orb_fail: {
    name: 'Failed Breakout', weight: 18,
    lesson: 'Price broke above the opening range but could not hold it. Buyers who chased the breakout were trapped. Once price fell back inside the range and lost VWAP, the failed-breakout short worked. A long breakout scalp needed a quick exit when it failed to follow through.',
    build: () => ({ gap: between(0.008, 0.03), cat: pick(['gaps up on a conference presentation', 'sympathy move after a peer beat', 'upgraded at a mid-tier broker']),
      phases: [{ n: ri(28, 36), drift: 0, vol: 1.1, revert: 0.03 }, { n: ri(14, 24), drift: 0.6, vol: 0.9 }, { n: ri(6, 12), drift: 0, vol: 1 }, { n: 999, drift: -between(0.2, 0.28), vol: 1, revert: 0.004, wave: ri(40, 60) }] })
  },
  vwap_reclaim: {
    name: 'VWAP Reclaim', weight: 18,
    lesson: 'It sold off at the open and then based. When price reclaimed VWAP and held it on a retest, the trend flipped. Early shorts worked, but the best trades of the day were longs on the VWAP retest after the reclaim. Changing your bias when price tells you to is a key skill.',
    build: () => ({ gap: between(-0.02, 0.015), cat: pick(['in play after mixed earnings', 'reports in-line results, guides flat', 'investor day today']),
      phases: [{ n: ri(40, 70), drift: -0.3, vol: 1.1 }, { n: ri(30, 50), drift: 0, vol: 0.9, revert: 0.05 }, { n: 999, drift: between(0.2, 0.28), vol: 1, revert: 0.004, wave: ri(40, 60) }] })
  },
  range: {
    name: 'Range / Chop Day', weight: 18,
    lesson: 'No trend: price kept crossing VWAP and the opening range never resolved. Breakouts failed in both directions. Scalpers lose money on days like this through spreads, fees and stop-outs. The skill is spotting it early (lots of VWAP crosses, no follow-through), then trading smaller or not at all.',
    build: () => ({ gap: between(-0.015, 0.015), cat: pick(['no company news; moving with the sector', 'in play on options activity', 'index rebalance flows today']),
      phases: [{ n: 999, drift: 0, vol: 1.15, revert: 0.07 }] })
  }
};

function pickScen() {
  const keys = Object.keys(SCEN), total = keys.reduce((s, k) => s + SCEN[k].weight, 0);
  let r = rand() * total;
  for (const k of keys) { r -= SCEN[k].weight; if (r <= 0) return k; }
  return keys[0];
}

function generate(seed) {
  seed = seed ?? Math.floor(Math.random() * 2 ** 31);
  rng = mulberry32(seed);
  const key = pickScen(), cfg = SCEN[key].build();
  let sym = ''; for (let i = 0, n = ri(2, 4); i < n; i++) sym += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(rand() * 26)];
  const prevClose = c2(between(25, 160));
  const pdh = c2(prevClose * (1 + between(0.004, 0.014))), pdl = c2(prevClose * (1 - between(0.004, 0.014)));
  const open = c2(prevClose * (1 + cfg.gap));
  const advM = Math.round(between(6, 40) * 10) / 10, rvol = Math.round(between(2, 4.5) * 10) / 10;
  const baseV = advM * 1e6 / 2340 * rvol;
  const ph0 = rand() * Math.PI * 2;
  const bars = [];
  let price = open, cumPV = 0, cumV = 0, pi = 0, left = cfg.phases[0].n;
  for (let i = 0; i < BARS; i++) {
    const ph = cfg.phases[pi];
    const sig = price * 0.0004 * (i < 30 ? 1.6 : i < 90 ? 1.2 : 1);
    let drift = ph.drift * (ph.wave ? 1 + 1.7 * Math.sin(2 * Math.PI * i / ph.wave + ph0) : 1);
    let revert = ph.revert || 0;
    if (i >= CHOP_AT) { drift *= 0.15; revert = Math.max(revert, 0.03); }
    const o = i === 0 ? open : price;
    const vw = cumV ? cumPV / cumV : o;
    const z = randn();
    let c = o + sig * (drift + ph.vol * z) + revert * (vw - o);
    let h = Math.max(o, c) + Math.abs(randn()) * sig * 0.45;
    let l = Math.min(o, c) - Math.abs(randn()) * sig * 0.45;
    const oc = c2(o), cc = c2(c);
    const hh = Math.max(c2(h), oc, cc), ll = Math.min(c2(l), oc, cc);
    const decay = (0.45 + 1.8 * Math.exp(-i / 70)) * (i >= CHOP_AT ? 0.7 : 1);
    const v = Math.max(100, Math.round(baseV * decay * (0.6 + 0.5 * Math.abs(z)) * between(0.7, 1.3) / 100) * 100);
    cumPV += ((hh + ll + cc) / 3) * v; cumV += v;
    bars.push({ o: oc, h: hh, l: ll, c: cc, v, vwap: cumPV / cumV, sig });
    price = cc;
    if (--left <= 0 && pi < cfg.phases.length - 1) { pi++; left = cfg.phases[pi].n; }
  }
  return { seed, key, scenario: SCEN[key].name, lesson: SCEN[key].lesson, sym, prevClose, pdh, pdl, open, advM, rvol, cat: cfg.cat, bars };
}

/* ================= State ================= */
const SETUPS = ['VWAP bounce / reject', 'Opening range breakout', '9 EMA pullback', 'Level break (L2 / tape)', 'Failed breakout fade', 'No setup (impulse)'];
const FEE_PER_SH = 0.0035, FEE_MIN = 1, SPREAD = 0.01;
const START_EQ = 30000;
let acct = store.get('ss_scalpacct', { equity: START_EQ });
let journal = store.get('ss_scalps', []);
let G, S, timer = null, tf = store.get('ss_scalptf', '10s');
const fee = q => Math.max(FEE_MIN, q * FEE_PER_SH);
const settings = () => ({
  riskPct: parseFloat($('#scRiskPct').value) || 0.5,
  stopC: Math.max(1, parseInt($('#scStopC').value, 10) || 10),
  tgtC: Math.max(1, parseInt($('#scTgtC').value, 10) || 15),
  maxR: Math.max(1, parseFloat($('#scMaxR').value) || 3),
  scale: $('#scScale').checked,
  auto: $('#scAuto').checked
});
const riskDollars = () => acct.equity * settings().riskPct / 100;
const b = () => G.bars[S.i];
const bid = () => b().c;
const ask = () => c2(b().c + SPREAD);
const clock = i => { const s = i * 10, m = 30 + Math.floor(s / 60), h = 9 + Math.floor(m / 60); return `${h}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const fast = () => Math.abs(b().c - b().o) > b().sig * 1.8;
const slip = () => (fast() && Math.random() < 0.6 ? 0.01 : 0) + (Math.random() < 0.08 ? 0.01 : 0);

function newSession(seed) {
  stopPlay();
  G = generate(seed);
  S = { i: 0, pos: 0, avg: 0, stop: null, target: null, scaled: false, trade: null, gross: 0, fees: 0, done: false, locked: false,
        marks: [], tape: [], log: [], trades: [], nudged: false, lvl: {} };
  genTape(0);
  log(`${G.sym} opens ${P(G.open)} (prior close ${P(G.prevClose)}). Opening range forms 9:30–9:35. Watch first, trade later.`);
  $('#scSetup').value = '';
  render();
}

/* ---------- Level 2 / tape ---------- */
function hash(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function sizeAt(price, i) {
  const cents = Math.round(price * 100);
  const r = hash(cents, Math.floor(i / 3));
  if (cents % 100 === 0) return 8000 + Math.round(r * 120) * 100;
  if (cents % 50 === 0) return 3000 + Math.round(r * 50) * 100;
  return 100 + Math.round(r * r * 18) * 100;
}
function genTape(i) {
  const bar = G.bars[i], prev = i ? G.bars[i - 1] : bar;
  const n = 3 + Math.min(7, Math.round(bar.v / 4000));
  const path = bar.c >= bar.o ? [bar.o, bar.l, bar.h, bar.c] : [bar.o, bar.h, bar.l, bar.c];
  let last = prev.c;
  for (let k = 0; k < n; k++) {
    const t = k / Math.max(1, n - 1) * 3, seg = Math.min(2, Math.floor(t)), f = t - seg;
    const p = c2(path[seg] + (path[seg + 1] - path[seg]) * f);
    const side = p > last ? 'buy' : p < last ? 'sell' : (bar.c >= bar.o ? 'buy' : 'sell');
    const big = Math.random() < 0.06;
    const sz = big ? 2000 + Math.round(Math.random() * 80) * 100 : 100 + Math.round(Math.random() ** 2 * 15) * 100;
    S.tape.unshift({ t: clock(i), p, sz, side });
    last = p;
  }
  // round-number levels taken out
  const lo = Math.min(prev.c, bar.c), hi = Math.max(prev.c, bar.c);
  for (let x = Math.ceil(lo * 2) / 2; x <= hi; x += 0.5) {
    const kx = Math.round(x * 100);
    if (x > lo && x <= hi && !(S.lvl[kx] > i - 18)) S.lvl[kx] = i, log(`⚡ ${P(x)} ${bar.c > prev.c ? 'offer taken out (break up)' : 'bid broken (break down)'} on ${(bar.v / 1000).toFixed(1)}k volume`);
  }
  S.tape.length = Math.min(S.tape.length, 40);
}

/* ---------- Orders ---------- */
function msg(t, kind = 'err') { const m = $('#scMsg'); m.textContent = t; m.className = 'msg ' + kind; }
function log(t) { S.log.unshift(`${clock(S.i)}  ${t}`); S.log.length = Math.min(S.log.length, 80); }

function enter(dir) {
  if (!G || S.done) return msg('Session over. Start a new one.');
  if (S.locked) return msg('Locked out: daily max loss hit. Review your trades. That is the lesson for today.');
  if (S.pos) return msg(Math.sign(S.pos) === dir ? 'Already in a trade. One entry per scalp: no adding, no averaging down.' : 'Flatten first (F), then take the new trade.');
  const setup = $('#scSetup').value;
  if (!setup) { const el = $('#scSetup'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); return msg('Pick the setup first. If you can\'t name it, it\'s probably not a trade.'); }
  const st = settings();
  const px = c2((dir > 0 ? ask() : bid()) + dir * slip());
  let qty;
  if (st.auto) {
    qty = Math.floor(riskDollars() / (st.stopC / 100 + 0.02) / 10) * 10;
    qty = Math.min(qty, Math.floor(acct.equity * 4 / px / 10) * 10);
    $('#scQty').value = qty;
  } else qty = parseInt($('#scQty').value, 10);
  if (!(qty > 0)) return msg('Share size is zero. Raise risk % or tighten the stop.');
  if (qty * px > acct.equity * 4) return msg('Not enough buying power (4× equity).');
  const f = fee(qty);
  S.pos = dir * qty; S.avg = px; S.fees += f; S.scaled = false; S.nudged = false;
  S.stop = c2(px - dir * st.stopC / 100);
  S.target = c2(px + dir * st.tgtC / 100);
  const vw = b().vwap;
  S.trade = { side: dir > 0 ? 'Long' : 'Short', setup, entry: px, shares: qty, risk$: qty * st.stopC / 100, entryBar: S.i,
              time: clock(S.i), gross: 0, fees: f, exitQty: 0, exitPV: 0, withVWAP: dir > 0 ? px >= vw : px <= vw, afterChop: S.i >= CHOP_AT, reason: '' };
  S.marks.push({ i: S.i, p: px, dir });
  log(`${dir > 0 ? 'BUY' : 'SHORT'} ${qty} @ ${P(px)}  [${setup}]  stop ${P(S.stop)}  target ${P(S.target)}  risk ${fmt$(S.trade.risk$, 0)}`);
  msg(`${S.trade.side} ${qty} @ ${P(px)}${px !== (dir > 0 ? ask() : bid()) ? ' (slipped)' : ''}. Bracket is live.`, 'ok');
  render();
}

function exit(qty, reason, fillPx) {
  if (!S.pos) return msg('No position.');
  const dir = Math.sign(S.pos);
  qty = Math.min(qty ?? Math.abs(S.pos), Math.abs(S.pos));
  const px = fillPx != null ? c2(fillPx) : c2((dir > 0 ? bid() : ask()) - dir * slip());
  const g = (px - S.avg) * dir * qty, f = fee(qty);
  S.gross += g; S.fees += f;
  const t = S.trade;
  t.gross += g; t.fees += f; t.exitQty += qty; t.exitPV += px * qty;
  t.reason = t.reason ? t.reason + ' + ' + reason : reason;
  S.pos -= dir * qty;
  S.marks.push({ i: S.i, p: px, dir: -dir });
  log(`${dir > 0 ? 'SELL' : 'COVER'} ${qty} @ ${P(px)} (${reason})  ${fmt$(g - f)}`);
  if (!S.pos) finishTrade();
  render();
}

function finishTrade() {
  const t = S.trade;
  const net = t.gross - t.fees, R = net / t.risk$;
  const rec = { d: new Date().toISOString().slice(0, 10), sym: G.sym, scen: G.scenario, side: t.side, setup: t.setup, time: t.time,
    entry: t.entry, exit: c2(t.exitPV / t.exitQty), shares: t.shares, gross: c2(t.gross), fees: c2(t.fees), net: c2(net), R: Math.round(R * 100) / 100,
    hold: (S.i - t.entryBar) * 10, reason: t.reason, withVWAP: t.withVWAP, afterChop: t.afterChop };
  S.trades.push(rec); journal.push(rec); store.set('ss_scalps', journal);
  acct.equity = c2(acct.equity + net); store.set('ss_scalpacct', acct);
  msg(`Trade closed: ${fmt$(net)} (${fmtR(R)}) after ${rec.hold}s.`, net >= 0 ? 'ok' : 'err');
  S.trade = null; S.stop = S.target = null;
  checkMaxLoss();
  renderJournal();
}

function sessionNet(includeOpen = true) {
  let n = S.gross - S.fees;
  if (includeOpen && S.pos) n += (b().c - S.avg) * S.pos;
  return n;
}
function checkMaxLoss() {
  const lim = settings().maxR * riskDollars();
  if (!S.locked && sessionNet() <= -lim) {
    S.locked = true;
    if (S.pos) exit(null, 'max-loss flatten');
    log(`⛔ Daily max loss (${fmt$(lim, 0)}) hit. Trading locked for this session.`);
    msg('Daily max loss hit. You are done for the day. This rule is what keeps accounts alive.');
  }
}

function moveStopBE() {
  if (!S.pos) return msg('No position.');
  const dir = Math.sign(S.pos);
  if ((b().c - S.avg) * dir <= 0) return msg('Only move the stop to breakeven once the trade is working.');
  S.stop = S.avg; log(`Stop → breakeven ${P(S.stop)}`); render();
}

/* ---------- Clock ---------- */
function step() {
  if (!G || S.done) return;
  if (S.i >= BARS - 1) return endSession();
  S.i++;
  genTape(S.i);
  const bar = b();
  if (S.pos) {
    const dir = Math.sign(S.pos);
    const stopHit = dir > 0 ? bar.l <= S.stop : bar.h >= S.stop;
    const tgtHit = S.target != null && (dir > 0 ? bar.h > S.target : bar.l < S.target);
    if (stopHit) {
      const gapped = dir > 0 ? bar.o <= S.stop : bar.o >= S.stop;
      const px = gapped ? bar.o - dir * 0.01 : S.stop - dir * (Math.random() < 0.5 ? 0.01 : 0);
      exit(null, S.stop === S.avg ? 'breakeven stop' : 'stop', px);
    } else if (tgtHit) {
      if (settings().scale && !S.scaled && Math.abs(S.pos) >= 20) {
        const half = Math.floor(Math.abs(S.pos) / 2 / 10) * 10 || Math.floor(Math.abs(S.pos) / 2);
        const t1 = S.target;
        exit(half, 'target 1 (½)', t1);
        S.scaled = true; S.stop = S.avg;
        S.target = c2(S.avg + 2 * (t1 - S.avg));
        log(`Runner: stop → breakeven ${P(S.stop)}, target 2 ${P(S.target)}`);
      } else exit(null, S.scaled ? 'target 2' : 'target', S.target);
    }
    if (S.pos && !S.nudged && S.trade && S.i - S.trade.entryBar >= 6 && (b().c - S.avg) * dir <= 0) {
      S.nudged = true;
      log('⏱ 60 seconds and not working. Good scalps usually move fast. Consider scratching it.');
    }
  }
  if (S.i === OR_BARS) { const or = orRange(); log(`Opening range set: high ${P(or.h)}, low ${P(or.l)}.`); }
  if (S.i === CHOP_AT) log('🕥 10:30. Volume is fading. Many scalpers stop here, because midday chop eats profits.');
  checkMaxLoss();
  if (S.i >= BARS - 1) return endSession();
  render();
}
function play() {
  if (timer) return stopPlay();
  if (!G || S.done) return;
  $('#scPlay').textContent = '⏸ Pause';
  const tickFn = () => { step(); if (S.done) return stopPlay(); timer = setTimeout(tickFn, +$('#scSpeed').value); };
  timer = setTimeout(tickFn, +$('#scSpeed').value);
}
function stopPlay() { clearTimeout(timer); timer = null; const p = $('#scPlay'); if (p) p.textContent = '▶ Play'; }

function endSession() {
  stopPlay();
  if (S.done) return;
  if (S.pos) exit(null, 'session end');
  S.done = true;
  render();
  review();
}

function review() {
  const T = S.trades, net = T.reduce((s, t) => s + t.net, 0), gross = T.reduce((s, t) => s + t.gross, 0), fees = T.reduce((s, t) => s + t.fees, 0);
  const wins = T.filter(t => t.net > 0).length;
  const notes = [];
  const against = T.filter(t => !t.withVWAP), late = T.filter(t => t.afterChop), imp = T.filter(t => t.setup.startsWith('No setup'));
  const longHold = T.filter(t => t.net < 0 && t.hold >= 120);
  const sum = a => a.reduce((s, t) => s + t.net, 0);
  if (!T.length) notes.push('No trades. That\'s fine if nothing lined up. Replay it and look for the setups now that you know how the day played out.');
  if (against.length) notes.push(`${against.length} trade(s) went against VWAP (long below / short above): ${fmt$(sum(against))}. Trade with VWAP unless you have a clear reclaim or rejection.`);
  if (late.length) notes.push(`${late.length} trade(s) after 10:30: ${fmt$(sum(late))}. Late-morning chop is where scalpers give back their morning.`);
  if (imp.length) notes.push(`${imp.length} impulse trade(s) with no setup: ${fmt$(sum(imp))}.`);
  if (longHold.length) notes.push(`${longHold.length} losing trade(s) held 2+ minutes. If a scalp isn't working fast, scratch it.`);
  if (T.length >= 12) notes.push(`${T.length} trades in 90 minutes is a lot. Overtrading multiplies fees (${fmt$(fees)} today).`);
  if (S.locked) notes.push('You hit the daily max loss. Stopping was the right move. Figure out which trade broke your plan.');
  if (T.length && gross > 0 && net < 0) notes.push(`You were profitable before costs (${fmt$(gross)}) but fees turned it into a loss. Fewer, better trades, or wider targets.`);
  const html = `<h2>Session review: ${esc(G.sym)}</h2>
    <p><b>The day was:</b> <span class="badge orange">${esc(G.scenario)}</span></p>
    <div class="callout">${esc(G.lesson)}</div>
    <div class="stat-grid">
      <div class="s"><div class="l">Net P&amp;L</div><div class="v ${signCls(net)}">${fmt$(net)}</div></div>
      <div class="s"><div class="l">Trades / wins</div><div class="v">${T.length} / ${wins}</div></div>
      <div class="s"><div class="l">Gross</div><div class="v ${signCls(gross)}">${fmt$(gross)}</div></div>
      <div class="s"><div class="l">Fees</div><div class="v neg">${fmt$(-fees)}</div></div>
    </div>
    ${notes.length ? `<h3 style="margin-top:14px">Coach notes</h3><ul>${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="pos">Clean session: with VWAP, in the morning window, all tagged setups. 👍</p>'}
    <p class="muted tiny">Seed ${G.seed}. Use "Replay" to trade the same day again.</p>
    <button class="btn ghost" id="scReplayModal">↺ Replay this day</button> <button class="btn" id="scNextModal">Next session →</button>`;
  $('#modalBody').innerHTML = html; $('#modal').hidden = false;
  $('#scReplayModal').onclick = () => { $('#modal').hidden = true; newSession(G.seed); };
  $('#scNextModal').onclick = () => { $('#modal').hidden = true; newSession(); };
}

/* ================= Render ================= */
function orRange() { const s = G.bars.slice(0, OR_BARS); return { h: Math.max(...s.map(x => x.h)), l: Math.min(...s.map(x => x.l)) }; }

function render() {
  if (!G) return;
  const bar = b(), first = G.bars[0];
  const chg = (bar.c / G.prevClose - 1) * 100;
  $('#scTicker').innerHTML = `<span class="sym">${esc(G.sym)}</span>
    <span class="kv"><span>Last</span><b>${P(bar.c)}</b> <span class="${signCls(chg)}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span></span>
    <span class="kv"><span>Bid × Ask</span>${P(bid())} × ${P(ask())}</span>
    <span class="kv"><span>VWAP</span>${P(bar.vwap)}</span>
    <span class="kv"><span>PDH / PDL</span>${P(G.pdh)} / ${P(G.pdl)}</span>
    <span class="kv"><span>RVOL</span>${G.rvol}×</span>
    <span class="kv"><span>Open</span>${P(first.o)}</span>
    <div class="headline">📰 ${esc(G.sym)} ${esc(G.cat)}</div>`;
  $('#scClock').textContent = clock(S.i);
  const net = sessionNet(), unreal = S.pos ? (bar.c - S.avg) * S.pos : 0;
  const lim = settings().maxR * riskDollars();
  const st = [
    ['Equity', fmt$(acct.equity + (S.pos ? unreal : 0), 0), ''],
    ['Position', S.pos ? `${S.pos > 0 ? 'Long' : 'Short'} ${Math.abs(S.pos)} @ ${P(S.avg)}` : 'Flat', ''],
    ['Open P&L', S.pos ? fmt$(unreal) + (S.trade ? ` (${fmtR((unreal - S.trade.fees) / S.trade.risk$)})` : '') : '—', signCls(unreal)],
    ['Session net', fmt$(net), signCls(net)],
    ['Risk / trade', fmt$(riskDollars(), 0), ''],
    ['Max loss left', S.locked ? 'LOCKED' : fmt$(Math.max(0, lim + net), 0), S.locked ? 'neg' : ''],
    ['In trade', S.pos && S.trade ? (S.i - S.trade.entryBar) * 10 + 's' : '—', ''],
    ['Fees today', fmt$(S.fees), S.fees ? 'neg' : '']
  ];
  $('#scStats').innerHTML = st.map(([l, v, c]) => `<div class="s"><div class="l">${l}</div><div class="v ${c}">${v}</div></div>`).join('');
  // auto-size preview
  const s = settings();
  if (s.auto) $('#scQty').value = Math.max(0, Math.floor(riskDollars() / (s.stopC / 100 + 0.02) / 10) * 10);
  $('#scQty').disabled = s.auto;
  $('#scRR').textContent = `R:R ${(s.tgtC / s.stopC).toFixed(2)} · cost ≈ ${(2 + FEE_PER_SH * 200).toFixed(1)}¢/sh round trip`;
  ['scBuy', 'scShort'].forEach(id => $('#' + id).disabled = S.done || S.locked || !!S.pos);
  ['scFlat', 'scHalf', 'scBE'].forEach(id => $('#' + id).disabled = !S.pos);
  renderL2();
  $('#scLog').innerHTML = S.log.map(l => `<li>${esc(l)}</li>`).join('');
  drawChart();
}

function renderL2() {
  const bd = bid(), ak = ask(), rows = [];
  for (let k = 5; k >= 0; k--) { const p = c2(ak + k * 0.01); rows.push(`<tr class="ask${Math.round(p * 100) % 50 === 0 ? ' wall' : ''}"><td></td><td>${P(p)}</td><td>${sizeAt(p, S.i).toLocaleString()}</td></tr>`); }
  for (let k = 0; k < 6; k++) { const p = c2(bd - k * 0.01); rows.push(`<tr class="bid${Math.round(p * 100) % 50 === 0 ? ' wall' : ''}"><td>${sizeAt(p, S.i).toLocaleString()}</td><td>${P(p)}</td><td></td></tr>`); }
  $('#scL2').innerHTML = `<tr><th>Bid sz</th><th>Price</th><th>Ask sz</th></tr>` + rows.join('');
  $('#scTape').innerHTML = S.tape.slice(0, 16).map(t => `<li class="${t.side}${t.sz >= 2000 ? ' big' : ''}"><span>${t.t.slice(-5)}</span><span>${P(t.p)}</span><span>${t.sz.toLocaleString()}</span></li>`).join('');
}

function series() {
  const vis = G.bars.slice(0, S.i + 1);
  if (tf === '10s') return { bars: vis.map((x, k) => ({ ...x, k })), slots: 120, idx: i => i, per: 1 };
  const out = [];
  vis.forEach((x, k) => {
    const g = Math.floor(k / 6);
    if (!out[g]) out[g] = { o: x.o, h: x.h, l: x.l, c: x.c, v: x.v, vwap: x.vwap, k: g };
    else { const a = out[g]; a.h = Math.max(a.h, x.h); a.l = Math.min(a.l, x.l); a.c = x.c; a.v += x.v; a.vwap = x.vwap; }
  });
  return { bars: out, slots: BARS / 6, idx: i => Math.floor(i / 6), per: 6 };
}

function drawChart() {
  const cv = $('#scChart');
  if (!cv || !G || !cv.offsetParent) return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const sr = series(), all = sr.bars;
  // EMA9 on full visible series
  const k9 = 2 / 10; let e = null; all.forEach(x => { e = e == null ? x.c : x.c * k9 + e * (1 - k9); x.ema = e; });
  const start = Math.max(0, all.length - sr.slots);
  const view = all.slice(start);
  const padR = 64, padT = 10, volH = Math.round(H * 0.16), timeH = 18, priceH = H - volH - timeH - padT - 6, plotW = W - padR - 6;
  const bw = plotW / sr.slots;
  const x = k => 4 + (k - start) * bw + bw / 2;
  let lo = Math.min(...view.map(v => Math.min(v.l, v.vwap))), hi = Math.max(...view.map(v => Math.max(v.h, v.vwap)));
  [S.pos ? S.avg : null, S.stop, S.target].forEach(p => { if (p) { lo = Math.min(lo, p); hi = Math.max(hi, p); } });
  const pad = Math.max((hi - lo) * 0.08, 0.05); lo -= pad; hi += pad;
  const y = p => padT + (hi - p) / (hi - lo) * priceH;
  const C = { grid: '#222a34', text: '#8b949e', green: '#26a69a', red: '#ef5350', vwap: '#f0a030', ema: '#58a6ff', or: '#a371f7', blue: '#58a6ff' };
  ctx.font = '11px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  for (let k = 0; k <= 5; k++) { const p = lo + (hi - lo) * k / 5, yy = y(p); ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW + 4, yy); ctx.stroke(); ctx.fillStyle = C.text; ctx.fillText(P(p), plotW + 10, yy); }
  ctx.textBaseline = 'alphabetic';
  const every = tf === '10s' ? 18 : 10;
  view.forEach(v => { if (v.k % every === 0) { ctx.fillStyle = C.text; ctx.fillText(clock(v.k * sr.per).slice(0, tf === '10s' ? 7 : 4), x(v.k) - 14, H - 4); } });
  // chop zone
  if (S.i >= CHOP_AT) { const cx = x(sr.idx(CHOP_AT)) - bw / 2; if (cx < plotW) { ctx.fillStyle = 'rgba(139,148,158,0.07)'; ctx.fillRect(Math.max(0, cx), padT, plotW - Math.max(0, cx), priceH); } }
  const hline = (p, col, label, dash, fromX = 0) => {
    if (p < lo || p > hi) return;
    ctx.setLineDash(dash || []); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(fromX, y(p)); ctx.lineTo(plotW, y(p)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = col; ctx.fillText(label, Math.max(fromX, 0) + 6, y(p) - 4);
  };
  hline(G.pdh, '#6e7681', 'PDH', [4, 4]); hline(G.pdl, '#6e7681', 'PDL', [4, 4]);
  if (S.i >= OR_BARS - 1) { const or = orRange(), fx = Math.max(0, x(sr.idx(OR_BARS - 1))); hline(or.h, C.or, 'OR high', [6, 3], fx); hline(or.l, C.or, 'OR low', [6, 3], fx); }
  // volume
  const maxV = Math.max(...view.map(v => v.v), 1), vTop = padT + priceH + 6;
  view.forEach(v => { const hg = v.v / maxV * (volH - 4); ctx.fillStyle = v.c >= v.o ? 'rgba(38,166,154,.45)' : 'rgba(239,83,80,.45)'; ctx.fillRect(x(v.k) - bw * 0.35, vTop + volH - hg, Math.max(1, bw * 0.7), hg); });
  // candles
  view.forEach(v => {
    const col = v.c >= v.o ? C.green : C.red; ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(x(v.k), y(v.h)); ctx.lineTo(x(v.k), y(v.l)); ctx.stroke();
    const top = y(Math.max(v.o, v.c)), bot = y(Math.min(v.o, v.c));
    ctx.fillRect(x(v.k) - bw * 0.35, top, Math.max(1, bw * 0.7), Math.max(1, bot - top));
  });
  const line = (key, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); view.forEach((v, j) => { j ? ctx.lineTo(x(v.k), y(v[key])) : ctx.moveTo(x(v.k), y(v[key])); }); ctx.stroke(); ctx.lineWidth = 1; };
  line('vwap', C.vwap, 1.6); line('ema', C.ema, 1);
  // trade markers
  S.marks.forEach(m => {
    const k = sr.idx(m.i); if (k < start) return;
    ctx.fillStyle = m.dir > 0 ? C.green : C.red;
    const cx = x(k), cy = y(m.p) + (m.dir > 0 ? 9 : -9), s = 5;
    ctx.beginPath();
    if (m.dir > 0) { ctx.moveTo(cx - s, cy + s); ctx.lineTo(cx + s, cy + s); ctx.lineTo(cx, cy - s); }
    else { ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy - s); ctx.lineTo(cx, cy + s); }
    ctx.fill();
  });
  const tag = (p, col, label, dash) => {
    ctx.setLineDash(dash || []); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(0, y(p)); ctx.lineTo(plotW, y(p)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = col; ctx.fillRect(plotW + 4, y(p) - 8, padR - 6, 16);
    ctx.fillStyle = '#0d1117'; ctx.textBaseline = 'middle'; ctx.fillText(label, plotW + 7, y(p)); ctx.textBaseline = 'alphabetic';
  };
  if (S.pos) tag(S.avg, C.blue, 'AVG ' + P(S.avg));
  if (S.stop) tag(S.stop, C.red, 'STP ' + P(S.stop), [6, 3]);
  if (S.target) tag(S.target, C.green, 'TGT ' + P(S.target), [6, 3]);
  const last = view[view.length - 1];
  ctx.fillStyle = last.c >= last.o ? C.green : C.red; ctx.fillRect(plotW + 4, y(last.c) - 8, padR - 6, 16);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(P(last.c), plotW + 8, y(last.c)); ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.vwap; ctx.fillText('— VWAP', 8, padT + 12); ctx.fillStyle = C.ema; ctx.fillText('— 9 EMA', 66, padT + 12); ctx.fillStyle = C.or; ctx.fillText('- - OR', 124, padT + 12);
}

/* ================= Journal ================= */
function stats(T) {
  const n = T.length, W = T.filter(t => t.net > 0), L = T.filter(t => t.net <= 0);
  const avg = (a, f) => a.length ? a.reduce((s, t) => s + f(t), 0) / a.length : 0;
  const gw = W.reduce((s, t) => s + t.net, 0), gl = -L.reduce((s, t) => s + t.net, 0);
  return { n, win: n ? W.length / n : 0, avgW: avg(W, t => t.R), avgL: avg(L, t => t.R), expR: avg(T, t => t.R), exp$: avg(T, t => t.net),
    pf: gl ? gw / gl : (gw ? Infinity : 0), net: T.reduce((s, t) => s + t.net, 0), fees: T.reduce((s, t) => s + t.fees, 0), gross: T.reduce((s, t) => s + t.gross, 0) };
}
function renderJournal() {
  const s = stats(journal);
  const gate = s.n >= 100 && s.expR > 0 && s.pf >= 1.2;
  const pf = s.pf === Infinity ? '∞' : s.pf.toFixed(2);
  $('#scJStats').innerHTML = [
    ['Trades', s.n], ['Win rate', (s.win * 100).toFixed(0) + '%'], ['Avg win', fmtR(s.avgW)], ['Avg loss', fmtR(s.avgL)],
    ['Expectancy', `<span class="${signCls(s.expR)}">${fmtR(s.expR)}</span> <small>(${fmt$(s.exp$)})</small>`], ['Profit factor', pf],
    ['Net P&L', `<span class="${signCls(s.net)}">${fmt$(s.net)}</span>`], ['Fees paid', `<span class="neg">${fmt$(-s.fees)}</span>`]
  ].map(([l, v]) => `<div class="s"><div class="l">${l}</div><div class="v">${v}</div></div>`).join('');
  const pct = Math.min(100, s.n);
  $('#scGate').innerHTML = `<div class="progress-label">Practice trades: ${s.n} / 100</div><div class="progress"><div style="width:${pct}%"></div></div>
    <p class="tiny ${gate ? 'pos' : 'muted'}">${gate
      ? '✓ 100+ trades with positive expectancy and profit factor ≥ 1.2. If you trade live, start at ¼ size and keep journaling.'
      : `Go-live checklist: 100+ sim trades ${s.n >= 100 ? '✓' : '✗'} · expectancy &gt; 0 ${s.expR > 0 ? '✓' : '✗'} · profit factor ≥ 1.2 ${s.pf >= 1.2 ? '✓' : '✗'}`}</p>`;
  const by = {};
  journal.forEach(t => (by[t.setup] = by[t.setup] || []).push(t));
  const rows = Object.entries(by).map(([k, a]) => { const x = stats(a); return `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${(x.win * 100).toFixed(0)}%</td><td class="${signCls(x.expR)}">${fmtR(x.expR)}</td><td class="${signCls(x.net)}">${fmt$(x.net, 0)}</td></tr>`; });
  const wv = journal.filter(t => t.withVWAP), av = journal.filter(t => !t.withVWAP), mo = journal.filter(t => !t.afterChop), la = journal.filter(t => t.afterChop);
  const ctxRow = (lbl, a) => { const x = stats(a); return a.length ? `<tr><td>${lbl}</td><td>${x.n}</td><td>${(x.win * 100).toFixed(0)}%</td><td class="${signCls(x.expR)}">${fmtR(x.expR)}</td><td class="${signCls(x.net)}">${fmt$(x.net, 0)}</td></tr>` : ''; };
  $('#scBySetup').innerHTML = journal.length ? `<table class="mini"><tr><th>Setup</th><th>#</th><th>Win</th><th>Exp</th><th>Net</th></tr>${rows.join('')}
    ${ctxRow('<i>With VWAP</i>', wv)}${ctxRow('<i>Against VWAP</i>', av)}${ctxRow('<i>Before 10:30</i>', mo)}${ctxRow('<i>After 10:30</i>', la)}</table>` : '<p class="muted">No scalps yet. Your trades are logged automatically.</p>';
  $('#scJTable').innerHTML = `<tr><th>Date</th><th>Time</th><th>Sym</th><th>Side</th><th>Setup</th><th>Entry</th><th>Exit</th><th>Shares</th><th>Hold</th><th>Net</th><th>R</th><th>Exit reason</th></tr>` +
    journal.slice().reverse().slice(0, 60).map(t => `<tr><td>${t.d}</td><td>${t.time}</td><td>${esc(t.sym)}</td><td>${t.side}</td><td>${esc(t.setup)}</td><td>${P(t.entry)}</td><td>${P(t.exit)}</td><td>${t.shares}</td><td>${t.hold}s</td><td class="${signCls(t.net)}">${fmt$(t.net)}</td><td class="${signCls(t.R)}">${fmtR(t.R)}</td><td class="notes">${esc(t.reason)}</td></tr>`).join('');
  drawEquity();
}
function drawEquity() {
  const cv = $('#scEquity'); if (!cv || !cv.offsetParent) return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  let cum = 0; const pts = [0, ...journal.map(t => (cum += t.R))];
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), rg = hi - lo || 1;
  const x = i => 4 + i / Math.max(1, pts.length - 1) * (W - 8), y = v => 6 + (hi - v) / rg * (H - 12);
  ctx.strokeStyle = '#2a323d'; ctx.beginPath(); ctx.moveTo(0, y(0)); ctx.lineTo(W, y(0)); ctx.stroke();
  ctx.strokeStyle = cum >= 0 ? '#26a69a' : '#ef5350'; ctx.lineWidth = 1.6; ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(x(i), y(p)) : ctx.moveTo(x(i), y(p))); ctx.stroke(); ctx.lineWidth = 1;
  ctx.fillStyle = '#8b949e'; ctx.font = '11px system-ui'; ctx.fillText(`Cumulative R: ${cum >= 0 ? '+' : ''}${cum.toFixed(1)}`, 8, 14);
}

/* ================= Wire up ================= */
$('#scSetup').innerHTML = '<option value="">— pick setup before entry —</option>' + SETUPS.map(s => `<option>${esc(s)}</option>`).join('');
$('#scPlay').onclick = play;
$('#scStep').onclick = () => { stopPlay(); step(); };
$('#scNew').onclick = () => { if (S && S.pos && !S.done && !confirm('You have an open position. Abandon this session?')) return; newSession(); };
$('#scReplay').onclick = () => { if (S && S.pos && !S.done && !confirm('Abandon this session and replay?')) return; newSession(G.seed); };
$('#scBuy').onclick = () => enter(1);
$('#scShort').onclick = () => enter(-1);
$('#scFlat').onclick = () => exit(null, 'manual');
$('#scHalf').onclick = () => { if (S.pos) exit(Math.max(1, Math.floor(Math.abs(S.pos) / 2)), 'manual ½'); };
$('#scBE').onclick = moveStopBE;
$('#scTf').value = tf;
$('#scTf').onchange = e => { tf = e.target.value; store.set('ss_scalptf', tf); drawChart(); };
const SET_KEY = 'ss_scalpset';
const saved = store.get(SET_KEY, null);
if (saved) ['scRiskPct', 'scStopC', 'scTgtC', 'scMaxR'].forEach(id => { if (saved[id] != null) $('#' + id).value = saved[id]; });
if (saved) { $('#scScale').checked = saved.scScale !== false; $('#scAuto').checked = saved.scAuto !== false; }
$('#scSettings').addEventListener('change', () => {
  store.set(SET_KEY, { scRiskPct: $('#scRiskPct').value, scStopC: $('#scStopC').value, scTgtC: $('#scTgtC').value, scMaxR: $('#scMaxR').value, scScale: $('#scScale').checked, scAuto: $('#scAuto').checked });
  if (G) render();
});
$('#scSettings').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('#scResetAcct').onclick = () => { if (confirm('Reset the scalp account to $30,000? (Journal is kept.)')) { acct = { equity: START_EQ }; store.set('ss_scalpacct', acct); render(); } };
$('#scClearJ').onclick = () => { if (confirm('Delete all scalp journal trades?')) { journal = []; store.set('ss_scalps', journal); renderJournal(); } };
$('#scExport').onclick = () => {
  const cols = ['d', 'time', 'sym', 'scen', 'side', 'setup', 'entry', 'exit', 'shares', 'hold', 'gross', 'fees', 'net', 'R', 'withVWAP', 'afterChop', 'reason'];
  const csv = [cols.join(',')].concat(journal.map(t => cols.map(c => `"${String(t[c] ?? '').replace(/"/g, '""')}"`).join(','))).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'scalp-journal.csv'; a.click();
};
document.addEventListener('keydown', e => {
  if (!$('#tab-scalp').classList.contains('active') || !$('#modal').hidden) return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') return;
  const k = e.key.toLowerCase();
  if (e.code === 'Space') { e.preventDefault(); play(); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); stopPlay(); step(); }
  else if (k === 'b') enter(1);
  else if (k === 's') enter(-1);
  else if (k === 'f') exit(null, 'manual');
  else if (k === 'h') { if (S.pos) exit(Math.max(1, Math.floor(Math.abs(S.pos) / 2)), 'manual ½'); }
  else if (k === 'e') moveStopBE();
  else if (k >= '1' && k <= '6') { $('#scSetup').value = SETUPS[+k - 1]; msg(`Setup: ${SETUPS[+k - 1]}`, 'ok'); }
});
$('#scSetup').addEventListener('change', e => e.target.blur());
$('#tabs').addEventListener('click', e => { if (e.target.dataset.tab === 'scalp') requestAnimationFrame(() => { drawChart(); renderJournal(); }); else stopPlay(); });
window.addEventListener('resize', () => { drawChart(); drawEquity(); });

newSession();
renderJournal();
window.ScalpLab = { generate, SCEN, BARS };
})();
