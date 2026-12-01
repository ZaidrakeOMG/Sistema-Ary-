(() => {
  const $app = document.getElementById('app');
  if (!$app) {
    document.body.innerHTML = `
      <div class="container my-4">
        <div class="alert alert-danger">
          No existe el contenedor <b>#app</b>. Revisa aprobar.html
        </div>
      </div>`;
    return;
  }

  const PASS = 'ary2903';

  const CHECKLIST_SECTIONS = [
    {
      code: 'JG_PUNTOS_REVISION',
      aliases: ['JG_PUNTOS_REVISION'],
      title: 'JG - PUNTOS DE REVISION',
      icon: 'bi-clipboard-check'
    },
    {
      code: 'REVISION_FUNCIONAMIENTO_ES',
      aliases: ['REVISION_FUNCIONAMIENTO_ES', 'ES_FUNC'],
      title: 'REVISION FUNCIONAMIENTO E.S.',
      icon: 'bi-fuel-pump'
    }
  ];

  const OTHER_SECTION = { code: '__OTROS__', title: 'Otros checklists', icon: 'bi-folder2-open' };

  function askPasswordMasked() {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText = `
        position:fixed; inset:0; z-index:9999;
        background:rgba(0,0,0,.6);
        display:flex; align-items:center; justify-content:center;
        padding:16px;
      `;

      overlay.innerHTML = `
        <div style="
          width:min(420px, 100%);
          background:#111;
          color:#fff;
          border:1px solid rgba(255,255,255,.18);
          border-radius:14px;
          box-shadow:0 10px 40px rgba(0,0,0,.5);
          padding:14px;
        ">
          <div style="font-weight:600; margin-bottom:10px;">
            Contraseña para entrar a Aprobar
          </div>

          <input id="pw_in" type="password" autocomplete="current-password"
            style="
              width:100%;
              padding:.55rem .65rem;
              border-radius:10px;
              border:1px solid rgba(255,255,255,.18);
              background:rgba(255,255,255,.06);
              color:#fff;
              outline:none;
            "
            placeholder="Escribe la contraseña..."
          />

          <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:12px;">
            <button id="pw_cancel" type="button"
              style="padding:.45rem .7rem; border-radius:10px; border:1px solid rgba(255,255,255,.18); background:transparent; color:#fff;">
              Cancelar
            </button>
            <button id="pw_ok" type="button"
              style="padding:.45rem .7rem; border-radius:10px; border:0; background:linear-gradient(90deg,#2563eb,#38bdf8); color:#fff; font-weight:600;">
              Entrar
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      const input = overlay.querySelector('#pw_in');
      const ok = overlay.querySelector('#pw_ok');
      const cancel = overlay.querySelector('#pw_cancel');

      function close(val) {
        overlay.remove();
        resolve(val);
      }

      ok.addEventListener('click', () => close(input.value));
      cancel.addEventListener('click', () => close(null));

      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) close(null);
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') ok.click();
        if (e.key === 'Escape') cancel.click();
      });

      setTimeout(() => input.focus(), 0);
    });
  }

  async function requirePasswordOrExit() {
    const pw = await askPasswordMasked();
    if (pw !== PASS) {
      alert('Contraseña incorrecta');
      window.location.href = '/';
      return false;
    }
    return true;
  }

  function esc(s) {
    return String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function fmtDate(d) {
    if (!d) return '';
    const x = new Date(d);
    if (Number.isNaN(+x)) return String(d);
    return x.toISOString().slice(0, 10);
  }

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error(data?.error || data || 'Error');
    return data;
  }

  async function loadStations() {
    const rows = await api('/api/stations');
    const sel = document.getElementById('f_station');
    if (!sel) return;

    sel.innerHTML = `
      <option value="">Todas</option>
      ${rows.map(r => `<option value="${esc(r.id)}">${esc(r.name || '')}</option>`).join('')}
    `;
  }

  function ensureSigStyles() {
    if (document.getElementById('sig-modal-style')) return;

    const st = document.createElement('style');
    st.id = 'sig-modal-style';
    st.textContent = `
      .sig-overlay{
        position:fixed; inset:0;
        background:rgba(0,0,0,.65);
        display:none;
        align-items:center;
        justify-content:center;
        z-index:9999;
        padding:16px;
      }
      .sig-overlay.show{display:flex;}
      .sig-box{
        width:min(720px,100%);
        background:rgba(20,20,20,.98);
        border:1px solid rgba(255,255,255,.15);
        border-radius:14px;
        overflow:hidden;
        box-shadow:0 10px 40px rgba(0,0,0,.5);
      }
      .sig-help{ color:#fff; opacity:.8; }
      .sig-head{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:10px;
        padding:12px 14px;
        border-bottom:1px solid rgba(255,255,255,.12);
      }
      .sig-title{ font-weight:600; color:#fff; }
      .sig-body{padding:12px 14px;}
      .sig-actions{
        display:flex;
        gap:8px;
        flex-wrap:wrap;
        justify-content:flex-end;
        padding:12px 14px;
        border-top:1px solid rgba(255,255,255,.12);
      }
      .sig-canvas{
        width:100%;
        height:200px;
        display:block;
        background:rgba(255,255,255,.04);
        border:1px solid rgba(255,255,255,.18);
        border-radius:12px;
        touch-action:none;
      }
      .sig-mini-actions{
        display:flex;
        gap:8px;
        flex-wrap:wrap;
        margin-top:10px;
      }
      .sig-field{ margin-top:10px; }
      .sig-field label{
        display:block;
        margin-bottom:6px;
        font-size:.9rem;
        color:rgba(255,255,255,.8);
      }
      .sig-input{
        width:100%;
        padding:.45rem .6rem;
        border-radius:10px;
        border:1px solid rgba(255,255,255,.18);
        background:rgba(255,255,255,.06);
        color:#fff;
        outline:none;
      }
      .sig-input::placeholder{ color:rgba(255,255,255,.55); }
      .sig-input:focus{
        border-color:rgba(255,255,255,.35);
        box-shadow:0 0 0 .2rem rgba(255,255,255,.08);
      }
    `;

    document.head.appendChild(st);
  }

  function ensureSigModal() {
    ensureSigStyles();
    let el = document.getElementById('sig_overlay');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'sig_overlay';
    el.className = 'sig-overlay';

    el.innerHTML = `
      <div class="sig-box">
        <div class="sig-head">
          <div class="sig-title">Firma para aprobar</div>
          <button type="button" class="btn btn-sm btn-outline-light" data-sig-close>
            <i class="bi bi-x-lg"></i>
          </button>
        </div>

        <div class="sig-body">
          <canvas id="sig_canvas" class="sig-canvas"></canvas>

          <div class="sig-field">
            <label for="sig_name">Nombre</label>
            <input id="sig_name" class="sig-input" placeholder="Escribe tu nombre..." autocomplete="name">
          </div>

          <div class="sig-mini-actions">
            <button id="sig_undo" type="button" class="btn btn-sm btn-outline-light">
              <i class="bi bi-arrow-counterclockwise"></i> Deshacer
            </button>
            <button id="sig_clear" type="button" class="btn btn-sm btn-outline-danger">
              <i class="bi bi-eraser"></i> Borrar
            </button>
          </div>

          <div class="small sig-help mt-2">
            Usa el dedo o stylus. No debe moverse la pantalla al firmar.
          </div>
        </div>

        <div class="sig-actions">
          <button id="sig_cancel" type="button" class="btn btn-sm btn-outline-light">Cancelar</button>
          <button id="sig_confirm" type="button" class="btn btn-sm btn-brand">Confirmar</button>
        </div>
      </div>
    `;

    document.body.appendChild(el);
    return el;
  }

  let sigPad = null;
  let sigResolve = null;

  function openSignatureModal() {
    const overlay = ensureSigModal();
    overlay.classList.add('show');

    const nameInput = document.getElementById('sig_name');
    if (nameInput) nameInput.value = '';

    if (!sigPad) {
      const canvas = document.getElementById('sig_canvas');

      if (!window.createSignaturePad) {
        alert('Falta cargar firma.js (createSignaturePad).');
        overlay.classList.remove('show');
        return Promise.resolve(null);
      }

      sigPad = window.createSignaturePad(canvas, { minWidth: 1.4, maxWidth: 4.2, color: '#fff' });

      document.getElementById('sig_clear').addEventListener('click', () => sigPad.clear());
      document.getElementById('sig_undo').addEventListener('click', () => sigPad.undo());

      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeSignatureModal(null);
      });
      overlay.querySelector('[data-sig-close]').addEventListener('click', () => closeSignatureModal(null));
      document.getElementById('sig_cancel').addEventListener('click', () => closeSignatureModal(null));

      document.getElementById('sig_confirm').addEventListener('click', () => {
        const nm = (document.getElementById('sig_name')?.value || '').trim();
        if (!nm) {
          alert('Falta el nombre.');
          document.getElementById('sig_name')?.focus();
          return;
        }
        if (sigPad.isBlank()) {
          alert('Falta la firma.');
          return;
        }

        closeSignatureModal({ name: nm, png: sigPad.toDataURL() });
      });
    } else {
      sigPad.clear();
      setTimeout(() => document.getElementById('sig_name')?.focus(), 0);
    }

    return new Promise((resolve) => { sigResolve = resolve; });
  }

  function closeSignatureModal(result) {
    document.getElementById('sig_overlay')?.classList.remove('show');
    if (sigResolve) {
      sigResolve(result);
      sigResolve = null;
    }
  }

  function renderToolbar() {
    $app.innerHTML = `
      <div class="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div>
          <label class="form-label mb-1">Apartado</label>
          <select id="f_checklist" class="form-select form-select-sm">
            <option value="all" selected>Todos separados</option>
            <option value="JG_PUNTOS_REVISION">JG - PUNTOS DE REVISION</option>
            <option value="REVISION_FUNCIONAMIENTO_ES">REVISION FUNCIONAMIENTO E.S.</option>
          </select>
        </div>

        <div>
          <label class="form-label mb-1">Estado</label>
          <select id="f_status" class="form-select form-select-sm">
            <option value="revision" selected>A revisión</option>
            <option value="pendiente">Pendientes</option>
            <option value="completado">Completados</option>
            <option value="all">Todos</option>
          </select>
        </div>

        <div>
          <label class="form-label mb-1">Estación</label>
          <select id="f_station" class="form-select form-select-sm">
            <option value="">Todas</option>
          </select>
        </div>

        <div>
          <label class="form-label mb-1">Empleado</label>
          <input id="f_employee" class="form-control form-control-sm" placeholder="nombre...">
        </div>

        <div>
          <label class="form-label mb-1">Desde</label>
          <input id="f_from" type="date" class="form-control form-control-sm">
        </div>

        <div>
          <label class="form-label mb-1">Hasta</label>
          <input id="f_to" type="date" class="form-control form-control-sm">
        </div>

        <div class="d-flex gap-2">
          <button id="btn_reload" class="btn btn-sm btn-brand">
            <i class="bi bi-arrow-repeat"></i> Cargar
          </button>
        </div>
      </div>

      <div class="alert alert-info py-2 small">
        La aprobación queda separada por checklist: cada apartado muestra solo sus registros.
      </div>

      <div id="list">
        <div class="text-center text-muted py-5">Cargando...</div>
      </div>
    `;

    const reload = () => {
      load().catch(err => {
        const $list = document.getElementById('list');
        if ($list) $list.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
      });
    };

    document.getElementById('btn_reload').addEventListener('click', reload);
    document.getElementById('f_checklist').addEventListener('change', reload);
    document.getElementById('f_status').addEventListener('change', reload);
    document.getElementById('f_station').addEventListener('change', reload);
    document.getElementById('f_from').addEventListener('change', reload);
    document.getElementById('f_to').addEventListener('change', reload);

    document.getElementById('f_employee').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') reload();
    });

    document.getElementById('list').addEventListener('click', onListClick);
  }

  function normalizeCode(code) {
    return String(code || '').trim().toUpperCase();
  }

  function getChecklistSection(code) {
    const wanted = normalizeCode(code);
    return CHECKLIST_SECTIONS.find(sec =>
      sec.aliases.map(normalizeCode).includes(wanted)
    ) || null;
  }

  function getChecklistLabel(r) {
    const code = String(r?.checklist_code || '').trim();
    const known = getChecklistSection(code);
    if (known) return known.title;
    return r?.checklist_name || code || 'Sin checklist';
  }

  function getSelectedChecklistCodes() {
    const value = document.getElementById('f_checklist')?.value || 'all';
    if (value === 'all') return [];

    const section = getChecklistSection(value);
    if (!section) return [value];

    return [...new Set(section.aliases || [section.code])];
  }

  function sameChecklistSection(rowCode, section) {
    const row = normalizeCode(rowCode);
    return (section.aliases || [section.code]).map(normalizeCode).includes(row);
  }

  function dedupeRows(rows) {
    const map = new Map();

    for (const row of rows || []) {
      const key = [
        row.source || '',
        row.pendiente_id || '',
        row.check_id || '',
        row.item_id || '',
        row.checklist_code || '',
        row.status || ''
      ].join('|');

      if (!map.has(key)) map.set(key, row);
    }

    return [...map.values()];
  }

  function rowCard(r) {
    const badge =
      r.status === 'completado'
        ? `<span class="badge text-bg-success">COMPLETADO</span>`
        : r.status === 'revision'
          ? `<span class="badge text-bg-warning">A REVISIÓN</span>`
          : `<span class="badge text-bg-danger">PENDIENTE</span>`;

    const checklistBadge = r.checklist_code
      ? `<span class="badge text-bg-info">${esc(getChecklistLabel(r))}</span>`
      : `<span class="badge text-bg-secondary">Sin checklist</span>`;

    const photo = r.answer_photo_url
      ? `<a href="${esc(r.answer_photo_url)}" target="_blank" rel="noopener">
           <img src="${esc(r.answer_photo_url)}"
                style="width:90px;height:70px;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,.15)">
         </a>`
      : `<div class="text-muted"
              style="width:90px;height:70px;display:flex;align-items:center;justify-content:center;border-radius:10px;border:1px dashed rgba(255,255,255,.2)">
           <i class="bi bi-image"></i>
         </div>`;

    const note = (r.note || r.answer_observation || '').trim();
    const noteHtml = note ? `<div class="small text-muted mt-1">${esc(note)}</div>` : '';

    const approveBtn =
      r.status === 'revision'
        ? `<button class="btn btn-sm btn-success"
                  data-action="approve"
                  data-pid="${r.pendiente_id ?? ''}"
                  data-check="${r.check_id}"
                  data-item="${r.item_id}">
             <i class="bi bi-patch-check"></i> Aprobar
           </button>`
        : '';

    const devolverBtn =
      r.status === 'revision'
        ? `<button class="btn btn-sm btn-outline-warning"
                  data-action="devolver"
                  data-pid="${r.pendiente_id ?? ''}"
                  data-check="${r.check_id}"
                  data-item="${r.item_id}">
             <i class="bi bi-arrow-return-left"></i> Devolver
           </button>`
        : '';

    return `
      <div class="card mb-2">
        <div class="card-body">
          <div class="d-flex gap-3">
            <div>${photo}</div>

            <div class="flex-grow-1">
              <div class="d-flex flex-wrap gap-2 align-items-center">
                ${badge}
                ${checklistBadge}
                <span class="badge text-bg-dark">Check #${esc(r.check_id)}</span>
                <span class="badge text-bg-dark">${esc(r.station_name || '')}</span>
                <span class="badge text-bg-dark">${esc((r.shift || '').toUpperCase())}</span>
                <span class="badge text-bg-dark">${esc(fmtDate(r.date))}</span>
              </div>

              <div class="mt-2">
                <div class="fw-semibold">${esc(r.category_name || '')}</div>
                <div>${esc(r.item_text || '')}</div>
                ${noteHtml}
                <div class="small text-muted mt-1">
                  Empleado: ${esc(r.employee_name || '')}
                  ${r.checklist_name ? ` • Checklist: ${esc(r.checklist_name)} (${esc(r.checklist_code || '')})` : ''}
                </div>
              </div>

              <div class="d-flex gap-2 mt-3 flex-wrap">
                ${approveBtn}
                ${devolverBtn}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function buildChecklistGroups(rows) {
    const selectedValues = getSelectedChecklistCodes();
    const configured = CHECKLIST_SECTIONS.map(sec => ({ ...sec, rows: [] }));
    const other = { ...OTHER_SECTION, rows: [] };

    for (const r of rows) {
      const section = configured.find(sec => sameChecklistSection(r.checklist_code, sec));
      if (section) section.rows.push(r);
      else other.rows.push(r);
    }

    if (selectedValues.length) {
      const selectedSection = CHECKLIST_SECTIONS.find(sec =>
        selectedValues.some(code => sameChecklistSection(code, sec))
      );

      if (selectedSection) {
        return configured.filter(sec => sec.code === selectedSection.code);
      }

      return [other];
    }

    const result = configured;
    if (other.rows.length) result.push(other);
    return result;
  }

  function renderChecklistSections(rows) {
    return buildChecklistGroups(rows).map(sec => {
      const body = sec.rows.length
        ? sec.rows.map(rowCard).join('')
        : `<div class="alert alert-secondary mb-0">No hay registros para aprobar en este apartado con el filtro seleccionado.</div>`;

      return `
        <section class="mb-4" data-checklist-section="${esc(sec.code)}">
          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
            <h5 class="mb-0 d-flex align-items-center gap-2">
              <i class="bi ${esc(sec.icon)}"></i>
              <span>${esc(sec.title)}</span>
            </h5>
            <span class="badge text-bg-dark">${sec.rows.length} registro(s)</span>
          </div>
          ${body}
        </section>
      `;
    }).join('');
  }

  function renderList(rows) {
    const $list = document.getElementById('list');
    if (!$list) return;
    $list.innerHTML = renderChecklistSections(rows || []);
  }

  async function load() {
    const status = document.getElementById('f_status')?.value || 'revision';
    const station = document.getElementById('f_station')?.value.trim() || '';
    const employee = document.getElementById('f_employee')?.value.trim() || '';
    const from = document.getElementById('f_from')?.value || '';
    const to = document.getElementById('f_to')?.value || '';
    const selectedCodes = getSelectedChecklistCodes();

    function makeQs(checklistCode = '') {
      const qs = new URLSearchParams();
      qs.set('status', status);
      if (station) qs.set('station_id', station);
      if (employee) qs.set('employee', employee);
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      if (checklistCode) qs.set('checklist_code', checklistCode);
      return qs;
    }

    const $list = document.getElementById('list');
    $list.innerHTML = `<div class="text-center text-muted py-5">Cargando...</div>`;

    let rows = [];

    if (selectedCodes.length) {
      const results = await Promise.all(
        selectedCodes.map(code => api(`/api/pendientes?${makeQs(code).toString()}`))
      );

      rows = dedupeRows(results.flat());
    } else {
      rows = await api(`/api/pendientes?${makeQs().toString()}`);
      rows = dedupeRows(rows);
    }

    renderList(rows);
  }

  async function onListClick(e) {
    const btnDev = e.target.closest('button[data-action="devolver"]');
    if (btnDev) {
      const pendienteId = btnDev.getAttribute('data-pid');
      const checkId = Number(btnDev.getAttribute('data-check'));
      const itemId = Number(btnDev.getAttribute('data-item'));

      const note = prompt('Motivo (opcional):', '') || null;

      btnDev.disabled = true;
      const original = btnDev.innerHTML;
      btnDev.innerHTML = `<span class="spinner-border spinner-border-sm"></span> Guardando...`;

      try {
        const payload = { status: 'pendiente', note };

        if (pendienteId) {
          await api(`/api/pendientes/${encodeURIComponent(pendienteId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
        } else {
          await api(`/api/pendientes`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ check_id: checkId, item_id: itemId, ...payload })
          });
        }

        await load();
      } catch (err) {
        alert(err.message || 'Error');
        btnDev.disabled = false;
        btnDev.innerHTML = original;
      }
      return;
    }

    const btn = e.target.closest('button[data-action="approve"]');
    if (!btn) return;

    const pendienteId = btn.getAttribute('data-pid');
    const checkId = Number(btn.getAttribute('data-check'));
    const itemId = Number(btn.getAttribute('data-item'));

    const sig = await openSignatureModal();
    if (!sig) return;

    const signer_name = sig.name;
    const signature_png = sig.png;

    btn.disabled = true;
    const original = btn.innerHTML;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm"></span> Guardando...`;

    try {
      const payload = { status: 'completado', signer_name, signature_png };

      if (pendienteId) {
        await api(`/api/pendientes/${encodeURIComponent(pendienteId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } else {
        await api(`/api/pendientes`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ check_id: checkId, item_id: itemId, ...payload })
        });
      }

      await load();
    } catch (err) {
      alert(err.message || 'Error');
      btn.disabled = false;
      btn.innerHTML = original;
    }
  }

  (async () => {
    const ok = await requirePasswordOrExit();
    if (!ok) return;

    renderToolbar();
    await loadStations();
    await load();
  })().catch(err => {
    $app.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
  });
})();