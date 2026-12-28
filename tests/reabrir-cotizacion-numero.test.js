/**
 * Reabrir una cotización del historial conserva su número (21-dic-2026).
 * Antes "Aceptar" sacaba un número nuevo y la cotización quedaba repetida (251 → 252).
 * node --test tests/reabrir-cotizacion-numero.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'arpa-historial.js'), 'utf8');

function cargar(respuestaConfirm) {
  const els = {};
  const getEl = (id) => (els[id] ||= { id, value: '', style: {}, hidden: false, innerHTML: '', textContent: '' });
  const store = {};
  const llamadas = { nuevoCotNumero: 0, scheduleDraft: 0, confirms: [] };
  const global = {
    console,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    confirm: (m) => { llamadas.confirms.push(m); return respuestaConfirm; },
    ArpaCotizacion: {
      nuevoCotNumero: () => { llamadas.nuevoCotNumero += 1; getEl('numero-cot').value = 'AP-COT-999'; },
      scheduleCotDraftSave: () => { llamadas.scheduleDraft += 1; }
    },
    ArpaI18n: { getLang: () => 'es' },
    fechaLocalISO: (d) => d.toISOString().slice(0, 10)
  };
  const sb = {
    console,
    window: global,
    document: {
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {}
    },
    localStorage: global.localStorage,
    setTimeout: () => 0,
    clearTimeout() {},
    Date, JSON, Math, String, Number, Object, Array, Promise, RegExp, Intl, Set, Map
  };
  sb.global = global;
  sb.globalThis = global;
  Object.assign(global, sb);
  vm.createContext(sb);
  vm.runInContext(src, sb);
  return { sb, getEl, llamadas, api: sb.window.ArpaHistorial };
}

test('Aceptar (lo normal): conserva el número, no pide uno nuevo ni cambia la fecha', () => {
  const { getEl, llamadas, api } = cargar(true);
  getEl('numero-cot').value = 'AP-COT-251';
  getEl('cot-fecha').value = '2026-12-10';
  const copia = api.ofrecerCotizacionNueva('AP-COT-251');
  assert.equal(copia, false);
  assert.equal(getEl('numero-cot').value, 'AP-COT-251');
  assert.equal(getEl('cot-fecha').value, '2026-12-10');
  assert.equal(llamadas.nuevoCotNumero, 0);
  assert.match(llamadas.confirms[0], /conserva su número/);
});

test('Cancelar: copia nueva, fecha de hoy y SIN gastar número (se asigna al guardar)', () => {
  const { getEl, llamadas, api } = cargar(false);
  getEl('numero-cot').value = 'AP-COT-251';
  getEl('cot-fecha').value = '2026-12-10';
  const copia = api.ofrecerCotizacionNueva('AP-COT-251');
  assert.equal(copia, true);
  assert.equal(getEl('numero-cot').value, '');
  assert.equal(llamadas.nuevoCotNumero, 0);
  assert.notEqual(getEl('cot-fecha').value, '2026-12-10');
  assert.ok(getEl('cot-validez').value);
  assert.equal(llamadas.scheduleDraft, 1);
});
