/**
 * Video de entrega (22-dic-2026): el enlace del campo "Video de entrega" sale en el PDF del
 * Informe de servicio como botón tocable + QR, y dentro del mensaje de WhatsApp.
 * Antes el módulo arpa-informe-hoja.js nunca leía el campo: el cliente recibía el PDF sin video.
 * node --test tests/informe-video-entrega.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

function fakeDoc(campos) {
  return {
    readyState: 'loading',
    body: null,
    getElementById: (id) => (id in campos ? { id, value: campos[id] } : null),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, setAttribute() {} }),
    fonts: null
  };
}

function cargar(rel, campos, extra = {}) {
  const document = fakeDoc(campos);
  const g = {
    console, document, URL, Date, JSON, Math, String, Number, Object, Array, Promise, RegExp,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener() {},
    ...extra
  };
  g.window = g;
  g.globalThis = g;
  vm.createContext(g);
  vm.runInContext(read(rel), g);
  return g;
}

const datosBase = (video) => ({
  empresa: { nombre: 'Portones Demo SAS', nit: '', tel: '3000000000', web: '', direccion: '', logo: '' },
  numero: 'AP-043', fecha: new Date(2026, 11, 22), tipoServicio: 'Instalación', tipoValor: 'instalacion',
  puertas: [], esPuerta: false, cliente: { nombre: 'Edificio Demo', nit: '', tel: '', direccion: '' },
  ancho: '', alto: '', material: '', marca: '', referencia: '', voltaje: '', serie: '', fotoPlaca: '',
  proxMant: '', accesorios: [], tecnico: 'Técnico Demo', obs: [], fotosAntes: [], fotosDespues: [],
  pruebas: null, garantia: [], firmaCliente: '', firmaTecnico: '', resena: '', video
});

test('el Informe lee el enlace del video del formulario (y le pone https si falta)', () => {
  const g = cargar('js/arpa-informe-hoja.js', { 'formato-video-url': 'https://youtu.be/abc123' });
  assert.equal(g.ArpaInformeHoja.leerDatos().video, 'https://youtu.be/abc123');
  const g2 = cargar('js/arpa-informe-hoja.js', { 'formato-video-url': 'drive.google.com/file/d/xyz/view' });
  assert.equal(g2.ArpaInformeHoja.leerDatos().video, 'https://drive.google.com/file/d/xyz/view');
});

test('un enlace vacío o inválido no deja nada en el Informe', () => {
  for (const malo of ['', '   ', 'hola', 'javascript:alert(1)']) {
    const g = cargar('js/arpa-informe-hoja.js', { 'formato-video-url': malo });
    assert.equal(g.ArpaInformeHoja.leerDatos().video, '', JSON.stringify(malo));
  }
});

test('con video: el PDF trae el botón "Ver video de entrega" como enlace tocable y el QR', () => {
  const g = cargar('js/arpa-informe-hoja.js', {});
  const url = 'https://drive.google.com/file/d/ABC/view';
  const html = g.ArpaInformeHoja.buildHtml(datosBase(url), '', 'data:image/png;base64,QQ==');
  assert.match(html, /Video de entrega/);
  assert.match(html, /Ver video de entrega/);
  assert.ok(html.includes('data-link="' + url + '"'), 'el botón lleva el enlace (queda tocable en el PDF)');
  assert.match(html, /class="qr"><img src="data:image\/png;base64,QQ==">Escanee/);
});

test('sin video: el Informe queda como antes (sin bloque de video)', () => {
  const g = cargar('js/arpa-informe-hoja.js', {});
  const html = g.ArpaInformeHoja.buildHtml(datosBase(''), '', '');
  assert.doesNotMatch(html, /Ver video de entrega/);
  assert.doesNotMatch(html, /Video de entrega/);
});

test('el enlace se escapa en el HTML (no se puede colar código)', () => {
  const g = cargar('js/arpa-informe-hoja.js', {});
  const html = g.ArpaInformeHoja.buildHtml(datosBase('https://x.com/a"><script>alert(1)</script>'), '', '');
  assert.doesNotMatch(html, /<script>alert/);
});

function waMsg(campos, extra) {
  return cargar('js/arpa-whatsapp.js', {
    'formato-cliente-nombre': 'Edificio Boulevar', 'numero-formato': 'AP-043', 'formato-fecha': '2026-12-22', ...campos
  }, { ArpaBrand: { getSettings: () => ({ companyName: 'Portones Demo SAS' }) }, ...extra }).ArpaWhatsApp.buildFormatoMessage();
}

test('WhatsApp: con video, el mensaje trae el enlace', () => {
  const m = waMsg({ 'formato-video-url': 'https://youtu.be/abc123' });
  assert.match(m, /formato de servicio N°AP-043/);
  assert.match(m, /Video de entrega: https:\/\/youtu\.be\/abc123$/);
});

test('WhatsApp: sin video o con enlace malo, el mensaje queda igual que antes', () => {
  const sin = waMsg({});
  assert.doesNotMatch(sin, /Video de entrega/);
  assert.equal(waMsg({ 'formato-video-url': 'basura' }), sin);
});

test('WhatsApp: documento en inglés dice "Delivery video"', () => {
  const m = waMsg({ 'formato-video-url': 'https://youtu.be/abc123' }, {
    ArpaDocLang: { isEnglish: () => true, shareMessage: () => 'Hi Edificio, here is Work Order #AP-043.', date: (x) => x }
  });
  assert.match(m, /Delivery video: https:\/\/youtu\.be\/abc123$/);
});
