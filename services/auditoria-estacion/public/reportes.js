(() => {
  const api = window.API_URL || "";

    const state = {
    data: null,
    filtros: null,
    modalCorreo: null,
    checklists: []
    };

  const $ = (id) => document.getElementById(id);

  function esc(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function moneyText(value) {
    return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
  }

  function fmtDate(value) {
    const s = String(value || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [y, m, d] = s.split("-");
      return `${d}/${m}/${y}`;
    }
    return s || "-";
  }

  function pct(value) {
    const n = Number(value || 0);
    return `${Math.round(n)}%`;
  }

  function setMsg(message = "", isError = false) {
    const el = $("msg");
    if (!el) return;
    el.textContent = message;
    el.className = isError ? "mt-3 text-danger fw-semibold" : "mt-3 text-muted";
  }

  async function fetchJson(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });

    const text = await res.text();
    let data = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { error: text || "Respuesta inválida del servidor" };
    }

    if (!res.ok) {
      throw new Error(data?.error || `Error HTTP ${res.status}`);
    }

    return data;
  }

  function todayYMD() {
    const d = new Date();
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tz).toISOString().slice(0, 10);
  }

  function firstDayMonthYMD() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-01`;
  }

  function setDefaultDates() {
    if (!$("desde").value) $("desde").value = firstDayMonthYMD();
    if (!$("hasta").value) $("hasta").value = todayYMD();
  }

  function fillSelect(selectId, rows, valueKey, textKey, firstText) {
  const el = $(selectId);
  if (!el) return;

  const current = el.value;
  el.innerHTML = `<option value="">${esc(firstText)}</option>`;

  for (const row of rows || []) {
    const opt = document.createElement("option");
    opt.value = row[valueKey];
    opt.textContent = row[textKey];
    el.appendChild(opt);
  }

  if ([...el.options].some((o) => o.value === current)) {
    el.value = current;
  }
}


function ensureStationPickerResponsiveStyles() {
  if ($("stationPickerResponsiveStyles")) return;

  const style = document.createElement("style");
  style.id = "stationPickerResponsiveStyles";
  style.textContent = `
    #stationPickerWrap {
      width: 100%;
      min-width: 0;
    }

    #stationPickerButton {
      width: 100%;
      min-width: 0;
      overflow: hidden;
    }

    #stationPickerLabel {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    #stationPickerWrap .dropdown-menu {
      box-sizing: border-box;
      max-width: min(420px, calc(100vw - 32px));
    }

    #stationOptions label {
      min-width: 0;
    }

    #stationOptions label span {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    @media (max-width: 768px) {
      #stationPickerWrap .dropdown-menu.show {
        position: static !important;
        inset: auto !important;
        transform: none !important;
        width: 100% !important;
        min-width: 100% !important;
        max-width: 100% !important;
        margin-top: .5rem !important;
      }
    }
  `;

  document.head.appendChild(style);
}

function getSelectedStationIds() {
  const el = $("stationId");
  if (!el) return [];

  return [...el.selectedOptions]
    .map((opt) => String(opt.value || "").trim())
    .filter((value) => /^\d+$/.test(value));
}

function syncStationPicker() {
  const select = $("stationId");
  const label = $("stationPickerLabel");
  if (!select || !label) return;

  const selected = [...select.selectedOptions]
    .filter((opt) => String(opt.value || "").trim());

  if (!selected.length) {
    label.textContent = "Todas";
  } else if (selected.length === 1) {
    label.textContent = selected[0].textContent || "1 estación";
  } else if (selected.length <= 3) {
    label.textContent = selected
      .map((opt) => opt.textContent || opt.value)
      .join(", ");
  } else {
    label.textContent = `${selected.length} estaciones seleccionadas`;
  }
}

function clearStationSelection() {
  const select = $("stationId");
  if (!select) return;

  [...select.options].forEach((opt) => {
    opt.selected = false;
  });

  document.querySelectorAll("#stationOptions input[data-station-id]")
    .forEach((input) => {
      input.checked = false;
    });

  syncStationPicker();
}

function fillStationPicker(rows = []) {
  const select = $("stationId");
  if (!select) return;

  ensureStationPickerResponsiveStyles();

  const previous = new Set(getSelectedStationIds());

  select.multiple = true;
  select.classList.add("d-none");
  select.innerHTML = "";

  for (const row of rows || []) {
    const opt = document.createElement("option");
    opt.value = row.id;
    opt.textContent = row.name;
    opt.selected = previous.has(String(row.id));
    select.appendChild(opt);
  }

  let wrap = $("stationPickerWrap");

  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "stationPickerWrap";
    wrap.className = "dropdown w-100";

    wrap.innerHTML = `
      <button
        class="form-select text-start w-100"
        type="button"
        id="stationPickerButton"
        data-bs-toggle="dropdown"
        data-bs-auto-close="outside"
        aria-expanded="false"
        style="min-width:0;">
        <span
          id="stationPickerLabel"
          class="d-block text-truncate"
          style="padding-right:24px;">
          Todas
        </span>
      </button>

      <div
        class="dropdown-menu p-2 shadow"
        aria-labelledby="stationPickerButton"
        style="
          width:100%;
          min-width:100%;
          max-width:min(420px, calc(100vw - 32px));
          max-height:320px;
          overflow-y:auto;
        ">

        <button
          class="btn btn-sm btn-outline-secondary w-100 mb-2"
          id="stationAll"
          type="button">
          Todas
        </button>

        <div id="stationOptions"></div>
      </div>
    `;

    select.insertAdjacentElement("afterend", wrap);

    $("stationOptions")?.addEventListener("change", (e) => {
      const input = e.target.closest("input[data-station-id]");
      if (!input) return;

      const opt = [...select.options]
        .find((item) => String(item.value) === String(input.value));

      if (opt) opt.selected = input.checked;

      syncStationPicker();
      enableActions(false);
    });

    $("stationAll")?.addEventListener("click", () => {
      clearStationSelection();
      enableActions(false);
    });
  }

  const box = $("stationOptions");
  if (!box) return;

  box.innerHTML = (rows || []).map((row) => {
    const id = String(row.id);
    const name = String(row.name || "Sin nombre");
    const checked = previous.has(id) ? "checked" : "";

    return `
      <label class="form-check d-flex align-items-center gap-2 px-2 py-2 mb-0 rounded" style="cursor:pointer;">
        <input
          class="form-check-input mt-0"
          type="checkbox"
          value="${esc(id)}"
          data-station-id="${esc(id)}"
          ${checked}
        />
        <span class="flex-grow-1">${esc(name)}</span>
      </label>`;
  }).join("");

  syncStationPicker();
}

function getChecklistIdByCode(code) {
  const wanted = String(code || "").trim().toUpperCase();

  const row = (state.checklists || []).find((c) =>
    String(c.code || "").trim().toUpperCase() === wanted
  );

  return row ? String(row.id) : "";
}

function setReporteChecklist(code) {
  const select = $("checklistId");
  if (!select) return;

  if (!code) {
    select.value = "";
    enableActions(false);
    setMsg("Reporte general seleccionado.");
    return true;
  }

  const id = getChecklistIdByCode(code);

  if (!id) {
    alert("No se encontró el checklist: " + code);
    return false;
  }

  select.value = id;
  enableActions(false);

  if (code === "REVISION_FUNCIONAMIENTO_ES") {
    setMsg("Reporte dividido: REVISION FUNCIONAMIENTO E.S.");
  } else if (code === "JG_PUNTOS_REVISION") {
    setMsg("Reporte dividido: JG - PUNTOS DE REVISION.");
  }

  return true;
}

function injectChecklistButtons() {
  if ($("quickChecklistButtons")) return;

  const select = $("checklistId");
  if (!select || !select.parentElement) return;

  const box = document.createElement("div");
  box.id = "quickChecklistButtons";
  box.className = "d-flex flex-wrap gap-2 mt-2";

  box.innerHTML = `
    <button type="button" class="btn btn-sm btn-outline-secondary" data-report-checklist="">
      <i class="bi bi-list-ul"></i> General
    </button>

    <button type="button" class="btn btn-sm btn-outline-primary" data-report-checklist="REVISION_FUNCIONAMIENTO_ES">
      <i class="bi bi-fuel-pump"></i> Funcionamiento E.S.
    </button>

    <button type="button" class="btn btn-sm btn-outline-warning" data-report-checklist="JG_PUNTOS_REVISION">
      <i class="bi bi-clipboard-check"></i> Revisión JG
    </button>
  `;

  select.parentElement.appendChild(box);

  box.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-report-checklist]");
    if (!btn) return;

    const code = btn.getAttribute("data-report-checklist") || "";
    const ok = setReporteChecklist(code);

    if (!ok) return;

    try {
      await consultar();
    } catch (err) {
      console.error(err);
    }
  });
}

async function loadCatalogos() {
  setMsg("Cargando catálogos...");
  const data = await fetchJson(`${api}/api/reportes/catalogos`);

  state.checklists = data.checklists || [];

  let stations = Array.isArray(data.stations) ? data.stations : [];

  if (!stations.length) {
    const fallbackStations = await fetchJson(`${api}/api/stations`);
    stations = Array.isArray(fallbackStations) ? fallbackStations : [];
  }

  fillStationPicker(stations);
  fillSelect("employeeId", data.employees || [], "id", "full_name", "Todos");
  fillSelect("checklistId", state.checklists, "id", "name", "Todos");

  injectChecklistButtons();

  setMsg("Listo. Puede generar reporte General, Funcionamiento E.S. o Revisión JG.");
}

  function buildParams() {
    const desde = $("desde").value;
    const hasta = $("hasta").value;

    if (!desde) throw new Error("Seleccione fecha desde.");
    if (!hasta) throw new Error("Seleccione fecha hasta.");
    if (desde > hasta) throw new Error("La fecha desde no puede ser mayor que la fecha hasta.");

    const params = new URLSearchParams();
    params.set("desde", desde);
    params.set("hasta", hasta);

    const stationIds = getSelectedStationIds();
    if (stationIds.length) {
      params.set("stationIds", stationIds.join(","));
    }

    const map = {
      employeeId: "employeeId",
      checklistId: "checklistId",
      turno: "turno",
      resultado: "resultado",
      conObs: "conObs",
      conFoto: "conFoto",
    };

    for (const [id, param] of Object.entries(map)) {
      const value = $(id)?.value;
      if (value) params.set(param, value);
    }

    return params;
  }

  function getFiltrosObject() {
    const params = buildParams();
    return Object.fromEntries(params.entries());
  }

  function enableActions(enabled) {
    $("btnPdf").disabled = !enabled;
    $("btnExcel").disabled = !enabled;
    $("btnCorreo").disabled = !enabled;
  }

  function metricHtml(label, value, help, icon) {
    return `
      <div class="col-12 col-sm-6 col-lg-3">
        <div class="metric-card">
          <div class="d-flex justify-content-between align-items-start gap-2">
            <div class="metric-label">${esc(label)}</div>
            <i class="bi ${esc(icon || "bi-graph-up")}" style="font-size:1.15rem;color:#2563eb"></i>
          </div>
          <div class="metric-value">${esc(value)}</div>
          <div class="metric-help">${esc(help || "")}</div>
        </div>
      </div>`;
  }

 function renderResumenCards(resumen = {}) {
  const el = $("resumenCards");
  if (el) el.innerHTML = "";
}

  function renderPorEstacion(rows = []) {
    const tbody = $("tbodyEstaciones");

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">Sin registros.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td class="fw-semibold">${esc(r.estacion)}</td>
        <td class="text-center">${esc(r.totalChecklists)}</td>
        <td class="text-center"><span class="badge badge-soft-ok">${esc(r.totalCumple)}</span></td>
        <td class="text-center"><span class="badge badge-soft-fail">${esc(r.totalNoCumple)}</span></td>
        <td class="text-center fw-bold">${esc(pct(r.promedio))}</td>
        <td class="text-center">${esc(r.totalObservaciones)}</td>
        <td class="text-center">${esc(r.totalFotos)}</td>
      </tr>`).join("");
  }

  function fotoLinks(fotosRaw) {
    const fotos = String(fotosRaw || "")
      .split("|")
      .map((x) => x.trim())
      .filter(Boolean);

    if (!fotos.length) return "-";

    return fotos.map((url, idx) => {
      const href = url.startsWith("http") ? url : `${api}${url}`;
      return `<a href="${esc(href)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary me-1 mb-1"><i class="bi bi-image"></i> ${idx + 1}</a>`;
    }).join("");
  }

  function resultBadge(cumple) {
    const ok = Number(cumple) === 1 || cumple === true;
    return ok
      ? `<span class="badge badge-soft-ok">CUMPLE</span>`
      : `<span class="badge badge-soft-fail">NO CUMPLE</span>`;
  }

  function renderFallas(rows = []) {
    const tbody = $("tbodyFallas");
    $("fallasCount").textContent = `${rows.length} registro(s)`;

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted py-4">No hay fallas en el rango seleccionado.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td>${esc(fmtDate(r.fecha))}</td>
        <td class="fw-semibold">${esc(r.estacion)}</td>
        <td>${esc(r.colaborador)}</td>
        <td>${esc(r.checklist)}</td>
        <td>${esc(r.categoria)}</td>
        <td>${esc(r.item)}</td>
        <td>${esc(r.observacion_item || r.observacion_general || "Sin observación")}</td>
        <td class="text-center">${fotoLinks(r.fotos)}</td>
      </tr>`).join("");
  }

  function renderObservaciones(rows = []) {
    const box = $("observacionesBox");
    $("observacionesCount").textContent = `${rows.length} observación(es)`;

    if (!rows.length) {
      box.innerHTML = `<div class="col-12"><div class="empty-state">No hay observaciones en el rango seleccionado.</div></div>`;
      return;
    }

    box.innerHTML = rows.map((r) => `
      <div class="col-12 col-lg-6">
        <div class="obs-box h-100">
          <div class="fw-bold mb-1">${esc(fmtDate(r.fecha))} · ${esc(r.estacion)}</div>
          <div class="small text-muted mb-2">${esc(r.colaborador || "")} · ${esc(r.checklist || "")} · ${esc(r.tipo || "Observación")}</div>
          ${r.categoria ? `<div class="small fw-semibold mb-1">${esc(r.categoria)}${r.item ? ` · ${esc(r.item)}` : ""}</div>` : ""}
          <div>${esc(r.observacion)}</div>
        </div>
      </div>`).join("");
  }

  function renderDetalle(rows = []) {
    const tbody = $("tbodyDetalle");
    $("detalleCount").textContent = `${rows.length} respuesta(s)`;

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted py-4">Sin registros.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td>${esc(fmtDate(r.fecha))}</td>
        <td class="fw-semibold">${esc(r.estacion)}</td>
        <td>${esc(r.colaborador)}</td>
        <td>${esc(r.turno || "-")}</td>
        <td>${esc(r.checklist || "-")}</td>
        <td>${esc(r.categoria)}</td>
        <td>${esc(r.item)}</td>
        <td>${resultBadge(r.cumple)}</td>
        <td>${esc(moneyText(r.observacion_item || "")) || "-"}</td>
        <td class="text-center">${fotoLinks(r.fotos)}</td>
      </tr>`).join("");
  }

  function renderAll(data) {
    renderResumenCards(data.resumenGeneral || {});
    renderPorEstacion(data.resumenPorEstacion || []);
    renderFallas(data.detalleNoCumple || []);
    renderObservaciones(data.observaciones || []);
    renderDetalle(data.detalle || []);
  }

  async function consultar() {
    const btn = $("btnGenerar");
    btn.disabled = true;
    enableActions(false);
    setMsg("Consultando reporte...");

    try {
      const params = buildParams();
      const data = await fetchJson(`${api}/api/reportes/por-fecha?${params.toString()}`);
      state.data = data;
      state.filtros = getFiltrosObject();
      renderAll(data);
      enableActions((data.detalle || []).length > 0 || (data.observaciones || []).length > 0);
      setMsg(`Consulta lista. ${(data.detalle || []).length} respuesta(s) encontradas.`);
    } catch (e) {
      console.error(e);
      setMsg(e.message || "No se pudo consultar el reporte.", true);
      showToast(e.message || "Error al consultar.");
    } finally {
      btn.disabled = false;
    }
  }

  function abrirPdf() {
    try {
      const params = buildParams();
      window.open(`${api}/api/reportes/por-fecha/pdf?${params.toString()}`, "_blank");
    } catch (e) {
      showToast(e.message);
    }
  }

  function descargarExcel() {
    try {
      const params = buildParams();
      window.open(`${api}/api/reportes/por-fecha/excel?${params.toString()}`, "_blank");
    } catch (e) {
      showToast(e.message);
    }
  }

  function abrirModalCorreo() {
    if (!state.modalCorreo) {
      state.modalCorreo = new bootstrap.Modal($("modalCorreo"));
    }
    $("mailSubject").value = `Reporte de checklists ${fmtDate($("desde").value)} a ${fmtDate($("hasta").value)}`;
    state.modalCorreo.show();
  }

  async function enviarCorreo() {
    const btn = $("enviarCorreo");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm"></span> Enviando...`;

    try {
      const filtros = getFiltrosObject();
      const payload = {
        ...filtros,
        to: $("mailTo").value,
        subject: $("mailSubject").value,
        message: $("mailMessage").value,
      };

      const res = await fetchJson(`${api}/api/reportes/por-fecha/enviar-correo`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      state.modalCorreo?.hide();
      showToast(res.message || "Correo enviado correctamente.");
    } catch (e) {
      console.error(e);
      showToast(e.message || "No se pudo enviar el correo.");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="bi bi-send"></i> Enviar`;
    }
  }

  function limpiar() {
    clearStationSelection();
    $("employeeId").value = "";
    $("checklistId").value = "";
    $("turno").value = "";
    $("resultado").value = "";
    $("conObs").value = "";
    $("conFoto").value = "";
    setDefaultDates();
    setMsg("Filtros limpiados.");
  }

  function bindEvents() {
    $("btnGenerar").addEventListener("click", consultar);
    $("btnLimpiar").addEventListener("click", limpiar);
    $("btnPdf").addEventListener("click", abrirPdf);
    $("btnExcel").addEventListener("click", descargarExcel);
    $("btnCorreo").addEventListener("click", abrirModalCorreo);
    $("enviarCorreo").addEventListener("click", enviarCorreo);

    for (const id of ["desde", "hasta", "stationId", "employeeId", "checklistId", "turno", "resultado", "conObs", "conFoto"]) {
      $(id)?.addEventListener("change", () => enableActions(false));
    }
  }

  async function init() {
    try {
      setDefaultDates();
      bindEvents();
      await loadCatalogos();
    } catch (e) {
      console.error(e);
      setMsg(e.message || "Error al cargar reportes.", true);
      showToast(e.message || "Error al cargar reportes.");
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
