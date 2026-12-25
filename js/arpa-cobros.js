/**
 * Cobros dinámicos: filas editables (descripción + cantidad + valor unitario) con suma automática
 */
(function (global) {
  const stores = {};

  function getStore(id) {
    if (!stores[id]) stores[id] = { lines: [], seeded: false };
    return stores[id];
  }

  // Cantidad con decimales (287,25 m²); ítems viejos sin cantidad = 1.
  function parseCant(value) {
    if (global.ArpaPricing?.parseCantidad) return global.ArpaPricing.parseCantidad(value);
    const n = Number(String(value == null ? '' : value).trim().replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 1;
  }

  // Los cobros de ejemplo (instalación, visita técnica…) son de automatismos; otros oficios arrancan vacíos.
  function usesDefaultCobros() {
    const oficios = global.ArpaOficios?.getActiveOficiosFromSettings?.();
    if (!Array.isArray(oficios) || !oficios.length) return true;
    return oficios.indexOf('automatismos') !== -1;
  }

  function defaultPriceKeys() {
    return Object.keys(global.ArpaPricing?.DEFAULT_PRICE_LIST || {});
  }

  function isKnownConversion(cop, value) {
    const convert = global.ArpaPricing?.convertCop;
    const profiles = global.ArpaPricing?.COUNTRY_PROFILES;
    if (typeof convert !== 'function' || !profiles) return Number(value) === Number(cop);
    const val = Number(value);
    const original = Number(cop);
    if (val === original) return true;
    return Object.keys(profiles).some((code) => val === convert(original, code));
  }

  function inferDefaultKey(line) {
    const defaults = global.ArpaPricing?.DEFAULT_PRICE_LIST;
    if (!defaults || !line) return '';
    if (line.priceKey && defaults[line.priceKey]) return line.priceKey;
    const desc = String(line.desc || '').trim();
    for (let i = 0; i < defaultPriceKeys().length; i++) {
      const key = defaultPriceKeys()[i];
      const item = defaults[key];
      const labelKey = item.labelKey;
      const labels = [
        global.ArpaI18n?.t?.(labelKey),
        global.ArpaI18n?.translateIn?.(labelKey, 'es'),
        global.ArpaI18n?.translateIn?.(labelKey, 'en')
      ].filter(Boolean);
      if (desc && labels.indexOf(desc) !== -1) return key;
    }
    return '';
  }

  function attachPrecargadoMeta(line) {
    if (!line || line.userEdited) return line;
    const key = inferDefaultKey(line);
    if (!key) return line;
    const cop = Number(global.ArpaPricing.DEFAULT_PRICE_LIST[key].value);
    line.priceKey = key;
    if (line.valueCop == null || !Number.isFinite(Number(line.valueCop))) {
      line.valueCop = cop;
    }
    const val = Number(line.value);
    if (Number.isFinite(val) && val > 0 && !isKnownConversion(line.valueCop, val)) {
      line.userEdited = true;
    }
    return line;
  }

  function applyConvertedValue(line) {
    attachPrecargadoMeta(line);
    if (!line || line.userEdited) return line;
    if (line.valueCop == null || typeof global.ArpaPricing?.convertCop !== 'function') return line;
    line.value = global.ArpaPricing.convertCop(line.valueCop);
    return line;
  }

  function createLine(desc, value, meta) {
    const extra = meta || {};
    const line = {
      id: Date.now() + Math.random(),
      desc: desc || '',
      value: Number(value) || 0,
      cant: parseCant(extra.cant),
      valueCop: extra.valueCop != null ? Number(extra.valueCop) : null,
      userEdited: !!extra.userEdited,
      priceKey: extra.priceKey || ''
    };
    applyConvertedValue(line);
    return line;
  }

  function renderEditor(storeId) {
    const container = document.getElementById(`cobros-editor-${storeId}`);
    if (!container) return;
    const store = getStore(storeId);

    if (!store.lines.length) {
      container.innerHTML = store.suggest
        ? ''
        : '<p class="extra-items-empty">' + window.ArpaI18n.t('cobros.vacio') + '</p>';
      renderSuggestions(storeId);
      notifyChange(storeId);
      return;
    }

    container.innerHTML = store.lines.map((line, index) => `
      <div class="cobro-row" data-index="${index}">
        <div class="field cobro-desc-field">
          <label>${window.ArpaI18n.t('cobros.descripcion')}</label>
          <input type="text" class="cobro-desc" value="${escapeAttr(line.desc)}" placeholder="${escapeAttr(window.ArpaI18n.t('cobros.descripcion_placeholder'))}">
        </div>
        <div class="field cobro-cant-field">
          <label>${window.ArpaI18n.t('cobros.cantidad')}</label>
          <input type="number" class="cobro-cant" min="0.01" step="0.01" inputmode="decimal" value="${line.cant}" placeholder="1">
        </div>
        <div class="field cobro-valor-field">
          <label>${window.ArpaI18n.t('cobros.valor_cop', { moneda: window.ArpaPricing?.getDefaultCurrency?.() || 'COP' })}</label>
          <input type="number" class="cobro-valor" min="0" step="any" inputmode="decimal" value="${line.value || ''}" placeholder="0">
        </div>
        <button type="button" class="btn-quitar-extra cobro-remove" data-index="${index}" aria-label="${escapeAttr(window.ArpaI18n.t('cobros.quitar'))}">✕</button>
      </div>
    `).join('');

    container.querySelectorAll('.cobro-desc').forEach((input, i) => {
      input.addEventListener('input', () => {
        store.lines[i].desc = input.value;
        notifyChange(storeId);
      });
    });
    container.querySelectorAll('.cobro-cant').forEach((input, i) => {
      input.addEventListener('input', () => {
        if (!store.lines[i]) return;
        store.lines[i].cant = parseCant(input.value);
        notifyChange(storeId);
      });
    });
    container.querySelectorAll('.cobro-valor').forEach((input, i) => {
      input.addEventListener('input', () => {
        const line = store.lines[i];
        if (!line) return;
        const next = Number(input.value) || 0;
        line.value = next;
        if (line.valueCop != null && typeof global.ArpaPricing?.convertCop === 'function') {
          line.userEdited = next !== global.ArpaPricing.convertCop(line.valueCop);
        } else {
          line.userEdited = true;
        }
        notifyChange(storeId);
      });
    });
    container.querySelectorAll('.cobro-remove').forEach((btn) => {
      btn.addEventListener('click', () => removeLine(storeId, Number(btn.dataset.index)));
    });

    renderSuggestions(storeId);
    notifyChange(storeId);
  }

  function escapeAttr(str) {
    return String(str).replace(/"/g, '&quot;');
  }

  function syncFromEditor(storeId) {
    const store = getStore(storeId);
    const container = document.getElementById(`cobros-editor-${storeId}`);
    if (!container || !store.lines.length) return;
    container.querySelectorAll('.cobro-row').forEach((row, index) => {
      const line = store.lines[index];
      if (!line) return;
      const desc = row.querySelector('.cobro-desc');
      const valor = row.querySelector('.cobro-valor');
      const cant = row.querySelector('.cobro-cant');
      if (desc) line.desc = desc.value;
      if (cant) line.cant = parseCant(cant.value);
      if (valor) line.value = Number(valor.value) || 0;
    });
  }

  function addLine(storeId, desc = '', value = 0) {
    getStore(storeId).lines.push(createLine(desc, value));
    renderEditor(storeId);
  }

  function removeLine(storeId, index) {
    getStore(storeId).lines.splice(index, 1);
    renderEditor(storeId);
  }

  function getLines(storeId) {
    syncFromEditor(storeId);
    return getStore(storeId).lines
      .filter((l) => l.desc.trim() || l.value > 0)
      .map((l, index) => ({
        cod: `COBRO-${index + 1}`,
        nom: l.desc.trim() || window.ArpaI18n.t('cobros.item_generico'),
        pvp: Number(l.value) || 0,
        cant: parseCant(l.cant),
        tipo: 'cobro'
      }));
  }

  function getSubtotal(storeId) {
    return getLines(storeId).reduce((s, l) => s + l.pvp * l.cant, 0);
  }

  // Técnico nuevo (terminó la bienvenida con esta versión): los cobros de la lista de precios
  // no se cargan solos; salen como sugerencias "+ Visita $390" y no suman hasta que se tocan.
  // Quien ya usaba la app no tiene la marca y sigue igual que siempre.
  function usesSuggestions() {
    try {
      return localStorage.getItem('arpa_tecnico_nuevo') === 'true';
    } catch (e) {
      return false;
    }
  }

  function suggestionLabel(key, item, defaults) {
    return item.label || global.ArpaI18n?.t?.(defaults[key].labelKey) || key;
  }

  function formatMoney(value) {
    try {
      const out = global.ArpaPricing?.formatoPesos?.(value);
      if (out) return out;
    } catch (e) { /* ignore */ }
    return '$ ' + Number(value || 0).toLocaleString('es-CO');
  }

  function renderSuggestions(storeId) {
    const container = document.getElementById(`cobros-editor-${storeId}`);
    if (!container || !getStore(storeId).suggest) return;
    const list = global.ArpaPricing?.getPriceList?.();
    const defaults = global.ArpaPricing?.DEFAULT_PRICE_LIST;
    if (!list || !defaults) return;
    const used = new Set(getStore(storeId).lines.map((l) => l.priceKey).filter(Boolean));
    const keys = Object.keys(defaults).filter((key) => !used.has(key));
    if (!keys.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'cobros-sugerencias no-print';
    wrap.innerHTML = keys.map((key) => {
      const item = list[key] || {};
      return `<button type="button" class="cobro-sugerencia" data-sugerencia="${escapeAttr(key)}">+ ${escapeHtml(suggestionLabel(key, item, defaults))} ${escapeHtml(formatMoney(item.value))}</button>`;
    }).join('');
    wrap.querySelectorAll('[data-sugerencia]').forEach((btn) => {
      btn.addEventListener('click', () => addSuggestion(storeId, btn.getAttribute('data-sugerencia')));
    });
    container.appendChild(wrap);
  }

  function addSuggestion(storeId, key) {
    const list = global.ArpaPricing?.getPriceList?.();
    const defaults = global.ArpaPricing?.DEFAULT_PRICE_LIST;
    if (!list || !defaults || !defaults[key]) return;
    const item = list[key] || {};
    getStore(storeId).lines.push(createLine(suggestionLabel(key, item, defaults), item.value, {
      priceKey: key,
      valueCop: defaults[key].value,
      userEdited: !!item.userEdited
    }));
    renderEditor(storeId);
    try {
      global.dispatchEvent(new CustomEvent('arpa:cobro-agregado', { detail: { storeId, key } }));
    } catch (e) { /* ignore */ }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /**
   * Al terminar la bienvenida: si lo único puesto son los cobros sembrados sin tocar,
   * se quitan para que el técnico nuevo arranque con sugerencias.
   */
  function resetToSuggestions(storeId) {
    const store = getStore(storeId);
    syncFromEditor(storeId);
    const untouched = store.lines.every((l) => l.priceKey && !l.userEdited);
    if (!untouched) return false;
    store.lines = [];
    store.seeded = false;
    seedFromPriceList(storeId);
    return true;
  }

  /** Cotización nueva: quita los cobros puestos y vuelve a sembrar los de la lista. */
  function reset(storeId) {
    const store = getStore(storeId);
    store.lines = [];
    store.seeded = false;
    seedFromPriceList(storeId);
  }

  function seedFromPriceList(storeId) {
    const store = getStore(storeId);
    if (store.seeded) {
      if (store.lines.length) refreshPrecargadoValues(storeId);
      else if (store.suggest) renderEditor(storeId);
      return;
    }
    if (usesSuggestions()) {
      // Lo que ya esté puesto (borrador, historial) se deja como está.
      store.suggest = true;
      store.seeded = true;
      if (store.lines.length) refreshPrecargadoValues(storeId);
      else renderEditor(storeId);
      return;
    }
    if (!usesDefaultCobros()) {
      store.seeded = true;
      renderEditor(storeId);
      return;
    }
    const list = global.ArpaPricing?.getPriceList?.();
    const defaults = global.ArpaPricing?.DEFAULT_PRICE_LIST;
    if (!list || !defaults) return;
    store.lines = Object.keys(defaults).filter((key) => !defaults[key].sugerida).map((key) => {
      const item = list[key] || {};
      return createLine(item.label || global.ArpaI18n?.t?.(defaults[key].labelKey) || key, item.value, {
        priceKey: key,
        valueCop: defaults[key].value,
        userEdited: !!item.userEdited
      });
    });
    store.seeded = true;
    renderEditor(storeId);
  }

  function refreshPrecargadoValues(storeId) {
    const store = getStore(storeId);
    if (!store.lines.length) return;
    const list = global.ArpaPricing?.getPriceList?.() || {};
    store.lines.forEach((line) => {
      attachPrecargadoMeta(line);
      const key = line.priceKey;
      const known = (line.valueCop != null && isKnownConversion(line.valueCop, line.value))
        || (key && global.ArpaPricing?.isKnownConvertedPrice?.(
          global.ArpaPricing.DEFAULT_PRICE_LIST[key]?.value,
          line.value
        ));
      if (known) line.userEdited = false;
      if (key && list[key]?.userEdited && !known) {
        line.userEdited = true;
        line.value = Number(list[key].value) || line.value;
        return;
      }
      if (line.userEdited && !known) return;
      line.userEdited = false;
      applyConvertedValue(line);
      if (key && list[key]?.label) {
        line.desc = list[key].label;
      }
    });
    renderEditor(storeId);
  }

  function refreshDefaultLabels(storeId) {
    const store = getStore(storeId);
    if (!store.seeded || !store.lines.length) return;
    const defaults = global.ArpaPricing?.DEFAULT_PRICE_LIST;
    const i18n = global.ArpaI18n;
    if (!defaults || !i18n?.translateIn || !i18n?.getLang) return;
    const currentLang = i18n.getLang();
    Object.values(defaults).forEach((item) => {
      const esLabel = i18n.translateIn(item.labelKey, 'es');
      const enLabel = i18n.translateIn(item.labelKey, 'en');
      const newLabel = currentLang === 'en' ? enLabel : esLabel;
      const oldLabel = currentLang === 'en' ? esLabel : enLabel;
      store.lines.forEach((line) => {
        if (line.desc === oldLabel) line.desc = newLabel;
      });
    });
    renderEditor(storeId);
  }

  function setLines(storeId, rawLines) {
    const store = getStore(storeId);
    store.lines = (rawLines || []).map(function (l) {
      return createLine(l.desc || l.nom || '', l.value != null ? l.value : (l.pvp || 0), {
        cant: l.cant,
        valueCop: l.valueCop,
        userEdited: !!l.userEdited,
        priceKey: l.priceKey || ''
      });
    });
    // Líneas puestas a mano (historial, borrador): no volver a sembrar los cobros de ejemplo encima.
    store.seeded = true;
    if (store.lines.length) refreshPrecargadoValues(storeId);
    else renderEditor(storeId);
  }

  function notifyChange(storeId) {
    if (storeId === 'cot') global.ArpaCotizacion?.renderTablaCot?.(false);
  }

  function init(storeId) {
    const btn = document.getElementById(`btn-cobros-add-${storeId}`);
    btn?.addEventListener('click', () => addLine(storeId));
    renderEditor(storeId);
  }

  global.ArpaCobros = {
    init,
    addLine,
    removeLine,
    getLines,
    setLines,
    getSubtotal,
    seedFromPriceList,
    reset,
    addSuggestion,
    usesSuggestions,
    resetToSuggestions,
    refreshPrecargadoValues,
    refreshDefaultLabels,
    renderEditor,
    syncFromEditor
  };

  global.agregarCobroItem = (storeId) => addLine(storeId || 'cot');
})(window);
