(() => {
  const $app = document.getElementById('app');


  // Mejoras para Android / móviles: viewport correcto, controles táctiles y layout responsivo.
  function injectAndroidEnhancements() {
    let meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      document.head.appendChild(meta);
    }
    meta.content = 'width=device-width, initial-scale=1, viewport-fit=cover';

    document.documentElement.classList.add('android-ready');

    if (document.getElementById('android-pendientes-css')) return;

    const style = document.createElement('style');
    style.id = 'android-pendientes-css';
    style.textContent = `
      html.android-ready {
        -webkit-text-size-adjust: 100%;
        text-size-adjust: 100%;
      }

      body {
        max-width: 100%;
        overflow-x: hidden;
        overscroll-behavior-y: contain;
      }

      #app {
        width: 100%;
        max-width: 100%;
        overflow-x: hidden;
        padding-bottom: max(18px, env(safe-area-inset-bottom));
      }

      input,
      select,
      textarea,
      button,
      .btn,
      .form-control,
      .form-select {
        font-size: 16px !important;
      }

      .btn,
      .form-control,
      .form-select {
        min-height: 44px;
      }

      button,
      a.btn {
        touch-action: manipulation;
        -webkit-tap-highlight-color: rgba(56, 189, 248, .22);
      }

      .android-toolbar-actions .btn,
      .android-card-actions .btn,
      #btn_reload {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: .35rem;
        white-space: normal;
      }

      .android-card {
        max-width: 100%;
        overflow: hidden;
      }

      .android-card-body {
        overflow-wrap: anywhere;
        word-break: break-word;
      }

      .android-photo,
      .android-card img {
        flex: 0 0 auto;
      }

      .android-card img {
        max-width: 100%;
      }

      .android-photo a[data-action="photo-preview"] {
        display: inline-block;
        cursor: zoom-in;
        border-radius: 10px;
        -webkit-tap-highlight-color: rgba(56, 189, 248, .22);
      }

      .photo-preview-overlay {
        position: fixed;
        inset: 0;
        z-index: 10000;
        background: rgba(0, 0, 0, .86);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom));
        overscroll-behavior: contain;
      }

      .photo-preview-box {
        width: min(960px, 100%);
        max-height: calc(100vh - 24px);
        max-height: calc(100dvh - 24px);
        background: #111;
        border: 1px solid rgba(255, 255, 255, .18);
        border-radius: 16px;
        box-shadow: 0 16px 60px rgba(0, 0, 0, .55);
        overflow: hidden;
        display: flex;
        flex-direction: column;
      }

      .photo-preview-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border-bottom: 1px solid rgba(255, 255, 255, .12);
      }

      .photo-preview-title {
        color: #fff;
        font-weight: 600;
      }

      .photo-preview-close {
        min-width: 44px;
        min-height: 44px;
      }

      .photo-preview-body {
        min-height: 0;
        overflow: auto;
        -webkit-overflow-scrolling: touch;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 10px;
      }

      .photo-preview-img {
        display: block;
        max-width: 100%;
        max-height: 72vh;
        max-height: calc(100dvh - 120px);
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: 12px;
      }

      .android-card-actions {
        width: 100%;
      }

      @media (max-width: 576px) {
        .container,
        .container-fluid {
          padding-left: 10px !important;
          padding-right: 10px !important;
        }

        .android-toolbar {
          align-items: stretch !important;
        }

        .android-toolbar-actions {
          width: 100%;
          display: grid !important;
          grid-template-columns: 1fr 1fr;
        }

        .android-toolbar-actions .btn {
          width: 100%;
          min-height: 46px;
        }

        .android-filters {
          display: grid !important;
          grid-template-columns: 1fr 1fr;
          align-items: end !important;
          gap: 10px !important;
        }

        .android-filters > div {
          min-width: 0;
          width: 100%;
        }

        .android-filter-wide {
          grid-column: 1 / -1;
        }

        #btn_reload {
          width: 100%;
        }

        .android-row {
          flex-direction: column;
          gap: 10px !important;
        }

        .android-photo a,
        .android-photo img,
        .android-photo > div {
          width: 100% !important;
          height: auto !important;
          max-height: 220px;
          aspect-ratio: 16 / 9;
        }

        .android-photo img {
          object-fit: cover;
        }

        .android-card-actions {
          display: grid !important;
          grid-template-columns: 1fr;
        }

        .android-card-actions .btn {
          width: 100%;
          min-height: 48px;
        }

        .badge {
          white-space: normal;
          line-height: 1.25;
          text-align: left;
        }
      }

      @media (max-width: 380px) {
        .android-filters,
        .android-toolbar-actions {
          grid-template-columns: 1fr;
        }
      }
    `;

    document.head.appendChild(style);
  }

  injectAndroidEnhancements();

  if (!$app) {
    document.body.innerHTML = `
      <div class="container my-4">
        <div class="alert alert-danger">
          No existe el contenedor <b>#app</b>. Revisa apendientes.html
        </div>
      </div>`;
    return;
  }

  const PAGE = {
    // Se consultan los 2 códigos porque en algunas bases antiguas este mismo checklist
    // quedó guardado como ES_FUNC y en la base nueva como REVISION_FUNCIONAMIENTO_ES.
    checklistCode: 'REVISION_FUNCIONAMIENTO_ES',
    checklistCodes: ['REVISION_FUNCIONAMIENTO_ES', 'ES_FUNC'],
    checklistTitle: 'REVISION FUNCIONAMIENTO E.S.',
    pageTitle: 'Pendientes E.S.',
    icon: 'bi-fuel-pump'
  };

  let resolvedChecklistCodes = [];

  // Contraseña solo para Pendientes E.S.
  // Cambia este valor si quieres otra contraseña.
  const PASS = 'ary2903';

  function askPasswordMasked() {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText = `
        position:fixed; inset:0; z-index:9999;
        background:rgba(0,0,0,.6);
        display:flex; align-items:flex-start; justify-content:center;
        padding:max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
        overflow:auto;
        -webkit-overflow-scrolling:touch;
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
          margin-top:min(18vh, 86px);
        ">
          <div style="font-weight:600; margin-bottom:10px;">
            Contraseña para entrar a Pendientes E.S.
          </div>

          <input id="pw_in" type="password" autocomplete="current-password"
            style="
              width:100%;
              padding:.75rem .75rem;
              font-size:16px;
              border-radius:10px;
              border:1px solid rgba(255,255,255,.18);
              background:rgba(255,255,255,.06);
              color:#fff;
              outline:none;
            "
            placeholder="Escribe la contraseña..." autocapitalize="off" spellcheck="false"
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
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(null); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') ok.click();
        if (e.key === 'Escape') cancel.click();
      });

      setTimeout(() => input.focus(), 0);
    });
  }


  function askCommentAndroid() {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText = `
        position:fixed; inset:0; z-index:9999;
        background:rgba(0,0,0,.62);
        display:flex; align-items:flex-start; justify-content:center;
        padding:max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
        overflow:auto;
        -webkit-overflow-scrolling:touch;
      `;

      overlay.innerHTML = `
        <div style="
          width:min(460px, 100%);
          background:#111;
          color:#fff;
          border:1px solid rgba(255,255,255,.18);
          border-radius:14px;
          box-shadow:0 10px 40px rgba(0,0,0,.5);
          padding:14px;
          margin-top:min(14vh, 72px);
        ">
          <div style="font-weight:600; margin-bottom:8px;">
            Comentario de revisión <span style="font-weight:400; color:rgba(255,255,255,.65);">(opcional)</span>
          </div>

          <textarea id="review_comment" rows="4" autocapitalize="sentences"
            style="
              width:100%;
              min-height:96px;
              padding:.75rem;
              font-size:16px;
              border-radius:10px;
              border:1px solid rgba(255,255,255,.18);
              background:rgba(255,255,255,.06);
              color:#fff;
              outline:none;
              resize:vertical;
            "
            placeholder="Escribe un comentario o continúa sin comentario..."
          ></textarea>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:12px;">
            <button id="comment_empty" type="button"
              style="min-height:44px; padding:.55rem .7rem; border-radius:10px; border:1px solid rgba(255,255,255,.18); background:transparent; color:#fff;">
              Sin comentario
            </button>
            <button id="comment_ok" type="button"
              style="min-height:44px; padding:.55rem .7rem; border-radius:10px; border:0; background:linear-gradient(90deg,#2563eb,#38bdf8); color:#fff; font-weight:600;">
              Continuar
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      const input = overlay.querySelector('#review_comment');
      const ok = overlay.querySelector('#comment_ok');
      const empty = overlay.querySelector('#comment_empty');

      function close(val) {
        overlay.remove();
        resolve(val);
      }

      ok.addEventListener('click', () => close(input.value));
      empty.addEventListener('click', () => close(null));
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(null); });
      input.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') ok.click();
        if (e.key === 'Escape') empty.click();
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

  let autoRefreshTimer = null;
  let lastPendingSignature = '';
  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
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

    if (!r.ok) {
      throw new Error(data?.error || data || 'Error');
    }

    return data;
  }

  function normalizeCode(value) {
    return String(value || '').trim().toUpperCase();
  }

  function normalizeText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
  }

  function uniqueList(values) {
    const seen = new Set();
    const out = [];

    for (const value of values || []) {
      const clean = String(value || '').trim();
      const key = normalizeCode(clean);

      if (!key || seen.has(key)) continue;

      seen.add(key);
      out.push(clean);
    }

    return out;
  }

  function getAllowedChecklistCodes() {
    return uniqueList([
      ...(PAGE.checklistCodes || []),
      PAGE.checklistCode,
      ...resolvedChecklistCodes
    ]);
  }

  function isFuncionamientoRow(row) {
    const code = normalizeCode(row?.checklist_code);
    const name = normalizeText(row?.checklist_name || '');

    if (code && getAllowedChecklistCodes().map(normalizeCode).includes(code)) {
      return true;
    }

    // Respaldo por nombre, por si algún registro no trae código pero sí nombre.
    return name.includes('FUNCIONAMIENTO');
  }

  function mergePendingRows(groups) {
    const map = new Map();

    for (const rows of groups || []) {
      for (const row of Array.isArray(rows) ? rows : []) {
        const key = [
          row.pendiente_id || '',
          row.check_id || '',
          row.item_id || '',
          row.source || '',
          row.status || ''
        ].join('|');

        if (!map.has(key)) {
          map.set(key, row);
        }
      }
    }

    return [...map.values()];
  }

  async function loadChecklistCodes() {
    try {
      const rows = await api('/api/checklists');
      const found = (Array.isArray(rows) ? rows : [])
        .filter((row) => {
          const code = normalizeCode(row.code);
          const name = normalizeText(row.name);

          return getAllowedChecklistCodes().map(normalizeCode).includes(code)
            || name.includes('FUNCIONAMIENTO');
        })
        .map((row) => row.code)
        .filter(Boolean);

      resolvedChecklistCodes = uniqueList(found);

      if (resolvedChecklistCodes.length) {
        PAGE.checklistCode = resolvedChecklistCodes[0];
      }
    } catch (err) {
      console.warn('No se pudieron resolver códigos de checklist:', err);
      resolvedChecklistCodes = [];
    }
  }

  async function fetchPendientesRows() {
    const baseQs = buildFilters();
    baseQs.delete('checklist_code');

    const codes = getAllowedChecklistCodes();

    if (!codes.length) {
      throw new Error('No hay código de checklist configurado para Pendientes E.S.');
    }

    const requests = codes.map(async (code) => {
      const qs = new URLSearchParams(baseQs);
      qs.set('checklist_code', code);
      return api(`/api/pendientes?${qs.toString()}`);
    });

    const results = await Promise.allSettled(requests);
    const successful = results
      .filter((r) => r.status === 'fulfilled')
      .map((r) => r.value);

    if (!successful.length) {
      const firstError = results.find((r) => r.status === 'rejected')?.reason;
      throw firstError || new Error('No se pudieron cargar los pendientes.');
    }

    return mergePendingRows(successful)
      .filter(isFuncionamientoRow)
      .sort((a, b) => {
        const aDate = String(a.updated_at || a.created_at || a.date || '');
        const bDate = String(b.updated_at || b.created_at || b.date || '');
        return bDate.localeCompare(aDate);
      });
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

  function buildPendingSignature(rows) {
    return rows
      .map(r => `${r.pendiente_id || 'x'}_${r.check_id}_${r.item_id}_${r.status}_${r.updated_at || ''}`)
      .join('|');
  }

  function renderToolbar() {
    $app.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 android-toolbar">
        <div>
          <h4 class="mb-1 d-flex align-items-center gap-2">
            <i class="bi ${esc(PAGE.icon)}"></i>
            <span>${esc(PAGE.pageTitle)}</span>
          </h4>
          <div class="small text-muted">
            Apartado fijo: <b>${esc(PAGE.checklistTitle)}</b>
          </div>
        </div>

        <div class="d-flex gap-2 flex-wrap android-toolbar-actions">
          <a class="btn btn-sm btn-outline" href="/pendientes">
            <i class="bi bi-fuel-pump"></i> Pendientes E.S.
          </a>
          <a class="btn btn-sm btn-outline" href="/pendientesjg">
            <i class="bi bi-clipboard-check"></i> Pendientes JG
          </a>
        </div>
      </div>

      <div class="d-flex flex-wrap gap-2 align-items-end mb-3 android-filters">
        <div>
          <label class="form-label mb-1">Estado</label>
          <select id="f_status" class="form-select form-select-sm">
            <option value="pendiente" selected>Pendientes</option>
            <option value="revision">A revisión</option>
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

        <div class="android-filter-wide">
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

        <div class="android-filter-wide">
          <button id="btn_reload" class="btn btn-sm btn-brand">
            <i class="bi bi-arrow-repeat"></i> Cargar
          </button>
        </div>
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
    document.getElementById('f_station').addEventListener('change', reload);
    document.getElementById('f_status').addEventListener('change', reload);
    document.getElementById('f_from').addEventListener('change', reload);
    document.getElementById('f_to').addEventListener('change', reload);

    document.getElementById('f_employee').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') reload();
    });

    document.getElementById('list').addEventListener('click', onListClick);
  }

  function openPhotoPreview(url) {
    if (!url) return;

    const old = document.getElementById('photo_preview_overlay');
    if (old) old.remove();

    const overlay = document.createElement('div');
    overlay.id = 'photo_preview_overlay';
    overlay.className = 'photo-preview-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="photo-preview-box">
        <div class="photo-preview-head">
          <div class="photo-preview-title">
            <i class="bi bi-image"></i> Vista previa
          </div>
          <button type="button" class="btn btn-sm btn-outline-light photo-preview-close" data-close-photo-preview>
            <i class="bi bi-x-lg"></i> Cerrar
          </button>
        </div>
        <div class="photo-preview-body">
          <img class="photo-preview-img" src="${esc(url)}" alt="Vista previa de foto">
        </div>
      </div>
    `;

    const close = () => {
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
    };

    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') close();
    };

    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay || ev.target.closest('[data-close-photo-preview]')) close();
    });

    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(overlay);
  }

  function rowCard(r) {
    const badge =
      r.status === 'completado'
        ? `<span class="badge text-bg-success">COMPLETADO</span>`
        : r.status === 'revision'
          ? `<span class="badge text-bg-warning">A REVISIÓN</span>`
          : `<span class="badge text-bg-danger">PENDIENTE</span>`;

    const srcBadge = r.source === 'answers'
      ? `<span class="badge text-bg-secondary ms-2">fallback</span>`
      : '';

    const checklistBadge = r.checklist_code
      ? `<span class="badge text-bg-info">${esc(r.checklist_name || PAGE.checklistTitle)} (${esc(r.checklist_code || '')})</span>`
      : `<span class="badge text-bg-secondary">Sin checklist</span>`;

    const photo = r.answer_photo_url
      ? `<a href="#" data-action="photo-preview" data-photo-url="${esc(r.answer_photo_url)}" aria-label="Ver vista previa de foto">
           <img src="${esc(r.answer_photo_url)}" alt="Vista previa de foto"
                style="width:90px;height:70px;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,.15)">
         </a>`
      : `<div class="text-muted"
              style="width:90px;height:70px;display:flex;align-items:center;justify-content:center;border-radius:10px;border:1px dashed rgba(255,255,255,.2)">
           <i class="bi bi-image"></i>
         </div>`;

    const note = (r.note || r.answer_observation || '').trim();
    const noteHtml = note ? `<div class="small text-muted mt-1">${esc(note)}</div>` : '';

    const btn =
      r.status === 'pendiente'
        ? `<button class="btn btn-sm btn-warning"
                  data-action="revision"
                  data-pid="${r.pendiente_id ?? ''}"
                  data-check="${r.check_id}"
                  data-item="${r.item_id}">
             <i class="bi bi-envelope-check"></i> Enviar a revisión y correo
           </button>`
        : '';

    return `
      <div class="card mb-2 android-card">
        <div class="card-body android-card-body">
          <div class="d-flex gap-3 android-row">
            <div class="android-photo">${photo}</div>

            <div class="flex-grow-1">
              <div class="d-flex flex-wrap gap-2 align-items-center">
                ${badge}${srcBadge}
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
                </div>
              </div>

              <div class="d-flex gap-2 mt-3 flex-wrap android-card-actions">
                <a class="btn btn-sm btn-outline" href="/detalle.html?id=${encodeURIComponent(r.check_id)}&pendiente=${encodeURIComponent(r.item_id)}">
                  <i class="bi bi-eye"></i> Ver pendiente
                </a>
                ${btn}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderList(rows) {
    const $list = document.getElementById('list');
    if (!$list) return;

    if (!rows || !rows.length) {
      $list.innerHTML = `
        <div class="alert alert-secondary">
          No hay registros de <b>${esc(PAGE.checklistTitle)}</b> para el filtro seleccionado.
        </div>`;
      return;
    }

    $list.innerHTML = `
      <section class="mb-4" data-checklist-section="${esc(PAGE.checklistCode)}">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <h5 class="mb-0 d-flex align-items-center gap-2">
            <i class="bi ${esc(PAGE.icon)}"></i>
            <span>${esc(PAGE.checklistTitle)}</span>
          </h5>
          <span class="badge text-bg-dark">${rows.length} registro(s)</span>
        </div>
        ${rows.map(rowCard).join('')}
      </section>
    `;
  }

  function buildFilters() {
    const status = document.getElementById('f_status').value;
    const station = document.getElementById('f_station').value.trim();
    const employee = document.getElementById('f_employee').value.trim();
    const from = document.getElementById('f_from').value;
    const to = document.getElementById('f_to').value;

    const qs = new URLSearchParams();

    qs.set('status', status);
    qs.set('checklist_code', PAGE.checklistCode);

    if (station) qs.set('station_id', station);
    if (employee) qs.set('employee', employee);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);

    return qs;
  }

  async function load() {
    const $list = document.getElementById('list');

    $list.innerHTML = `<div class="text-center text-muted py-5">Cargando...</div>`;

    const rows = await fetchPendientesRows();
    lastPendingSignature = buildPendingSignature(rows);

    renderList(rows);
  }

  async function loadSilent() {
    const rows = await fetchPendientesRows();
    const signature = buildPendingSignature(rows);

    if (signature !== lastPendingSignature) {
      lastPendingSignature = signature;
      renderList(rows);
    }
  }

  function startAutoRefresh() {
    stopAutoRefresh();

    autoRefreshTimer = setInterval(() => {
      loadSilent().catch(err => {
        console.warn('Error en auto refresh:', err);
      });
    }, 1800000);
  }

  function stopAutoRefresh() {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer);
      autoRefreshTimer = null;
    }
  }

  async function onListClick(e) {
    const photoLink = e.target.closest('a[data-action="photo-preview"]');
    if (photoLink) {
      e.preventDefault();
      openPhotoPreview(photoLink.getAttribute('data-photo-url'));
      return;
    }

    const btn = e.target.closest('button[data-action="revision"]');
    if (!btn) return;

    const pendienteId = btn.getAttribute('data-pid');
    const checkId = Number(btn.getAttribute('data-check'));
    const itemId = Number(btn.getAttribute('data-item'));

    const comentario = await askCommentAndroid();

    btn.disabled = true;
    const original = btn.innerHTML;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm"></span> Enviando...`;

    try {
      let resp;

      if (pendienteId) {
        resp = await api(`/api/pendientes/${encodeURIComponent(pendienteId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'revision',
            note: comentario == null ? null : (String(comentario).trim() || null)
          })
        });
      } else {
        resp = await api('/api/pendientes', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            check_id: checkId,
            item_id: itemId,
            status: 'revision',
            note: comentario == null ? null : (String(comentario).trim() || null)
          })
        });
      }

      if (resp?.emailSent) {
        alert('Pendiente realizado y correo enviado correctamente.');
      } else if (resp?.emailError) {
        alert('Pendiente realizado, pero no se pudo enviar el correo: ' + resp.emailError);
      } else {
        alert('Pendiente realizado.');
      }

      await load();
    } catch (err) {
      alert(err.message || 'Error');
      btn.disabled = false;
      btn.innerHTML = original;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopAutoRefresh();
    } else {
      loadSilent().catch(() => {});
      startAutoRefresh();
    }
  });

  window.addEventListener('beforeunload', () => {
    stopAutoRefresh();
  });

  (async () => {
    const ok = await requirePasswordOrExit();
    if (!ok) return;

    renderToolbar();
    await loadStations();
    await loadChecklistCodes();
    await load();
    startAutoRefresh();
  })().catch(err => {
    $app.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
  });
})();
