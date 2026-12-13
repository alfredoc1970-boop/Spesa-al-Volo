'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, HTML, SW } = require('./estrai');

/* ---------- somme in centesimi ---------- */
test('parsePrice: euro in centesimi interi, niente errori di virgola mobile', () => {
  const { parsePrice } = load(['parsePrice']);
  assert.equal(parsePrice('1,10'), 110);
  assert.equal(parsePrice('0,29'), 29);
  assert.equal(parsePrice('€ 4,35'), 435);
  assert.equal(parsePrice('12345,99'), 1234599);
  assert.equal(parsePrice('2'), 200);
  assert.equal(parsePrice('0'), null);
  assert.equal(parsePrice('1,234'), null);
  assert.equal(parsePrice('abc'), null);
  assert.equal(parsePrice(''), null);
});

test('totals: somma prezzo × quantità, ignora le righe tolte', () => {
  const cart = [
    { price: 110, qty: 3 }, { price: 29, qty: 7 }, { price: 199, qty: 0 }, { price: 1, qty: 1 }
  ];
  const { totals } = load(['totals'], { cart });
  assert.deepEqual(JSON.parse(JSON.stringify(totals())), { cents: 330 + 203 + 1, pz: 11, rows: 3 });
});

test('totals: mille righe da 0,10 € fanno esattamente 100,00 €', () => {
  const cart = Array.from({ length: 1000 }, () => ({ price: 10, qty: 1 }));
  const { totals } = load(['totals'], { cart });
  assert.equal(totals().cents, 10000);
});

/* ---------- controllo scontrino ---------- */
const RC = ['RC_PAY', 'RC_ROUND', 'RC_TOTAL', 'RC_SKIP', 'RC_DISC', 'rcFixDigits', 'rcAmount', 'rcSplit', 'rcQty', 'rcRepair',
            'parseReceipt', 'rcNormLine', 'rcDice', 'rcTokens', 'rcTokMatch', 'rcSim', 'matchReceipt'];

test('rcAmount e rcSplit: importi letti dall\'OCR', () => {
  const r = load(RC);
  assert.equal(r.rcAmount('1,29'), 129);
  assert.equal(r.rcAmount('-0,50'), -50);
  assert.equal(r.rcAmount('l,O9'), 109);            // l → 1, O → 0
  assert.equal(r.rcAmount('abc'), null);
  assert.deepEqual({ ...r.rcSplit('LATTE INTERO 1L   1,29') }, { desc: 'LATTE INTERO 1L', amount: 129 });
  assert.equal(r.rcSplit('IVA 10,00%').amount, null);
});

test('parseReceipt + matchReceipt: scontrino che torna col conto', () => {
  const r = load(RC);
  const lines = ['DESCRIZIONE PREZZO (EUR)', 'LATTE INTERO 1L 1,29', 'PANE COMUNE 2,10', 'BISCOTTI FROLLINI 1,99', 'TOTALE COMPLESSIVO 5,38', 'CONTANTI 10,00'];
  const parsed = r.parseReceipt(lines, 538);
  assert.equal(parsed.total, 538);
  const cart = [
    { id: 'a', name: 'Latte intero 1 L', price: 129, qty: 1 },
    { id: 'b', name: 'Pane comune', price: 210, qty: 1 },
    { id: 'c', name: 'Biscotti frollini', price: 199, qty: 1 }
  ];
  const m = r.matchReceipt(parsed.items, cart);
  assert.equal(m.ok.length, 3);
  assert.equal(m.price.length + m.double.length + m.extra.length + m.missing.length, 0);
  assert.equal(m.overpaid, 0);
});

test('matchReceipt: prezzo diverso in cassa e articolo battuto due volte', () => {
  const r = load(RC);
  const lines = ['DESCRIZIONE PREZZO (EUR)', 'LATTE INTERO 1L 1,49', 'PANE COMUNE 2,10', 'PANE COMUNE 2,10', 'TOTALE COMPLESSIVO 5,69'];
  const parsed = r.parseReceipt(lines, 339);
  const cart = [
    { id: 'a', name: 'Latte intero 1 L', price: 129, qty: 1 },
    { id: 'b', name: 'Pane comune', price: 210, qty: 1 }
  ];
  const m = r.matchReceipt(parsed.items, cart);
  assert.equal(m.price.length, 1, 'il latte è stato battuto a un prezzo diverso');
  assert.equal(m.price[0].diff, 20);
  assert.equal(m.double.length, 1, 'il pane è stato battuto due volte');
  assert.equal(m.overpaid, 20 + 210);
});

/* ---------- ripristino del backup ---------- */
const good = () => ({
  stores: [{ id: 's1', name: 'Conad Via Firenze', addr: '', lat: 42.46, lon: 14.21, osm: 'node/1', used: 1 }],
  catalogs: { s1: { '8001234567890': { name: 'Latte', price: 129, t: 1, offer: { since: '2026-12-01', until: '2026-12-15', regular: 149 } } }, _: {} },
  cur: 's1',
  settings: { budget: 5000, allergens: ['milk'], sound: true },
  list: [{ id: 'x1', text: 'Pane', manual: false, code: null }],
  history: [{ id: 'h1', date: '2026-12-10T10:00:00.000Z', store: 'Conad', storeId: 's1', total: 258, pz: 2, rows: 1, budget: 0, receipt: null,
              items: [{ code: '8001234567890', name: 'Latte', qty: 2, price: 129 }] }],
  cart: [{ id: 'l1', code: '8001234567890', show: '8001234567890', name: 'Latte', price: 129, qty: 1, kind: 'ean', plu: null, n: 1, offer: '2026-12-15' }]
});

test('cleanBackup: un backup corretto passa intero', () => {
  const { cleanBackup } = load(['cleanBackup']);
  const out = JSON.parse(JSON.stringify(cleanBackup(good())));
  assert.equal(out.dropped, 0);
  assert.equal(out.stores.length, 1);
  assert.equal(out.cur, 's1');
  assert.deepEqual(out.catalogs.s1['8001234567890'].offer, { since: '2026-12-01', until: '2026-12-15', regular: 149 });
  assert.equal(out.history[0].items.length, 1);
  assert.equal(out.history[0].total, 258);
  assert.equal(out.cart[0].offer, '2026-12-15');
  assert.deepEqual(out.settings.allergens, ['milk']);
});

test('cleanBackup: non è un backup → null', () => {
  const { cleanBackup } = load(['cleanBackup']);
  assert.equal(cleanBackup(null), null);
  assert.equal(cleanBackup([]), null);
  assert.equal(cleanBackup('ciao'), null);
});

test('cleanBackup: scarta voci rotte invece di rompere lo storico', () => {
  const { cleanBackup } = load(['cleanBackup']);
  const d = good();
  d.history.push({ id: 'h2', date: '2026-12-11T10:00:00Z' });                                    // manca items
  d.history.push({ id: 'h3', date: 'ieri', items: [] });                                         // data non valida
  d.history.push({ id: 'h4', date: '2026-12-12T10:00:00Z', items: [{ name: 'X', qty: 1, price: '1,00' }, { name: 'Y', qty: 1, price: 100 }] });
  d.catalogs.s1['123'] = { name: 'Rotto', price: 1.5 };                                         // prezzo non in centesimi
  d.catalogs.s1['456'] = { name: 'Negativo', price: -5 };
  d.cart.push({ id: 'l2', code: 'x', name: 'Q', price: 100, qty: -1 });
  d.stores.push({ id: 's2' });                                                                   // senza nome
  d.list.push({ text: '' }, 'stringa');
  const out = cleanBackup(d);
  assert.equal(out.history.length, 2);
  assert.equal(out.history[1].items.length, 1, 'tiene la riga buona di h4');
  assert.equal(out.history[1].total, 100, 'senza totale valido lo ricalcola dalle righe');
  assert.deepEqual(Object.keys(out.catalogs.s1), ['8001234567890']);
  assert.equal(out.cart.length, 1);
  assert.equal(out.stores.length, 1);
  assert.equal(out.list.length, 1);
  assert.equal(out.dropped, 2 + 1 + 2 + 1 + 1 + 2);
});

test('cleanBackup: chiavi pericolose e campi annidati non passano', () => {
  const { cleanBackup } = load(['cleanBackup']);
  const d = JSON.parse('{"stores":[{"id":"__proto__","name":"x"},{"id":"s1","name":"ok","extra":{"a":1},"__proto__":{"evil":1}}],' +
                       '"catalogs":{"__proto__":{"1":{"name":"a","price":1}},"s1":{"constructor":{"name":"a","price":1}}},' +
                       '"settings":{"__proto__":{"budget":1},"budget":"tanto","big":true},"history":[],"list":[],"cart":[],"cur":"__proto__"}');
  const out = cleanBackup(d);
  assert.equal(out.stores.length, 1);
  assert.equal(out.stores[0].extra, undefined);
  assert.equal(({}).evil, undefined);
  assert.ok(!Object.prototype.hasOwnProperty.call(out.catalogs, '__proto__'));
  assert.deepEqual(Object.keys(out.catalogs.s1), []);
  assert.equal(out.settings.budget, undefined);
  assert.equal(out.settings.big, true);
  assert.equal(out.cur, null);
});

test('cleanBackup: limiti di lunghezza', () => {
  const { cleanBackup } = load(['cleanBackup']);
  const d = good();
  d.stores[0].name = 'N'.repeat(500);
  d.list = Array.from({ length: 800 }, (_, i) => ({ id: 'i' + i, text: 'voce ' + i }));
  const out = cleanBackup(d);
  assert.equal(out.stores[0].name.length, 50);
  assert.equal(out.list.length, 500);
  assert.equal(out.dropped, 300);
});

/* ---------- CSV ---------- */
test('csvCell: le celle che sembrano formule non vengono eseguite da Excel', () => {
  const { csvCell } = load(['csvCell']);
  assert.equal(csvCell('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(csvCell('+39 123'), '"\'+39 123"');
  assert.equal(csvCell('-sconto'), '"\'-sconto"');
  assert.equal(csvCell('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(csvCell('\tx'), '"\'\tx"');
  assert.equal(csvCell('Latte "Alta Qualità"'), '"Latte ""Alta Qualità"""');
  assert.equal(csvCell(1.29), '1,29');
  assert.equal(csvCell(-0.5), '-0,5', 'i numeri negativi restano numeri');
  assert.equal(csvCell(null), '""');
});

/* ---------- cache schede prodotto ---------- */
test('prunePinfo: tiene le 500 schede più recenti', () => {
  const { prunePinfo } = load(['prunePinfo']);
  const map = {};
  for(let i = 0; i < 520; i++) map['c' + i] = { t: i };
  assert.equal(prunePinfo(map, 500), 20);
  assert.equal(Object.keys(map).length, 500);
  assert.ok(!('c0' in map) && !('c19' in map) && 'c20' in map && 'c519' in map);
  assert.equal(prunePinfo(map, 500), 0);
});

/* ---------- service worker ---------- */
test('sw.js: la cache dei componenti è versionata', () => {
  const v = SW.match(/const VERSION = '([^']+)'/);
  assert.ok(v && v[1] !== 'v1', 'VERSION va cambiata a ogni rilascio');
  assert.match(SW, /const SHELL = 'sav-shell-' \+ VERSION/);
  assert.match(SW, /k\.startsWith\('sav-'\) && !keep\.includes\(k\)/, 'activate deve cancellare le cache vecchie');
});

test('sw.js e pagina usano lo stesso nome della cache OCR', () => {
  const v = SW.match(/const OCR_VERSION = '([^']+)'/)[1];
  assert.ok(HTML.includes("caches.open('sav-ocr-" + v + "')"), 'index.html controlla la cache OCR con un nome diverso da sw.js');
});

/* ---------- andamento dei prezzi ---------- */
const DAY = 86400000, NOW = Date.parse('2026-12-13T10:00:00Z');
const spesa = (daysAgo, storeId, items) => ({ id: 'h' + daysAgo, date: new Date(NOW - daysAgo * DAY).toISOString(), storeId, items });

test('priceIndex: acquisti per codice, in ordine di data, senza righe senza codice', () => {
  const { priceIndex } = load(['priceIndex']);
  const idx = priceIndex([
    spesa(5, 's1', [{ code: '800', name: 'Latte', qty: 1, price: 129 }, { code: '', name: 'Mele', qty: 1, price: 250 }]),
    spesa(40, 's1', [{ code: '800', name: 'Latte', qty: 2, price: 119 }]),
    { id: 'rotta', date: 'boh', items: [{ code: '800', price: 1 }] }
  ]);
  assert.equal(idx.size, 1);
  assert.deepEqual([...idx.get('800').map(p => p.price)], [119, 129]);
});

test('priceTrend: confronto col prezzo di almeno tre settimane fa, stesso negozio prima', () => {
  const { priceIndex, priceTrend, trendText } = load(['priceIndex', 'TREND_MIN_DAYS', 'priceTrend', 'trendText']);
  const idx = priceIndex([
    spesa(35, 's1', [{ code: '800', qty: 1, price: 119 }]),
    spesa(30, 's2', [{ code: '800', qty: 1, price: 99 }]),
    spesa(10, 's1', [{ code: '800', qty: 1, price: 125 }])        // troppo recente per fare da riferimento
  ]);
  const tr = priceTrend(idx.get('800'), 129, 's1', NOW);
  assert.equal(tr.ref, 119);
  assert.equal(tr.pct, 8);
  assert.equal(tr.sameStore, true);
  assert.deepEqual([...tr.series], [119, 125, 129]);
  assert.equal(trendText(tr, NOW), 'Il mese scorso 1,19 €, +8%');
  const other = priceTrend(idx.get('800'), 129, 's9', NOW);       // negozio senza storico: uso tutti
  assert.equal(other.ref, 99); assert.equal(other.sameStore, false);
  assert.equal(priceTrend(idx.get('800'), 129, 's1', NOW - 20 * DAY), null, 'nessun acquisto abbastanza vecchio');
  assert.equal(priceTrend(undefined, 129, 's1', NOW), null);
});

test('trendText: prezzo uguale, ribasso e mesi lontani', () => {
  const { trendText } = load(['trendText']);
  assert.equal(trendText({ ref: 200, pct: 0, days: 30, t: NOW - 30 * DAY }, NOW), 'Stesso prezzo del mese scorso (2,00 €)');
  assert.equal(trendText({ ref: 250, pct: -12, days: 30, t: NOW - 30 * DAY }, NOW), 'Il mese scorso 2,50 €, −12%');
  assert.equal(trendText({ ref: 250, pct: 4, days: 70, t: Date.parse('2026-10-04T10:00:00Z') }, NOW), 'A ottobre 2,50 €, +4%');
  assert.equal(trendText({ ref: 250, pct: 0, days: 70, t: Date.parse('2026-10-04T10:00:00Z') }, NOW), 'Stesso prezzo di ottobre (2,50 €)');
  assert.equal(trendText({ ref: 250, pct: 4, days: 400, t: Date.parse('2025-11-04T10:00:00Z') }, NOW), 'A novembre 2025 2,50 €, +4%');
});

/* ---------- lista da inviare ---------- */
test('listShareText: prima quello che manca, poi il già preso', () => {
  const { listShareText } = load(['listShareText']);
  assert.equal(listShareText([{ text: 'Latte', done: false }, { text: 'Pane', done: true }, { text: 'Uova', done: false }]),
    '🛒 Lista della spesa\n\n▫️ Latte\n▫️ Uova\n\nGià preso:\n✅ Pane');
  assert.equal(listShareText([{ text: 'Latte', done: false }]), '🛒 Lista della spesa\n\n▫️ Latte');
});

/* ---------- lettore di codici in un file a parte ---------- */
test('motore ZXing fuori da index.html e nella cache del service worker', () => {
  const fs = require('node:fs'), path = require('node:path');
  assert.ok(!HTML.includes('id="zx-wasm"'), 'il wasm non deve più essere incorporato');
  assert.ok(HTML.length < 400000, 'index.html deve restare leggero');
  const wasm = fs.readFileSync(path.join(__dirname, '..', 'lib', 'zxing_reader.wasm'));
  assert.deepEqual([...wasm.subarray(0, 4)], [0, 0x61, 0x73, 0x6d], 'lib/zxing_reader.wasm deve essere un modulo WebAssembly');
  for(const f of ['lib/zxing-wasm.js', 'lib/zxing_reader.wasm']) assert.ok(SW.includes("'" + f + "'"), f + ' manca dalla cache di sw.js');
});
