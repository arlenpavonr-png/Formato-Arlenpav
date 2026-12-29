// Señal muy débil (28-dic-2026): el servidor ni contesta ni falla. La app no se puede quedar esperando.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('index.html no tiene nada externo que frene la pantalla', () => {
  const html = leer('index.html');
  assert.ok(!/@import\s+url\(['"]?https/.test(html), 'letras con @import');
  assert.ok(!/<link[^>]+rel="stylesheet"[^>]+href="https/.test(html), 'hoja de estilos externa');
  (html.match(/<script[^>]+src="https:[^>]*>/g) || []).forEach((s) => assert.ok(/\sasync\s/.test(s), s));
});

test('la licencia guardada tiene tiempo máximo de espera', () => {
  const html = leer('index.html');
  const ms = Number((html.match(/LICENSE_WAIT_MS = (\d+)/) || [])[1]);
  assert.ok(ms >= 3000 && ms <= 6000, 'LICENSE_WAIT_MS = ' + ms);
});

test('el número siguiente sale con el contador local si la nube no contesta', async () => {
  const datos = { arpa_suite_license_code: 'ARPA-PRO-X' };
  const localStorage = { getItem: (k) => (k in datos ? datos[k] : null), setItem: (k, v) => { datos[k] = String(v); }, removeItem: (k) => { delete datos[k]; } };
  const ctx = { localStorage, console, setTimeout: (f, ms) => setTimeout(f, ms / 100), clearTimeout, ArpaCloudSync: { obtenerSiguienteNumeroCloud: () => new Promise(() => {}) } };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInNewContext(leer('js/arpa-numeracion.js'), ctx);
  const r = await ctx.ArpaNumeracion.nextNumberAsync('cot', '');
  assert.ok(r.sequence >= 1 && r.sincronizado === false, JSON.stringify(r));
});

test('el informe en PDF no depende de que la página termine de cargar', () => {
  const js = leer('js/arpa-informe-hoja.js');
  assert.ok(/DOMContentLoaded', \(\) => setTimeout\(unaVez/.test(js));
  ['js/arpa-informe-hoja.js', 'js/arpa-pdf-captura.js'].forEach((f) => assert.ok(!/await (document|cloneDoc)\.fonts\.ready/.test(leer(f)), f));
});

test('"+ NUEVO N°" del informe limpia antes de esperar el número, no después', () => {
  const html = leer('index.html');
  const fn = html.slice(html.indexOf('async function nuevoNumero()'), html.indexOf('// Al cargar, mostrar el número actual'));
  assert.equal(fn.split('clearFormatoDocumentFields(').length, 2);
  assert.ok(fn.indexOf('clearFormatoDocumentFields(') < fn.indexOf('await pedido'));
});
