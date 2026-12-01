// public/bitacora.js
(function () {
  const app = document.getElementById('app');

  const esc = (s) => String(s ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');

  const qs = new URLSearchParams(window.location.search);
  let selectedId = null;
  let currentDetailData = null;
  const directCheckId = qs.get('id') || qs.get('check_id') || qs.get('checkId') || '';

  function chip(cls, txt) {
    return `<span class="badge text-bg-light border ${cls}">${esc(txt)}</span>`;
  }

  function fmtDate(v) {
    if (!v) return '—';
    const d = new Date(v);
    if (Number.isNaN(+d)) return esc(String(v).slice(0, 10));
    return d.toISOString().slice(0, 10);
  }


  function getPhotoUrls(it) {
    const urls = [];

    if (Array.isArray(it?.photo_urls)) {
      for (const u of it.photo_urls) {
        const s = String(u || '').trim();
        if (s && !urls.includes(s)) urls.push(s);
      }
    }

    const one = String(it?.photo_url || '').trim();
    if (one && !urls.includes(one)) urls.unshift(one);

    return urls;
  }

  function renderPhotoPreviews(it, opts = {}) {
    const urls = getPhotoUrls(it);
    const pdf = Boolean(opts.pdf);

    if (!urls.length) {
      return pdf
        ? '<span class="muted">—</span>'
        : '<span class="muted" style="opacity:.35">-</span>';
    }

    const size = pdf ? 54 : 72;
    const gap = pdf ? 4 : 6;
    const max = pdf ? 6 : 20;

    return `
      <div style="display:flex;gap:${gap}px;flex-wrap:wrap;align-items:center;">
        ${urls.slice(0, max).map((u, idx) => `
          <a href="${esc(u)}" target="_blank" rel="noopener" title="Abrir foto ${idx + 1}">
            <img src="${esc(u)}" alt="Foto ${idx + 1}"
              style="width:${size}px;height:${size}px;object-fit:cover;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:#fff;"
              loading="lazy">
          </a>
        `).join('')}
        ${urls.length > max ? `<span class="small muted">+${urls.length - max}</span>` : ''}
      </div>
    `;
  }

  // ✅ estilos para mini-firma en bitácora
  (function ensureSigPreviewStyles() {
    const id = 'bitacora-sig-style';
    if (document.getElementById(id)) return;
    const st = document.createElement('style');
    st.id = id;
    st.textContent = `
      .sig-pill{
        display:inline-flex;
        align-items:center;
        gap:8px;
        padding:6px 8px;
        border-radius:10px;
        border:1px solid rgba(255,255,255,.14);
        background: rgba(255,255,255,.04);
        max-width: 280px;
      }
      .sig-thumb{
        width: 96px;
        height: 40px;
        border-radius: 8px;
        object-fit: contain;
        background: rgba(0,0,0,.25);
        border: 1px solid rgba(255,255,255,.12);
      }
      .sig-name{
        font-size: .85rem;
        line-height: 1.1;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 160px;
      }
      .sig-muted{
        opacity: .7;
        font-size: .8rem;
      }
    `;
    document.head.appendChild(st);
  })();

  // ✅ render para firma + nombre
  function renderApprovalCell(it) {
    if (it.complies !== 1) return `<span class="muted" style="opacity:.35">—</span>`;

    const name = String(it.approved_by || '').trim();
    const sig = String(it.approved_signature_url || '').trim();

    if (!name && !sig) return `<span class="muted" style="opacity:.35">—</span>`;

    const nameHtml = name
      ? `<div class="sig-name">✍️ ${esc(name)}</div>`
      : `<div class="sig-name sig-muted">✍️ (sin nombre)</div>`;

    let sigHtml = `<span class="sig-muted">Sin firma</span>`;
    if (sig) {
      const src = esc(sig);
      sigHtml = `
        <a href="${src}" target="_blank" rel="noopener" title="Ver firma">
          <img class="sig-thumb" src="${src}" alt="Firma">
        </a>
      `;
    }

    return `<div class="sig-pill">${sigHtml}${nameHtml}</div>`;
  }

  function renderApprovalCellForPdf(it) {
    if (it.complies !== 1) return '—';

    const name = String(it.approved_by || '').trim();
    return name ? `Aprobó: ${name}` : 'Aprobado';
  }

  function openPrintWindowForDetail(data) {
    if (!data || !data.head) {
      alert('Primero selecciona un registro.');
      return;
    }

    const h = data.head;
    const sections = Array.isArray(data.sections) ? data.sections : [];

    const printableHtml = `
      <!doctype html>
      <html lang="es">
      <head>
        <meta charset="utf-8">
        <title>ARY - Detalle #${esc(h.id)}</title>
        <style>
          @page {
            size: A4;
            margin: 18mm 12mm 16mm 12mm;
          }

          * {
            box-sizing: border-box;
          }

          html, body {
            margin: 0;
            padding: 0;
            font-family: Arial, Helvetica, sans-serif;
            color: #111;
            background: #fff;
            font-size: 12px;
          }

          .page {
            width: 100%;
          }

          .header {
            border-bottom: 2px solid #111;
            padding-bottom: 10px;
            margin-bottom: 14px;
          }

          .brand {
            font-size: 28px;
            font-weight: 800;
            letter-spacing: 2px;
            margin: 0 0 4px 0;
          }

          .subtitle {
            font-size: 14px;
            font-weight: 700;
            margin: 0;
          }

          .meta {
            width: 100%;
            border-collapse: collapse;
            margin-top: 12px;
          }

          .meta td {
            padding: 6px 8px;
            border: 1px solid #cfcfcf;
            vertical-align: top;
          }

          .meta .label {
            width: 130px;
            font-weight: 700;
            background: #f3f3f3;
          }

          .obs-box {
            margin-top: 12px;
            padding: 10px 12px;
            border: 1px solid #cfcfcf;
            background: #fafafa;
          }

          .obs-title {
            font-weight: 700;
            margin-bottom: 4px;
          }

          .section {
            margin-top: 18px;
            page-break-inside: avoid;
          }

          .section-title {
            font-size: 14px;
            font-weight: 700;
            padding: 8px 10px;
            background: #111;
            color: #fff;
            margin: 0 0 8px 0;
          }

          table {
            width: 100%;
            border-collapse: collapse;
          }

          th, td {
            border: 1px solid #cfcfcf;
            padding: 7px 8px;
            vertical-align: top;
            text-align: left;
          }

          th {
            background: #f3f3f3;
            font-weight: 700;
          }

          .status-ok {
            font-weight: 700;
            color: #0b6b2f;
          }

          .status-bad {
            font-weight: 700;
            color: #9f1d1d;
          }

          .status-na {
            color: #555;
          }

          .muted {
            color: #666;
          }

          .footer {
            margin-top: 18px;
            padding-top: 8px;
            border-top: 1px solid #ddd;
            font-size: 11px;
            color: #555;
          }

          .actions {
            margin: 0 0 14px 0;
          }

          .actions button {
            border: 1px solid #111;
            background: #111;
            color: #fff;
            padding: 8px 12px;
            font-size: 12px;
            cursor: pointer;
            border-radius: 6px;
            margin-right: 8px;
          }

          .actions button.secondary {
            background: #fff;
            color: #111;
          }

          @media print {
            .actions {
              display: none !important;
            }

            a {
              color: #111;
              text-decoration: none;
            }
          }
        </style>
      </head>
      <body>
        <div class="page">
          <div class="actions">
            <button onclick="window.print()">Guardar / Exportar a PDF</button>
            <button class="secondary" onclick="window.close()">Cerrar</button>
          </div>

          <div class="header">
            <div class="brand">ARY</div>
            <div class="subtitle">DETALLE DE BITÁCORA</div>

            <table class="meta">
              <tr>
                <td class="label">Folio</td>
                <td>#${esc(h.id)}</td>
                <td class="label">Fecha</td>
                <td>${fmtDate(h.date)}</td>
              </tr>
              <tr>
                <td class="label">Estación</td>
                <td>${esc(h.station_name || '—')}</td>
                <td class="label">Turno</td>
                <td>${esc(h.shift || '—')}</td>
              </tr>
              <tr>
                <td class="label">Empleado</td>
                <td>${esc(h.employee_name || '—')}</td>
                <td class="label">Checklist</td>
                <td>${esc(h.checklist_name || h.checklist_code || '—')}</td>
              </tr>
              <tr>
                <td class="label">Código checklist</td>
                <td>${esc(h.checklist_code || '—')}</td>
                <td class="label">Score</td>
                <td>${h.score == null ? '—' : esc(String(h.score) + '%')}</td>
              </tr>
            </table>

            ${h.observations ? `
              <div class="obs-box">
                <div class="obs-title">Observación general</div>
                <div>${esc(h.observations)}</div>
              </div>
            ` : ''}
          </div>

          ${sections.map(sec => `
            <div class="section">
              <div class="section-title">${esc(sec.title)}</div>
              <table>
                <thead>
                  <tr>
                    <th style="width:36%">Expectativa</th>
                    <th style="width:12%">Estado</th>
                    <th style="width:24%">Observación</th>
                    <th style="width:12%">Foto</th>
                    <th style="width:16%">Aprobación</th>
                  </tr>
                </thead>
                <tbody>
                  ${(sec.items || []).map(it => `
                    <tr>
                      <td>${esc(it.text || '—')}</td>
                      <td>
                        ${
                          it.complies === 1
                            ? '<span class="status-ok">Cumple</span>'
                            : it.complies === 0
                              ? '<span class="status-bad">No cumple</span>'
                              : '<span class="status-na">—</span>'
                        }
                      </td>
                      <td>${it.observation ? esc(it.observation) : '<span class="muted">—</span>'}</td>
                      <td>${renderPhotoPreviews(it, { pdf: true })}</td>
                      <td>${esc(renderApprovalCellForPdf(it))}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `).join('')}

          <div class="footer">
            Documento generado desde Bitácora ARY.
          </div>
        </div>
      </body>
      </html>
    `;

    const win = window.open('', '_blank', 'width=1100,height=900');
    if (!win) {
      alert('El navegador bloqueó la ventana emergente. Permite pop-ups para exportar a PDF.');
      return;
    }

    win.document.open();
    win.document.write(printableHtml);
    win.document.close();
  }

  app.innerHTML = `
    <div class="card"><div class="card-body">
      <div class="section-title">
        <span class="section-dot"></span><h1 class="h4 m-0">Bitácora</h1>
      </div>

      <form method="GET" action="/bitacora.html" class="row g-2 align-items-end" id="filters">
        <div class="col-sm-2">
          <label class="form-label">Desde</label>
          <input type="date" name="from" class="form-control control" value="${esc(qs.get('from') || '')}">
        </div>
        <div class="col-sm-2">
          <label class="form-label">Hasta</label>
          <input type="date" name="to" class="form-control control" value="${esc(qs.get('to') || '')}">
        </div>
        <div class="col-sm-3">
          <label class="form-label">Estación</label>
          <select name="station_id" id="fStation" class="form-select control"><option value="">-- Todas --</option></select>
        </div>
        <div class="col-sm-2">
          <label class="form-label">Checklist</label>
          <select name="checklist_code" id="fChecklist" class="form-select control"><option value="">-- Todos --</option></select>
        </div>
        <div class="col-sm-1">
          <label class="form-label">Turno</label>
          <select name="shift" class="form-select control">
            <option value="">--</option>
            ${['matutino', 'vespertino', 'nocturno', 'jg'].map(x => `
              <option value="${x}" ${qs.get('shift') === x ? 'selected' : ''}>${x}</option>
            `).join('')}
          </select>
        </div>
        <div class="col-sm-1">
          <label class="form-label">Empleado</label>
          <input type="text" name="employee" class="form-control control" value="${esc(qs.get('employee') || '')}" placeholder="Nombre...">
        </div>
        <div class="col-sm-1 d-grid">
          <button class="btn btn-brand">Buscar</button>
        </div>
      </form>

      <hr class="my-3">

      <div class="row g-3">
        <div class="col-lg-4">
          <div class="card"><div class="card-body">
            <div class="d-flex justify-content-between align-items-center">
              <div class="small muted fw-bold">Últimos registros (1 por estación)</div>
              <button type="button" class="btn btn-sm btn-outline" id="btnReload"><i class="bi bi-arrow-clockwise"></i></button>
            </div>
            <div class="mt-3" id="logList"><div class="text-center muted py-4">Cargando...</div></div>
          </div></div>
        </div>

        <div class="col-lg-8" id="detailWrap">
          <div class="card"><div class="card-body text-center muted py-5">
            Selecciona un registro 👈
          </div></div>
        </div>
      </div>
    </div></div>
  `;

  async function loadStations() {
    const r = await fetch('/api/stations');
    const arr = await r.json();
    const sel = document.getElementById('fStation');
    const current = qs.get('station_id') || '';
    sel.innerHTML = '<option value="">-- Todas --</option>' + arr.map(s =>
      `<option value="${esc(s.id)}" ${String(current) === String(s.id) ? 'selected' : ''}>${esc(s.name)}</option>`
    ).join('');
  }

  async function loadChecklists() {
    const r = await fetch('/api/checklists');
    const arr = await r.json();
    const sel = document.getElementById('fChecklist');
    const current = qs.get('checklist_code') || '';
    sel.innerHTML = '<option value="">-- Todos --</option>' + arr.map(c =>
      `<option value="${esc(c.code)}" ${String(current) === String(c.code) ? 'selected' : ''}>${esc(c.name)}</option>`
    ).join('');
  }

  async function loadList() {
    const list = document.getElementById('logList');
    list.innerHTML = `<div class="text-center muted py-4">Cargando...</div>`;

    const params = new URLSearchParams(window.location.search);
    params.delete('id');
    params.delete('check_id');
    params.delete('checkId');

    // 1 por estación
    params.set('latest_station', '1');

    // ✅ SOLO NO CUMPLE
    params.set('only_fail', '1');

    const r = await fetch('/api/checks?' + params.toString());
    const arr = await r.json();

    if (!Array.isArray(arr) || arr.length === 0) {
      list.innerHTML = `<div class="text-center muted py-4">No se encontraron registros.</div>`;
      return;
    }

    list.innerHTML = arr.map(it => {
      const isFail = Number(it.HasFail) === 1;
      const active = selectedId && String(selectedId) === String(it.id);

      return `
        <div class="card mb-2 ${active ? 'border-primary' : ''}" data-id="${esc(it.id)}" style="cursor:pointer">
          <div class="card-body">
            <div class="d-flex flex-wrap gap-2 mb-2">
              ${chip('', '🏢 ' + (it.station_name || ''))}
              ${chip('', '📋 ' + (it.checklist_code || ''))}
              ${chip('', '🕒 ' + (it.shift || ''))}
              <span class="badge ${isFail ? 'text-bg-danger' : 'text-bg-success'}">${isFail ? 'NO CUMPLE' : 'CUMPLE'}</span>
              ${chip('', '⭐ ' + (it.score == null ? '—' : (it.score + '%')))}
            </div>

            <div class="d-flex justify-content-between align-items-center">
              <div class="fw-bold">👤 ${esc(it.employee_name || '')}</div>
              <div class="small muted">#${esc(it.id || '')}</div>
            </div>

            <div class="mt-2 d-flex gap-2">
              <a class="btn btn-sm btn-outline" href="/detalle.html?id=${encodeURIComponent(it.id)}">Abrir</a>
              <button type="button" class="btn btn-sm btn-brand" data-open="${esc(it.id)}">Ver aquí</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-open]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        openDetail(e.currentTarget.getAttribute('data-open'));
      });
    });
  }

  async function openDetail(id) {
    selectedId = id;

    const wrap = document.getElementById('detailWrap');
    wrap.innerHTML = `<div class="card"><div class="card-body"><div class="text-center muted py-4">Cargando detalle...</div></div></div>`;

    const r = await fetch('/api/checks/' + encodeURIComponent(id));
    const data = await r.json();

    if (data?.error) {
      wrap.innerHTML = `<div class="alert alert-danger">${esc(data.error)}</div>`;
      return;
    }

    currentDetailData = data;

    const h = data.head;

    wrap.innerHTML = `
      <div class="card"><div class="card-body">
        <div class="d-flex justify-content-between align-items-start gap-2 flex-wrap">
          <div>
            <h2 class="h5 m-0">Detalle #${esc(h.id)}</h2>
            <div class="small muted mt-1">
              📅 ${esc(String(h.date).slice(0,10))} • 🕒 ${esc(h.shift)} • 🏢 ${esc(h.station_name)}
              • 👤 ${esc(h.employee_name)} • 📋 ${esc(h.checklist_code)}
            </div>
          </div>

          <div>
            <button type="button" class="btn btn-sm btn-danger" id="btnExportPdf">
              <i class="bi bi-file-earmark-pdf"></i> Exportar a PDF
            </button>
          </div>
        </div>

        ${h.observations ? `<div class="small muted mt-2"><strong>Obs. general:</strong> ${esc(h.observations)}</div>` : ''}

        <hr>

        ${(data.sections || []).map(sec => `
          <div class="mb-3">
            <div class="fw-bold mb-2">${esc(sec.title)}</div>
            <div class="table-responsive">
              <table class="table table-sm align-middle">
                <thead>
                  <tr>
                    <th>Expectativa</th>
                    <th>Estado</th>
                    <th>Obs</th>
                    <th>Foto</th>
                    <th style="min-width:260px">Aprobó</th>
                  </tr>
                </thead>
                <tbody>
                  ${(sec.items || []).map(it => `
                    <tr>
                      <td>${esc(it.text)}</td>
                      <td>
                        ${
                          it.complies === 1 ? '<span class="badge text-bg-success">Cumple</span>' :
                          it.complies === 0 ? '<span class="badge text-bg-danger">No cumple</span>' :
                          '<span class="badge text-bg-secondary">—</span>'
                        }
                      </td>
                      <td class="muted">${it.observation ? esc(it.observation) : '<span style="opacity:.35">-</span>'}</td>
                      <td>${renderPhotoPreviews(it)}</td>
                      <td>
                        ${renderApprovalCell(it)}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `).join('')}
      </div></div>
    `;

    const btnExport = document.getElementById('btnExportPdf');
    if (btnExport) {
      btnExport.addEventListener('click', () => {
        openPrintWindowForDetail(currentDetailData);
      });
    }
  }

  document.getElementById('btnReload').addEventListener('click', () => {
    selectedId = null;
    currentDetailData = null;
    document.getElementById('detailWrap').innerHTML = `
      <div class="card"><div class="card-body text-center muted py-5">Selecciona un registro 👈</div></div>
    `;
    loadList();
  });

  (async function init() {
    await loadStations();
    await loadChecklists();
    await loadList();

    if (directCheckId) {
      await openDetail(directCheckId);
      document.getElementById('detailWrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  })();
})();