/**
 * Precios de instalación de Arlen (25-dic-2026): Medellín casco urbano / zona rural.
 * node --test tests/precios-instalacion-25dic.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

function load() {
  const store = {};
  const win = {
    console, Intl, navigator: { language: 'es-CO' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: () => null },
    ArpaI18n: { t: (k) => k, translateIn: (k) => k, getLang: () => 'es' }
  };
  win.window = win; vm.createContext(win);
  vm.runInContext(read('js/arpa-pricing.js'), win);
  vm.runInContext(read('js/arpa-cobros.js'), win);
  return win;
}

const TABLA = {
  instalacion: 650000, instalacionCorredizaRural: 750000,
  instalacionBatiente: 750000, instalacionBatienteRural: 850000,
  instalacionLevadiza: 550000, instalacionLevadizaRural: 650000,
  instalacionSeccional: 750000, instalacionSeccionalRural: 850000,
  instalacionBarrera: 750000, instalacionBarreraRural: 850000,
  instalacionTecho: 650000, instalacionTechoRural: 750000,
  instalacionVidrio: 950000, instalacionVidrioRural: 1050000
};

test('la lista de precios trae la tabla nueva de instalación', () => {
  const d = load().ArpaPricing.DEFAULT_PRICE_LIST;
  for (const [k, v] of Object.entries(TABLA)) assert.strictEqual(d[k] && d[k].value, v, k);
});

test('solo "Instalación" se siembra; el resto son sugerencias; siguen los 5 cobros de ejemplo', () => {
  const w = load();
  w.ArpaCobros.seedFromPriceList('cot');
  const lines = w.ArpaCobros.getLines('cot');
  assert.strictEqual(lines.length, 5);
  assert.strictEqual(lines[0].pvp, 650000);
});

test('cada clave nueva tiene nombre en español e inglés', () => {
  const src = read('js/arpa-i18n.js');
  const n = (src.match(/'pricing\.default\.instalacion_[a-z_]+':/g) || []).length;
  assert.strictEqual(n, 13 * 2);
});

test('no quedan los precios viejos de instalación (350000) ni cambió otro cobro', () => {
  const d = load().ArpaPricing.DEFAULT_PRICE_LIST;
  assert.notStrictEqual(d.instalacion.value, 350000);
  assert.deepStrictEqual([d.visitaTecnica.value, d.mantenimiento.value, d.reparacion.value, d.manoObra.value], [85000, 120000, 150000, 65000]);
});
