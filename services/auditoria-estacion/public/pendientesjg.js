(() => {
  const $app = document.getElementById('app');

  if (!$app) {
    document.body.innerHTML = `
      <div class="container my-4">
        <div class="alert alert-danger">
          No existe el contenedor <b>#app</b>. Revisa pendientesjg.html
        </div>
      </div>`;
    return;
  }

  const PAGE = {
    checklistCode: 'JG_PUNTOS_REVISION',
    checklistTitle: 'JG - PUNTOS DE REVISION',
    pageTitle: 'Pendientes JG',
    icon: 'bi-clipboard-check'
  };

  let autoRefreshTimer = null;
  let lastPendingSignature = '';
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

    if (!r.ok) {
      throw new Error(data?.error || data || 'Error');
    }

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

  function buildPendingSignature(rows) {
    return rows
      .map(r => `${r.pendiente_id || 'x'}_${r.check_id}_${r.item_id}_${r.status}_${r.updated_at || ''}`)
      .join('|');
  }

  function renderToolbar() {
    $app.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
          <h4 class="mb-1 d-flex align-items-center gap-2">
            <i class="bi ${esc(PAGE.icon)}"></i>
            <span>${esc(PAGE.pageTitle)}</span>
          </h4>
          <div class="small text-muted">
            Apartado fijo: <b>${esc(PAGE.checklistTitle)}</b>
          </div>
        </div>

        <div class="d-flex gap-2 flex-wrap">
          <a class="btn btn-sm btn-outline" href="/pendientes">
            <i class="bi bi-fuel-pump"></i> Pendientes E.S.
          </a>
          <a class="btn btn-sm btn-outline" href="/pendientesjg">
            <i class="bi bi-clipboard-check"></i> Pendientes JG
          </a>
        </div>
      </div>

      <div class="d-flex flex-wrap gap-2 align-items-end mb-3">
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

        <div>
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

    const btn =
      r.status === 'pendiente'
        ? `<button class="btn btn-sm btn-warning"
                  data-action="revision"
                  data-pid="${r.pendiente_id ?? ''}"
                  data-check="${r.check_id}"
                  data-item="${r.item_id}">
             <i class="bi bi-send-check"></i> Enviar a revisión
           </button>`
        : '';

    return `
      <div class="card mb-2">
        <div class="card-body">
          <div class="d-flex gap-3">
            <div>${photo}</div>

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

              <div class="d-flex gap-2 mt-3 flex-wrap">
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
    const qs = buildFilters();
    const $list = document.getElementById('list');

    $list.innerHTML = `<div class="text-center text-muted py-5">Cargando...</div>`;

    const rows = await api(`/api/pendientes?${qs.toString()}`);
    lastPendingSignature = buildPendingSignature(rows);

    renderList(rows);
  }

  async function loadSilent() {
    const qs = buildFilters();
    const rows = await api(`/api/pendientes?${qs.toString()}`);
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
    const btn = e.target.closest('button[data-action="revision"]');
    if (!btn) return;

    const pendienteId = btn.getAttribute('data-pid');
    const checkId = Number(btn.getAttribute('data-check'));
    const itemId = Number(btn.getAttribute('data-item'));

    const comentario = prompt('Comentario de revisión (opcional):');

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

      if (resp?.emailError) {
        alert('Pendiente realizado. No se envía correo para Pendientes JG. Aviso backend: ' + resp.emailError);
      } else {
        alert('Pendiente realizado. No se envía correo para Pendientes JG.');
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
    renderToolbar();
    await loadStations();
    await load();
    startAutoRefresh();
  })().catch(err => {
    $app.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
  });
})();
