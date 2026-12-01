(() => {
  const $ = (id) => document.getElementById(id);

  const state = {
    resumen: [],
    fallasByEstacion: new Map(),
    detalleGlobal: null,
    obsByChecklist: new Map(),
    buscado: false
  };

  // Mismo puerto que el backend: http://10.20.20.154:4025/reportes.html
  const api = window.API_BASE || "";

  const fmt = (n) => Number(n || 0).toLocaleString("es-MX");
  const pct = (n) => `${Number(n || 0).toFixed(1)}%`;
  const safe = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));

  const EMPTY_OBS = new Set([
    "", "-", "--", "sin observacion", "sin observación", "sin obs", "s/o",
    "no aplica", "n/a", "na", "ninguna", "ninguno", "null", "undefined"
  ]);

  const CHECKLIST_FIELDS = [
    "checklistId", "ChecklistId", "idChecklist", "IdChecklist", "ID_CHECKLIST",
    "bitacoraId", "BitacoraId", "BitácoraId", "idBitacora", "IdBitacora", "ID_BITACORA",
    "folio", "Folio"
  ];

  const ESTACION_ID_FIELDS = ["estacionId", "EstacionId", "idEstacion", "IdEstacion", "ID_ESTACION"];
  const ESTACION_FIELDS = ["estacion", "Estacion", "Estación", "EstacionNombre", "nombreEstacion", "NombreEstacion"];
  const FECHA_FIELDS = ["fecha", "Fecha", "fechaChecklist", "FechaChecklist", "createdAt", "CreatedAt"];
  const TURNO_FIELDS = ["turno", "Turno", "nombreTurno", "NombreTurno"];
  const COLABORADOR_FIELDS = ["colaborador", "Colaborador", "ColaboradorNombre", "usuario", "Usuario", "responsable", "Responsable"];
  const CALIFICACION_FIELDS = ["calificacion", "Calificacion", "Calificación", "promedio", "Promedio", "porcentaje", "Porcentaje"];

  const APARTADO_FIELDS = [
    "apartado", "Apartado", "APARTADO", "categoria", "Categoria", "Categoría", "CATEGORIA",
    "nombreApartado", "NombreApartado", "ApartadoNombre", "apartadoNombre", "tituloApartado", "TituloApartado", "seccion", "Seccion", "Sección", "Modulo", "módulo", "ModuloNombre"
  ];

  const ITEM_FIELDS = [
    "item", "Item", "ItemNombre", "nombreItem", "NombreItem", "concepto", "Concepto",
    "pregunta", "Pregunta", "descripcion", "Descripción", "Descripcion", "MatrizConcepto", "matrizConcepto"
  ];

  const OBS_ITEM_FIELDS = [
    "observacion", "Observacion", "Observación", "observaciones", "Observaciones", "OBSERVACIONES",
    "comentario", "Comentario", "comentarios", "Comentarios", "nota", "Nota", "notas", "Notas",
    "detalle", "Detalle"
  ];

  const OBS_APARTADO_FIELDS = [
    "observacionApartado", "ObservacionApartado", "ObservaciónApartado",
    "observacionesApartado", "ObservacionesApartado",
    "observacion_apartado", "Observacion_Apartado", "OBSERVACION_APARTADO",
    "observaciones_apartado", "Observaciones_Apartado", "OBSERVACIONES_APARTADO",
    "observacionGeneral", "ObservacionGeneral", "observacionesGenerales", "ObservacionesGenerales",
    "comentarioApartado", "ComentarioApartado", "notaApartado", "NotaApartado", "texto", "Texto", "descripcionObservacion", "DescripcionObservacion"
  ];

  const TIPO_FIELDS = ["tipo", "Tipo", "origen", "Origen", "tabla", "Tabla", "source", "Source"];

  function normKey(k) {
    return String(k ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\s_\-.]+/g, "")
      .toLowerCase();
  }

  function clean(v) {
    return String(v ?? "").replace(/\s+/g, " ").trim();
  }

  function hasText(v) {
    const s = clean(v);
    return Boolean(s) && !EMPTY_OBS.has(s.toLowerCase());
  }

  function pick(row, names, fallback = "") {
    if (!row || typeof row !== "object") return fallback;

    for (const n of names) {
      if (Object.prototype.hasOwnProperty.call(row, n) && row[n] !== null && row[n] !== undefined && String(row[n]).trim() !== "") {
        return row[n];
      }
    }

    const wanted = new Set(names.map(normKey));
    for (const [k, v] of Object.entries(row)) {
      if (wanted.has(normKey(k)) && v !== null && v !== undefined && String(v).trim() !== "") {
        return v;
      }
    }

    return fallback;
  }

  function firstRaw(row, names) {
    if (!row || typeof row !== "object") return undefined;

    for (const n of names) {
      if (Object.prototype.hasOwnProperty.call(row, n) && row[n] !== null && row[n] !== undefined && String(row[n]).trim() !== "") {
        return row[n];
      }
    }

    const wanted = new Set(names.map(normKey));
    for (const [k, v] of Object.entries(row)) {
      if (wanted.has(normKey(k)) && v !== null && v !== undefined && String(v).trim() !== "") {
        return v;
      }
    }

    return undefined;
  }

  function parseMaybeJson(v) {
    if (typeof v !== "string") return v;
    const s = v.trim();
    if (!s || !(s.startsWith("{") || s.startsWith("["))) return v;
    try {
      return JSON.parse(s);
    } catch {
      return v;
    }
  }

  function normalizeApartadoName(v) {
    const s = clean(v);
    return s ? s.toUpperCase() : "SIN APARTADO";
  }

  function addUnique(arr, value) {
    const text = clean(value);
    if (!hasText(text)) return;
    const exists = arr.some((x) => normKey(x) === normKey(text));
    if (!exists) arr.push(text);
  }


  function sameId(a, b) {
    const aa = clean(a);
    const bb = clean(b);
    return Boolean(aa && bb) && normKey(aa) === normKey(bb);
  }

  function rowChecklistId(row) {
    return clean(pick(row, CHECKLIST_FIELDS, ""));
  }

  function dateKey(v) {
    const s = String(v ?? "").trim();
    if (!s) return "";

    const iso = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) return `${iso[1]}-${String(iso[2]).padStart(2, "0")}-${String(iso[3]).padStart(2, "0")}`;

    const mx = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (mx) return `${mx[3]}-${String(mx[2]).padStart(2, "0")}-${String(mx[1]).padStart(2, "0")}`;

    return s.slice(0, 10).toLowerCase();
  }

  function isHeaderLike(apartado, observacion) {
    const ap = normKey(apartado);
    const obs = normKey(observacion);
    if (["categoria", "categoría", "apartado", "ap"].includes(ap)) return true;
    if (["observacionapartado", "observacionesapartado", "observacion", "observaciones"].includes(obs)) return true;
    return false;
  }

  function isExplicitObsContainerKey(key) {
    const k = normKey(key);
    return (
      k.includes("observacionapartado") ||
      k.includes("observacionesapartado") ||
      k.includes("observacionesporapartado") ||
      k.includes("observacionporapartado") ||
      k.includes("obsapartado") ||
      k.includes("observacionesgenerales")
    );
  }

  function isDataContainerKey(key) {
    const k = normKey(key);
    return isExplicitObsContainerKey(key) || [
      "data", "datos", "rows", "registros", "result", "results", "items", "lista", "listado",
      "detalle", "detalles", "observaciones"
    ].includes(k);
  }

  function rowMatchesChecklistGroup(row, group) {
    if (!row || !group) return false;

    const id = rowChecklistId(row);
    if (id && group.checklistId) return sameId(id, group.checklistId);
    if (id && !group.checklistId) return false;

    const rowDate = dateKey(pick(row, FECHA_FIELDS, ""));
    const groupDate = dateKey(group.fecha);
    const rowColaborador = clean(pick(row, COLABORADOR_FIELDS, ""));
    const groupColaborador = clean(group.colaborador || "");
    const rowStation = clean(pick(row, ESTACION_ID_FIELDS, "") || pick(row, ESTACION_FIELDS, ""));
    const groupStationKeys = [group.estacionId, group.estacion].map(clean).filter(Boolean);

    if (!rowDate && !rowColaborador && !rowStation) return false;
    if (rowDate && groupDate && rowDate !== groupDate) return false;
    if (rowColaborador && groupColaborador && !sameId(rowColaborador, groupColaborador)) return false;
    if (rowStation && groupStationKeys.length && !groupStationKeys.some((x) => sameId(rowStation, x))) return false;

    // Sin checklistId solo aceptamos una fila si trae al menos fecha o colaborador para no pegar históricos completos.
    return Boolean(rowDate || rowColaborador);
  }

  function attachGroupIdentity(row, group) {
    return {
      ...row,
      ChecklistId: rowChecklistId(row) || group.checklistId,
      EstacionId: pick(row, ESTACION_ID_FIELDS, "") || group.estacionId,
      EstacionNombre: pick(row, ESTACION_FIELDS, "") || group.estacion,
      Fecha: pick(row, FECHA_FIELDS, "") || group.fecha,
      Turno: pick(row, TURNO_FIELDS, "") || group.turno,
      ColaboradorNombre: pick(row, COLABORADOR_FIELDS, "") || group.colaborador,
      Calificacion: pick(row, CALIFICACION_FIELDS, "") || group.calificacion
    };
  }

  function extractObsApartadoList(row, fallbackApartado) {
    const out = [];
    const rawValue = firstRaw(row, OBS_APARTADO_FIELDS);
    const parsed = parseMaybeJson(rawValue);

    function push(apartado, observacion) {
      const obs = clean(observacion);
      if (!hasText(obs)) return;
      out.push({ apartado: normalizeApartadoName(apartado || fallbackApartado), observacion: obs });
    }

    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item === "string") {
          push(fallbackApartado, item);
        } else if (item && typeof item === "object") {
          const ap = pick(item, APARTADO_FIELDS, fallbackApartado);
          const obs = pick(item, [...OBS_APARTADO_FIELDS, ...OBS_ITEM_FIELDS], "");
          push(ap, obs);
        }
      }
    } else if (parsed && typeof parsed === "object") {
      const directObs = pick(parsed, [...OBS_APARTADO_FIELDS, ...OBS_ITEM_FIELDS], "");
      if (hasText(directObs)) {
        push(pick(parsed, APARTADO_FIELDS, fallbackApartado), directObs);
      } else {
        for (const [ap, obs] of Object.entries(parsed)) {
          if (Array.isArray(obs)) {
            for (const one of obs) push(ap, typeof one === "object" ? pick(one, [...OBS_APARTADO_FIELDS, ...OBS_ITEM_FIELDS], "") : one);
          } else if (obs && typeof obs === "object") {
            push(ap, pick(obs, [...OBS_APARTADO_FIELDS, ...OBS_ITEM_FIELDS], ""));
          } else {
            push(ap, obs);
          }
        }
      }
    } else if (hasText(parsed)) {
      push(fallbackApartado, parsed);
    }

    return out;
  }

  function todayYMD() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function daysAgoYMD(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function fmtFecha(v) {
    const s = String(v || "").trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      const [y, m, d] = s.slice(0, 10).split("-");
      return `${d}/${m}/${y}`;
    }
    return s || "-";
  }

  function getSelectedEstacionIds() {
    const checked = [...document.querySelectorAll(
      '#estacionPickerOptions input[data-estacion-id]:checked'
    )]
      .map((input) => String(input.value || "").trim())
      .filter((value) => /^\d+$/.test(value));

    if (checked.length) {
      return [...new Set(checked)];
    }

    const sel = $("estacionId");
    if (!sel) return [];

    return [...sel.selectedOptions]
      .map((opt) => String(opt.value || "").trim())
      .filter((value) => /^\d+$/.test(value));
  }

  function getSelectedEstacionNames() {
    const sel = $("estacionId");
    if (!sel) return [];

    return [...sel.selectedOptions]
      .filter((opt) => String(opt.value || "").trim())
      .map((opt) => String(opt.textContent || opt.value).trim())
      .filter(Boolean);
  }

  function syncEstacionPicker() {
    const label = $("estacionPickerLabel");
    if (!label) return;

    const names = getSelectedEstacionNames();

    if (!names.length) {
      label.textContent = "Todas";
    } else if (names.length <= 3) {
      label.textContent = names.join(", ");
    } else {
      label.textContent = `${names.length} estaciones seleccionadas`;
    }
  }

  function clearEstacionSelection() {
    const sel = $("estacionId");
    if (!sel) return;

    [...sel.options].forEach((opt) => {
      opt.selected = false;
    });

    document.querySelectorAll("#estacionPickerOptions input[data-estacion-id]")
      .forEach((input) => {
        input.checked = false;
      });

    syncEstacionPicker();
  }

  function closeEstacionPicker() {
    const menu = $("estacionPickerMenu");
    const btn = $("estacionPickerButton");
    if (!menu || !btn) return;

    menu.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
  }

  function ensureEstacionPicker() {
    const sel = $("estacionId");
    if (!sel) return null;

    sel.multiple = true;
    sel.classList.add("estacionNativeHidden");

    let wrap = $("estacionPickerWrap");

    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "estacionPickerWrap";
      wrap.className = "estacionPickerWrap";
      wrap.innerHTML = `
        <button
          id="estacionPickerButton"
          class="estacionPickerButton"
          type="button"
          aria-haspopup="true"
          aria-expanded="false">
          <span id="estacionPickerLabel">Todas</span>
          <span class="estacionPickerChevron" aria-hidden="true">⌄</span>
        </button>

        <div id="estacionPickerMenu" class="estacionPickerMenu">
          <button id="estacionPickerTodas" class="estacionPickerTodas" type="button">
            Todas
          </button>
          <div id="estacionPickerOptions" class="estacionPickerOptions"></div>
        </div>
      `;

      sel.insertAdjacentElement("afterend", wrap);

      $("estacionPickerButton").addEventListener("click", (ev) => {
        ev.stopPropagation();
        const menu = $("estacionPickerMenu");
        const btn = $("estacionPickerButton");
        const willOpen = !menu.classList.contains("open");

        if (willOpen) {
          menu.classList.add("open");
          btn.setAttribute("aria-expanded", "true");
        } else {
          closeEstacionPicker();
        }
      });

      $("estacionPickerTodas").addEventListener("click", () => {
        clearEstacionSelection();
        state.fallasByEstacion.clear();
        state.detalleGlobal = null;
        state.obsByChecklist.clear();
      });

      $("estacionPickerOptions").addEventListener("change", (ev) => {
        const input = ev.target.closest("input[data-estacion-id]");
        if (!input) return;

        const opt = [...sel.options]
          .find((item) => String(item.value) === String(input.value));

        if (opt) {
          opt.selected = input.checked;
        }

        syncEstacionPicker();
        state.fallasByEstacion.clear();
        state.detalleGlobal = null;
        state.obsByChecklist.clear();
      });

      document.addEventListener("click", (ev) => {
        if (!wrap.contains(ev.target)) {
          closeEstacionPicker();
        }
      });

      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          closeEstacionPicker();
        }
      });
    }

    return wrap;
  }

  function fillEstacionPicker(rows = []) {
    const sel = $("estacionId");
    if (!sel) return;

    const previous = new Set(getSelectedEstacionIds());

    ensureEstacionPicker();
    sel.innerHTML = "";

    const normalized = [];

    for (const raw of rows || []) {
      const e = normalizeEstacion(raw);
      if (!e.id) continue;

      normalized.push(e);

      const opt = document.createElement("option");
      opt.value = e.id;
      opt.textContent = e.nombre || `Estación ${e.id}`;
      opt.selected = previous.has(String(e.id));
      sel.appendChild(opt);
    }

    const box = $("estacionPickerOptions");
    if (box) {
      box.innerHTML = normalized.map((e) => {
        const id = String(e.id);
        const name = e.nombre || `Estación ${id}`;
        const checked = previous.has(id) ? "checked" : "";

        return `
          <label class="estacionPickerOption">
            <input
              type="checkbox"
              value="${safe(id)}"
              data-estacion-id="${safe(id)}"
              ${checked}
            />
            <span>${safe(name)}</span>
          </label>
        `;
      }).join("");
    }

    syncEstacionPicker();
  }

  function filterRowsBySelectedStations(rows = []) {
    const selectedIds = new Set(getSelectedEstacionIds().map(String));

    if (!selectedIds.size) {
      return Array.isArray(rows) ? rows : [];
    }

    return (Array.isArray(rows) ? rows : []).filter((row) => {
      const id = String(pick(row, ESTACION_ID_FIELDS, "") || "").trim();
      return selectedIds.has(id);
    });
  }

  function buildParams() {
    const p = new URLSearchParams();
    if ($("desde").value) p.set("from", $("desde").value);
    if ($("hasta").value) p.set("to", $("hasta").value);
    const estacionIds = getSelectedEstacionIds();
    if (estacionIds.length) p.set("estacionIds", estacionIds.join(","));
    if ($("colaborador").value.trim()) p.set("colaborador", $("colaborador").value.trim());
    return p;
  }

  async function fetchJson(url, opts) {
    const r = await fetch(url, opts);
    const text = await r.text();
    let data = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { error: text };
    }

    if (!r.ok) {
      throw new Error(data?.details || data?.error || `HTTP ${r.status}`);
    }

    return data;
  }

  async function fetchJsonQuiet(url) {
    try {
      const data = await fetchJson(url);
      return Array.isArray(data) ? data : [];
    } catch (e) {
      console.debug("Endpoint opcional no disponible:", url, e.message || e);
      return [];
    }
  }

  function setMsg(text, danger = false) {
    const el = $("msg");
    el.textContent = text || "";
    el.className = danger ? "rMsg error" : "rMsg";
  }

  function normalizeEstacion(e) {
    return {
      id: pick(e, ["id", "Id", "EstacionId", "estacionId", "ID_ESTACION"], ""),
      nombre: pick(e, ["nombre", "Nombre", "EstacionNombre", "estacion", "Estacion"], "")
    };
  }

  function normalizeResumen(r) {
    const totalEvaluaciones = Number(pick(r, ["totalEvaluaciones", "TotalChecklists", "registros", "Registros"], 0));
    const totalNo = Number(pick(r, ["totalNo", "TotalFallas", "TotalNoCumple", "noCumple", "NoCumple"], 0));
    const porcentaje = Number(pick(r, ["porcentajeCumplimiento", "PromedioCalificacion", "promedio", "Promedio"], 0));

    return {
      estacionId: pick(r, ESTACION_ID_FIELDS, ""),
      estacion: pick(r, ESTACION_FIELDS, "Sin estación"),
      totalEvaluaciones,
      totalNo,
      porcentajeCumplimiento: porcentaje
    };
  }

  function normalizeFalla(row) {
    const apartado = normalizeApartadoName(pick(row, APARTADO_FIELDS, "Sin apartado"));
    const item = clean(pick(row, ITEM_FIELDS, ""));
    const obsGenerica = clean(pick(row, OBS_ITEM_FIELDS, ""));
    const obsApartadoList = extractObsApartadoList(row, apartado);
    const tipo = clean(pick(row, TIPO_FIELDS, ""));

    const pareceObsApartado =
      obsApartadoList.length > 0 ||
      /apartado|categoria|categoría|general|observaciones_apartado/i.test(tipo) ||
      (!item && hasText(obsGenerica));

    if (!obsApartadoList.length && pareceObsApartado && hasText(obsGenerica)) {
      obsApartadoList.push({ apartado, observacion: obsGenerica });
    }

    const esSoloObservacionApartado = pareceObsApartado && !item;

    return {
      checklistId: pick(row, CHECKLIST_FIELDS, ""),
      estacionId: pick(row, ESTACION_ID_FIELDS, ""),
      estacion: pick(row, ESTACION_FIELDS, "Sin estación"),
      fecha: pick(row, FECHA_FIELDS, ""),
      turno: pick(row, TURNO_FIELDS, ""),
      colaborador: pick(row, COLABORADOR_FIELDS, "Sin colaborador"),
      calificacion: pick(row, CALIFICACION_FIELDS, ""),
      apartado,
      categoria: apartado,
      item,
      observacion: !esSoloObservacionApartado && hasText(obsGenerica) ? obsGenerica : "",
      observacionesApartado: obsApartadoList,
      esSoloObservacionApartado,
      raw: row
    };
  }

  async function loadEstaciones() {
    try {
      const rows = await fetchJson(`${api}/api/estaciones`);
      fillEstacionPicker(rows || []);
    } catch (e) {
      console.error(e);
      setMsg(`No se pudieron cargar estaciones: ${e.message}`, true);
    }
  }

  function cumplimientoBadge(valor) {
    const c = Number(valor || 0);
    if (c >= 90) return "pill pillOk";
    if (c >= 75) return "pill pillWarn";
    return "pill pillBad";
  }

  function renderFooter(rows) {
    const totalEval = rows.reduce((a, r) => a + Number(r.totalEvaluaciones || 0), 0);
    const promedio = rows.length
      ? rows.reduce((a, r) => a + Number(r.porcentajeCumplimiento || 0), 0) / rows.length
      : 0;

    $("footerReporte").textContent = `Registros incluidos: ${fmt(totalEval)}${rows.length ? ` | Promedio general: ${pct(promedio)}` : ""}`;
  }

  function renderResumen(rows) {
    renderFooter(rows);

    if (!state.buscado) {
      $("tbody").innerHTML = '<tr><td class="rEmpty" colspan="5">Selecciona un rango y presiona “Generar reporte”.</td></tr>';
      $("btnPdf").disabled = true;
      $("btnCorreo").disabled = true;
      return;
    }

    if (!rows.length) {
      $("tbody").innerHTML = '<tr><td class="rEmpty" colspan="5">No se encontraron registros para ese rango.</td></tr>';
      $("btnPdf").disabled = true;
      $("btnCorreo").disabled = true;
      return;
    }

    $("btnPdf").disabled = false;
    $("btnCorreo").disabled = false;

    $("tbody").innerHTML = rows.map((r) => {
      const estacionId = String(r.estacionId || "");
      const totalNo = Number(r.totalNo || 0);
      const promedio = Number(r.porcentajeCumplimiento || 0);

      return `
        <tr>
          <td class="rStation">${safe(r.estacion)}</td>
          <td class="rNum">${fmt(r.totalEvaluaciones)}</td>
          <td class="rNum"><span class="${totalNo > 0 ? "pill pillBad" : "pill pillOk"}">${fmt(totalNo)}</span></td>
          <td class="rNum"><span class="${cumplimientoBadge(promedio)}">${pct(promedio)}</span></td>
          <td class="rActions">
            <button class="rBtn rBtnSecondary rBtnMini" type="button" data-ver-fallas="${safe(estacionId)}">Ver detalle</button>
          </td>
        </tr>
        <tr id="fallas-${safe(estacionId)}" class="hidden"><td colspan="5"></td></tr>`;
    }).join("");
  }

  function bitacoraUrl(f) {
    const id = f.checklistId || "";
    return `abitacora.html?bitacora=${encodeURIComponent(id)}`;
  }

  async function fetchObsApartadoOpcionales(params) {
    const qs = params.toString();
    const urls = [
      `${api}/api/reportes/observaciones-apartado?${qs}`,
      `${api}/api/reportes/observacionesApartado?${qs}`,
      `${api}/api/observaciones-apartado?${qs}`
    ];

    for (const url of urls) {
      const rows = await fetchJsonQuiet(url);
      if (rows.length) {
        return rows.map((r) => ({ ...r, tipo: pick(r, TIPO_FIELDS, "observacion_apartado") || "observacion_apartado" }));
      }
    }

    return [];
  }


  async function fetchJsonOptional(url) {
    try {
      return await fetchJson(url);
    } catch (e) {
      console.debug("Endpoint opcional no disponible:", url, e.message || e);
      return null;
    }
  }

  function isLikelyApartadoKey(key) {
    const k = normKey(key);
    return /bitacora|operacion|captura|limpieza|presentacion|categoria|apartado|despacho|almacen|tanque|modulo/.test(k);
  }

  function collectObsApartadoFromPayload(payload, fallbackApartado = "Sin apartado", options = {}) {
    const expectedChecklistId = clean(options.checklistId || "");
    const strictId = Boolean(options.strictId);
    const found = [];
    const seen = new Set();

    function push(apartado, observacion) {
      const ap = normalizeApartadoName(apartado || fallbackApartado);
      const obs = clean(observacion);
      if (!hasText(obs) || isHeaderLike(ap, obs)) return;

      const key = `${normKey(ap)}::${normKey(obs)}`;
      if (seen.has(key)) return;
      seen.add(key);
      found.push({ apartado: ap, observacion: obs });
    }

    function rowAllowed(obj, explicitContext) {
      if (!obj || typeof obj !== "object") return true;
      if (!expectedChecklistId) return true;

      const id = rowChecklistId(obj);
      if (id) return sameId(id, expectedChecklistId);

      // Un objeto raíz tipo { data: [...] } puede no traer checklistId, pero sus filas internas sí.
      if (Object.keys(obj).some((key) => isDataContainerKey(key))) return true;

      // En endpoints de lista, si la fila no trae checklistId se rechaza para evitar mezclar históricos.
      // En una respuesta directa /api/checklists/2039 sí se aceptan contenedores explícitos de observaciones.
      return !strictId || explicitContext;
    }

    function consumeMapAsApartados(obj, inheritedApartado) {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;

      for (const [key, value] of Object.entries(obj)) {
        if (!isLikelyApartadoKey(key)) continue;

        if (typeof value === "string") {
          push(key, value);
        } else if (Array.isArray(value)) {
          for (const one of value) {
            if (typeof one === "string") push(key, one);
            else if (one && typeof one === "object") {
              const obs = pick(one, [...OBS_APARTADO_FIELDS, ...OBS_ITEM_FIELDS], "");
              push(pick(one, APARTADO_FIELDS, key), obs);
            }
          }
        } else if (value && typeof value === "object") {
          const obs = pick(value, [...OBS_APARTADO_FIELDS, ...OBS_ITEM_FIELDS], "");
          push(pick(value, APARTADO_FIELDS, key || inheritedApartado), obs);
        }
      }
    }

    function visit(value, inheritedApartado, depth = 0, explicitContext = false) {
      if (depth > 6 || value === null || value === undefined) return;
      const parsed = parseMaybeJson(value);

      if (Array.isArray(parsed)) {
        for (const item of parsed) visit(item, inheritedApartado, depth + 1, explicitContext);
        return;
      }

      if (parsed && typeof parsed === "object") {
        if (!rowAllowed(parsed, explicitContext)) return;

        const apartado = pick(parsed, APARTADO_FIELDS, inheritedApartado || fallbackApartado);
        const itemName = clean(pick(parsed, ITEM_FIELDS, ""));
        const tipo = clean(pick(parsed, TIPO_FIELDS, ""));
        const hasApartadoField = firstRaw(parsed, APARTADO_FIELDS) !== undefined;

        // Caso normal: fila de OBSERVACIONES_APARTADO con apartado/categoría + observación.
        const directList = extractObsApartadoList(parsed, apartado);
        for (const obs of directList) push(obs.apartado || apartado, obs.observacion);

        // Caso alterno: viene como Observacion/Observaciones, pero es general del apartado.
        const genericObs = pick(parsed, OBS_ITEM_FIELDS, "");
        const looksGeneral =
          /apartado|categoria|categoría|general|observaciones_apartado/i.test(tipo) ||
          (hasApartadoField && !itemName);

        if (looksGeneral && hasText(genericObs)) push(apartado, genericObs);

        // Solo recorremos contenedores explícitos o contenedores de datos, no cualquier llave tipo BITÁCORAS.
        // Esto evita que se peguen catálogos o históricos completos dentro de una sola bitácora.
        for (const [key, val] of Object.entries(parsed)) {
          if (isExplicitObsContainerKey(key)) {
            if (typeof val === "string") push(apartado, val);
            else {
              if (val && typeof val === "object" && !Array.isArray(val)) consumeMapAsApartados(val, apartado);
              visit(val, apartado, depth + 1, true);
            }
          } else if (isDataContainerKey(key) && (Array.isArray(val) || (val && typeof val === "object"))) {
            visit(val, apartado, depth + 1, explicitContext);
          }
        }
      }
    }

    visit(payload, fallbackApartado, 0, !strictId);
    return found;
  }

  async function fetchObsApartadoPorChecklist(checklistId) {
    const id = String(checklistId || "").trim();
    if (!id) return [];
    if (state.obsByChecklist.has(id)) return state.obsByChecklist.get(id);

    const encoded = encodeURIComponent(id);

    const queryUrls = [
      `${api}/api/reportes/observaciones-apartado?checklistId=${encoded}`,
      `${api}/api/reportes/observaciones-apartado?bitacoraId=${encoded}`,
      `${api}/api/reportes/observaciones-apartado?bitacora=${encoded}`,
      `${api}/api/observaciones-apartado?checklistId=${encoded}`,
      `${api}/api/observaciones-apartado?bitacoraId=${encoded}`,
      `${api}/api/observaciones-apartado?bitacora=${encoded}`
    ];

    // Estos endpoints pueden regresar listas globales. Solo se aceptan filas que traigan el checklistId correcto.
    for (const url of queryUrls) {
      const data = await fetchJsonOptional(url);
      if (!data) continue;
      const obs = collectObsApartadoFromPayload(data, "Sin apartado", { checklistId: id, strictId: true });
      if (obs.length) {
        state.obsByChecklist.set(id, obs);
        return obs;
      }
    }

    const resourceUrls = [
      `${api}/api/checklists/${encoded}/observaciones-apartado`,
      `${api}/api/bitacoras/${encoded}/observaciones-apartado`,
      `${api}/api/checklists/${encoded}`,
      `${api}/api/checklist/${encoded}`,
      `${api}/api/bitacoras/${encoded}`,
      `${api}/api/bitacora/${encoded}`,
      `${api}/api/abitacora/${encoded}`,
      `${api}/api/bitacora?bitacora=${encoded}`,
      `${api}/api/bitacora?id=${encoded}`
    ];

    // Estos son recursos directos de una bitácora. Aquí sí se permiten observaciones sin repetir checklistId.
    for (const url of resourceUrls) {
      const data = await fetchJsonOptional(url);
      if (!data) continue;

      const topId = rowChecklistId(data);
      if (topId && !sameId(topId, id)) continue;

      const obs = collectObsApartadoFromPayload(data, "Sin apartado", { checklistId: id, strictId: false });
      if (obs.length) {
        state.obsByChecklist.set(id, obs);
        return obs;
      }
    }

    state.obsByChecklist.set(id, []);
    return [];
  }

  async function enrichDetalleRows(rows) {
    const baseRows = [...(rows || [])];
    const grupos = groupFallas(baseRows);
    const extraRows = [];

    for (const g of grupos) {
      if (!g.checklistId) continue;
      if (observacionesApartadoArray(g.observacionesApartado).length) continue;

      const obs = await fetchObsApartadoPorChecklist(g.checklistId);
      for (const o of obs) {
        extraRows.push({
          ChecklistId: g.checklistId,
          EstacionId: g.estacionId,
          EstacionNombre: g.estacion,
          Fecha: g.fecha,
          Turno: g.turno,
          ColaboradorNombre: g.colaborador,
          Calificacion: g.calificacion,
          Apartado: o.apartado,
          Observacion: o.observacion,
          tipo: "observacion_apartado"
        });
      }
    }

    return [...baseRows, ...extraRows];
  }

  function filterObsApartadoRowsForGroups(rows, grupos) {
    const out = [];
    const groups = grupos || [];

    for (const row of rows || []) {
      const id = rowChecklistId(row);
      let group = null;

      if (id) {
        group = groups.find((g) => g.checklistId && sameId(id, g.checklistId));
      } else {
        group = groups.find((g) => rowMatchesChecklistGroup(row, g));
      }

      if (!group) continue;
      out.push(attachGroupIdentity(row, group));
    }

    return out;
  }

  function groupKey(g) {
    return String(g?.checklistId || `${g?.estacionId || g?.estacion || ""}-${g?.fecha || ""}-${g?.colaborador || ""}`);
  }

  function sameApartado(a, b) {
    return normKey(normalizeApartadoName(a)) === normKey(normalizeApartadoName(b));
  }

  function obsRowsSoloParaFallas(obsRows, grupos) {
    const out = [];
    const seen = new Set();

    for (const row of obsRows || []) {
      const f = normalizeFalla(row);
      if (!f.observacionesApartado.length) continue;

      const group = grupos.find((g) => {
        const id = rowChecklistId(row) || f.checklistId;
        if (id && g.checklistId) return sameId(id, g.checklistId);
        return rowMatchesChecklistGroup(row, g);
      });

      if (!group) continue;

      for (const obs of f.observacionesApartado) {
        const ap = normalizeApartadoName(obs.apartado || f.apartado);

        // Para no volver al problema anterior, solo anexamos observaciones de apartados
        // que tengan al menos un concepto NO CUMPLE dentro de esa bitácora.
        const apartadoTieneFalla = (group.fallas || []).some((x) => sameApartado(x.apartado || x.categoria, ap));
        if (!apartadoTieneFalla) continue;

        // Si /api/reportes/fallas ya trajo la observación, no duplicamos.
        const existentes = group.observacionesApartado instanceof Map
          ? (group.observacionesApartado.get(ap) || [])
          : [];
        if (existentes.length) continue;

        const key = `${groupKey(group)}::${normKey(ap)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        out.push({
          ChecklistId: group.checklistId,
          EstacionId: group.estacionId,
          EstacionNombre: group.estacion,
          Fecha: group.fecha,
          Turno: group.turno,
          ColaboradorNombre: group.colaborador,
          Calificacion: group.calificacion,
          Apartado: ap,
          Categoria: ap,
          ObservacionApartado: obs.observacion,
          tipo: "observacion_apartado"
        });
      }
    }

    return out;
  }

  async function loadDetalleRows(params) {
    // Fuente principal: solo fallas del rango seleccionado.
    // NO se consulta /api/bitacora ni rutas globales, porque esas pueden regresar históricos.
    const fallas = await fetchJson(`${api}/api/reportes/fallas?${params.toString()}`);
    const baseRows = filterRowsBySelectedStations(
      Array.isArray(fallas) ? fallas : []
    );

    // Si el backend ya trae ObservacionApartado en /fallas, con esto basta.
    // Si no la trae, usamos el endpoint específico de observaciones, pero filtrado
    // contra las bitácoras y apartados con NO CUMPLE del reporte actual.
    try {
      const grupos = groupFallas(baseRows);
      const obsRows = await fetchObsApartadoOpcionales(params);
      const extraRows = obsRowsSoloParaFallas(filterObsApartadoRowsForGroups(obsRows, grupos), grupos);
      return [...baseRows, ...extraRows];
    } catch (e) {
      console.debug("No se pudieron anexar observaciones por apartado:", e.message || e);
      return baseRows;
    }
  }

  function groupFallas(rows) {
    const map = new Map();

    for (const raw of rows || []) {
      const f = normalizeFalla(raw);
      const key = String(f.checklistId || `${f.estacionId}-${f.fecha}-${f.colaborador}`);

      if (!map.has(key)) {
        map.set(key, {
          checklistId: f.checklistId,
          estacion: f.estacion,
          estacionId: f.estacionId,
          fecha: f.fecha,
          turno: f.turno,
          colaborador: f.colaborador,
          calificacion: f.calificacion,
          observacionesApartado: new Map(),
          fallas: []
        });
      }

      const g = map.get(key);
      if (!g.estacionId && f.estacionId) g.estacionId = f.estacionId;
      if ((!g.estacion || g.estacion === "Sin estación") && f.estacion) g.estacion = f.estacion;
      if (!g.fecha && f.fecha) g.fecha = f.fecha;
      if (!g.turno && f.turno) g.turno = f.turno;
      if ((!g.colaborador || g.colaborador === "Sin colaborador") && f.colaborador) g.colaborador = f.colaborador;
      if (!g.calificacion && f.calificacion) g.calificacion = f.calificacion;

      for (const obs of f.observacionesApartado || []) {
        const ap = normalizeApartadoName(obs.apartado || f.apartado);
        if (!g.observacionesApartado.has(ap)) g.observacionesApartado.set(ap, []);

        const arr = g.observacionesApartado.get(ap);
        // Debe mostrarse la observación del apartado, no todo el historial.
        // Si por alguna ruta llegan varias observaciones para el mismo apartado,
        // nos quedamos solo con la primera válida.
        if (!arr.length) addUnique(arr, obs.observacion);
      }

      if (!f.esSoloObservacionApartado && (f.item || f.observacion)) {
        g.fallas.push(f);
      }
    }

    return [...map.values()].sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")));
  }

  function groupItemsByApartado(fallas) {
    const map = new Map();
    for (const f of fallas || []) {
      const ap = normalizeApartadoName(f.apartado || f.categoria);
      if (!map.has(ap)) map.set(ap, []);
      map.get(ap).push(f);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"));
  }

  function observacionesApartadoArray(map) {
    return [...(map || new Map()).entries()]
      .map(([apartado, observaciones]) => ({ apartado, observaciones }))
      .filter((x) => x.observaciones.length)
      .sort((a, b) => a.apartado.localeCompare(b.apartado, "es"));
  }

  function renderObsApartado(map) {
    const rows = observacionesApartadoArray(map);
    if (!rows.length) {
      return `
        <div class="obsApartadoBlock mutedBlock">
          <div class="obsApartadoTitle">📝 Observaciones por apartado</div>
          <div class="obsEmpty">Sin observaciones generales por apartado recibidas desde el backend.</div>
        </div>`;
    }

    return `
      <div class="obsApartadoBlock">
        <div class="obsApartadoTitle">📝 Observaciones por apartado</div>
        <div class="obsGrid">
          ${rows.map((r) => `
            <div class="obsCard">
              <div class="obsCardTitle">${safe(r.apartado)}</div>
              ${r.observaciones.map((obs) => `<div class="obsText">${safe(obs)}</div>`).join("")}
            </div>
          `).join("")}
        </div>
      </div>`;
  }

  function renderFallasPorApartado(fallas, obsMap = new Map()) {
    const grupos = groupItemsByApartado(fallas);
    if (!grupos.length) {
      return '<div class="okBox">No hay conceptos “No cumple” registrados para esta bitácora.</div>';
    }

    return grupos.map(([apartado, items]) => {
      const tieneObsGeneral = obsMap instanceof Map && (obsMap.get(apartado) || []).length > 0;
      return `
        <div class="fallaApartadoSection">
          <div class="fallaApartadoTitle">${safe(apartado)}</div>
          ${items.map((f) => {
            const textoObs = f.observacion
              ? f.observacion
              : (tieneObsGeneral ? "Sin observación específica; revisar la observación general del apartado arriba." : "Sin observación específica del concepto");
            return `
              <div class="fallaItem">
                <div class="fallaNombre">${safe(f.item || "Concepto sin nombre")}</div>
                <div class="fallaObs ${f.observacion ? "hasObs" : (tieneObsGeneral ? "generalObs" : "noObs")}">
                  <strong>Obs:</strong> ${safe(textoObs)}
                </div>
              </div>`;
          }).join("")}
        </div>`;
    }).join("");
  }

  function renderFallasPanel(estacionNombre, rows) {
    const grupos = groupFallas(rows);

    if (!grupos.length) {
      return '<div class="fallasPanel"><div class="okBox">No hay detalle registrado para esta estación en el rango seleccionado.</div></div>';
    }

    const totalFallas = grupos.reduce((a, g) => a + g.fallas.length, 0);
    const totalObsApartado = grupos.reduce((a, g) => a + observacionesApartadoArray(g.observacionesApartado).length, 0);

    return `
      <div class="fallasPanel">
        <div class="fallasPanelHead">
          <span>Detalle - ${safe(estacionNombre)}</span>
          <span>${fmt(totalFallas)} falla(s) | ${fmt(totalObsApartado)} apartado(s) con observación</span>
        </div>
        <div class="fallasList">
          ${grupos.map((g) => `
            <div class="fallaChecklist">
              <div class="fallaChecklistHead">
                <div>
                  <div class="fallaTitle">Bitácora #${safe(g.checklistId || "-")}</div>
                  <div class="fallaMeta">${safe(fmtFecha(g.fecha))} | Turno ${safe(g.turno || "-")} | ${safe(g.colaborador || "Sin colaborador")} | Calificación: ${safe(g.calificacion || 0)}%</div>
                </div>
                <a class="rBtn rBtnPrimary rBtnMini" href="${bitacoraUrl(g)}" target="_blank">Ver bitácora</a>
              </div>
              ${renderObsApartado(g.observacionesApartado)}
              <div class="fallaItems">
                ${renderFallasPorApartado(g.fallas, g.observacionesApartado)}
              </div>
            </div>
          `).join("")}
        </div>
      </div>`;
  }

  async function toggleFallas(estacionId) {
    const tr = $(`fallas-${estacionId}`);
    if (!tr) return;

    const visible = !tr.classList.contains("hidden");
    if (visible) {
      tr.classList.add("hidden");
      return;
    }

    tr.classList.remove("hidden");
    const td = tr.querySelector("td");
    const station = state.resumen.find((r) => String(r.estacionId) === String(estacionId));
    td.innerHTML = '<div class="fallasPanel"><div class="rEmpty">Cargando detalle...</div></div>';

    try {
      let rows = state.fallasByEstacion.get(String(estacionId));

      if (!rows) {
        const p = buildParams();
        p.delete("estacionIds");
        p.set("estacionId", estacionId);
        rows = await loadDetalleRows(p);
        state.fallasByEstacion.set(String(estacionId), rows || []);
      }

      td.innerHTML = renderFallasPanel(station?.estacion || "Estación", rows || []);
    } catch (e) {
      td.innerHTML = `<div class="rMsg error">${safe(e.message || e)}</div>`;
    }
  }

  async function generar() {
    setMsg("Generando...");
    $("btnGenerar").disabled = true;
    state.fallasByEstacion.clear();
    state.detalleGlobal = null;
    state.obsByChecklist.clear();
    state.buscado = true;

    try {
      const rows = await fetchJson(`${api}/api/reportes/resumen?${buildParams().toString()}`);
      const filteredRows = filterRowsBySelectedStations(rows || []);

      state.resumen = filteredRows
        .map(normalizeResumen)
        .sort((a, b) => String(a.estacion || "").localeCompare(String(b.estacion || ""), "es"));

      renderResumen(state.resumen);
      setMsg("Reporte generado correctamente.");
    } catch (e) {
      console.error(e);
      state.resumen = [];
      renderResumen([]);
      setMsg(e.message || "Error generando reporte", true);
    } finally {
      $("btnGenerar").disabled = false;
    }
  }

  async function loadDetalleGlobal() {
    if (state.detalleGlobal) return state.detalleGlobal;
    const rows = await loadDetalleRows(buildParams());
    state.detalleGlobal = rows || [];
    return state.detalleGlobal;
  }

  function getFiltrosTexto() {
    const estacionNombres = getSelectedEstacionNames();
    const estacionTexto = estacionNombres.length ? estacionNombres.join(", ") : "Todas";

    return {
      desde: $("desde").value ? fmtFecha($("desde").value) : "Sin fecha inicial",
      hasta: $("hasta").value ? fmtFecha($("hasta").value) : "Sin fecha final",
      estacion: estacionTexto,
      colaborador: $("colaborador").value.trim() || "Todos"
    };
  }

  function groupRowsByStation(rows) {
    const map = new Map();

    for (const r of state.resumen) {
      const key = String(r.estacionId || r.estacion || "Sin estación");
      map.set(key, { resumen: r, rows: [] });
    }

    for (const raw of rows || []) {
      const f = normalizeFalla(raw);
      const key = String(f.estacionId || f.estacion || "Sin estación");
      if (!map.has(key)) {
        map.set(key, {
          resumen: {
            estacionId: f.estacionId,
            estacion: f.estacion,
            totalEvaluaciones: 0,
            totalNo: 0,
            porcentajeCumplimiento: 0
          },
          rows: []
        });
      }
      map.get(key).rows.push(raw);
    }

    return [...map.values()].sort((a, b) => String(a.resumen.estacion || "").localeCompare(String(b.resumen.estacion || ""), "es"));
  }

  function pdfStyles() {
    return `
      @page { size: A4 portrait; margin: 11mm; }
      * { box-sizing: border-box; }
      body { margin: 0; background: #fff; color: #0f172a; font-family: Arial, Helvetica, sans-serif; font-size: 11px; }
      .pdfHeader { border: 1px solid #dbe4ef; border-left: 6px solid #2563eb; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; break-inside: avoid; }
      .pdfTitle { font-size: 22px; font-weight: 900; margin: 0; }
      .pdfSub { color: #64748b; margin-top: 4px; }
      .pdfFilters { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; margin: 10px 0; break-inside: avoid; }
      .filterBox, .metricBox { border: 1px solid #dbe4ef; border-radius: 10px; padding: 8px; background: #f8fafc; }
      .filterLabel, .metricLabel { color: #64748b; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: .05em; }
      .filterValue, .metricValue { margin-top: 3px; font-weight: 900; }
      .metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 12px; break-inside: avoid; }
      .metricValue { font-size: 16px; }
      table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; }
      th, td { border-bottom: 1px solid #e2e8f0; padding: 7px; text-align: left; vertical-align: top; }
      th { background: #eff6ff; color: #1e3a8a; font-size: 9px; text-transform: uppercase; letter-spacing: .04em; }
      tr { break-inside: avoid; page-break-inside: avoid; }
      .num { text-align: center; font-weight: 900; }
      .pill { display: inline-block; padding: 3px 7px; border-radius: 999px; font-weight: 900; font-size: 10px; }
      .pillOk { background: #dcfce7; color: #166534; }
      .pillWarn { background: #fef3c7; color: #92400e; }
      .pillBad { background: #fee2e2; color: #991b1b; }
      .stationSection { margin-top: 14px; break-before: auto; }
      .stationHead { background: #0f172a; color: #fff; border-radius: 11px; padding: 9px 11px; font-size: 14px; font-weight: 900; break-after: avoid; page-break-after: avoid; }
      .bitacoraCard { border: 1px solid #dbe4ef; border-radius: 12px; margin-top: 9px; overflow: hidden; }
      .bitacoraHead { display: flex; justify-content: space-between; gap: 10px; background: #f8fafc; padding: 9px 10px; border-bottom: 1px solid #e2e8f0; break-inside: avoid; page-break-inside: avoid; }
      .bitacoraTitle { font-weight: 900; font-size: 13px; }
      .meta { color: #64748b; font-size: 10px; margin-top: 2px; }
      .obsBlock { padding: 9px 10px; background: #eff6ff; border-bottom: 1px solid #bfdbfe; }
      .obsTitle { color: #1d4ed8; font-weight: 900; text-transform: uppercase; letter-spacing: .04em; font-size: 10px; margin-bottom: 6px; }
      .obsGrid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; }
      .obsCard { background: #fff; border: 1px solid #bfdbfe; border-left: 4px solid #2563eb; border-radius: 9px; padding: 7px; break-inside: avoid; page-break-inside: avoid; }
      .obsCardTitle { color: #1e40af; font-weight: 900; font-size: 10px; text-transform: uppercase; }
      .obsText { margin-top: 4px; color: #334155; line-height: 1.35; }
      .catBlock { padding: 8px 10px; }
      .catTitle { color: #c2410c; font-weight: 900; text-transform: uppercase; background: #fff7ed; border-left: 4px solid #f97316; padding: 6px 8px; border-radius: 8px; margin: 7px 0; break-after: avoid; page-break-after: avoid; }
      .itemRow { border: 1px solid #fed7aa; border-left: 4px solid #f97316; border-radius: 9px; padding: 7px; margin: 5px 0; break-inside: avoid; page-break-inside: avoid; }
      .itemName { font-weight: 900; }
      .itemObs { margin-top: 4px; color: #475569; background: #fff7ed; border-radius: 7px; padding: 5px; line-height: 1.35; }
      .empty { color: #64748b; font-style: italic; padding: 8px 10px; }
      .pageBreak { break-before: page; page-break-before: always; }
      .avoid { break-inside: avoid; page-break-inside: avoid; }
    `;
  }

  function renderPdfObs(map) {
    const rows = observacionesApartadoArray(map);
    if (!rows.length) return '<div class="empty">Sin observaciones generales por apartado recibidas desde el backend.</div>';

    return `
      <div class="obsBlock">
        <div class="obsTitle">Observaciones por apartado</div>
        <div class="obsGrid">
          ${rows.map((r) => `
            <div class="obsCard">
              <div class="obsCardTitle">${safe(r.apartado)}</div>
              ${r.observaciones.map((obs) => `<div class="obsText">${safe(obs)}</div>`).join("")}
            </div>
          `).join("")}
        </div>
      </div>`;
  }

  function renderPdfFallas(fallas, obsMap = new Map()) {
    const grupos = groupItemsByApartado(fallas);
    if (!grupos.length) return '<div class="empty">No hay conceptos “No cumple” registrados.</div>';

    return `
      <div class="catBlock">
        ${grupos.map(([apartado, items]) => {
          const tieneObsGeneral = obsMap instanceof Map && (obsMap.get(apartado) || []).length > 0;
          return `
            <div class="catTitle">${safe(apartado)}</div>
            ${items.map((f) => {
              const textoObs = f.observacion
                ? f.observacion
                : (tieneObsGeneral ? "Sin observación específica; revisar la observación general del apartado arriba." : "Sin observación específica del concepto");
              return `
                <div class="itemRow">
                  <div class="itemName">${safe(f.item || "Concepto sin nombre")}</div>
                  <div class="itemObs"><strong>Obs:</strong> ${safe(textoObs)}</div>
                </div>`;
            }).join("")}`;
        }).join("")}
      </div>`;
  }

  function buildPdfHtml(detalleRows) {
    const filtros = getFiltrosTexto();
    const totalRegistros = state.resumen.reduce((a, r) => a + Number(r.totalEvaluaciones || 0), 0);
    const totalNoCumple = state.resumen.reduce((a, r) => a + Number(r.totalNo || 0), 0);
    const promedio = state.resumen.length
      ? state.resumen.reduce((a, r) => a + Number(r.porcentajeCumplimiento || 0), 0) / state.resumen.length
      : 0;
    const porEstacion = groupRowsByStation(detalleRows);

    return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Reporte ARY</title>
  <style>${pdfStyles()}</style>
</head>
<body>
  <div class="pdfHeader">
    <h1 class="pdfTitle">📊 Reporte de Checklists ARY</h1>
    <div class="pdfSub">Generado el ${safe(new Date().toLocaleString("es-MX"))}</div>
  </div>

  <div class="pdfFilters">
    <div class="filterBox"><div class="filterLabel">Desde</div><div class="filterValue">${safe(filtros.desde)}</div></div>
    <div class="filterBox"><div class="filterLabel">Hasta</div><div class="filterValue">${safe(filtros.hasta)}</div></div>
    <div class="filterBox"><div class="filterLabel">Estación</div><div class="filterValue">${safe(filtros.estacion)}</div></div>
    <div class="filterBox"><div class="filterLabel">Colaborador</div><div class="filterValue">${safe(filtros.colaborador)}</div></div>
  </div>

  <div class="metrics">
    <div class="metricBox"><div class="metricLabel">Registros incluidos</div><div class="metricValue">${fmt(totalRegistros)}</div></div>
    <div class="metricBox"><div class="metricLabel">Total no cumple</div><div class="metricValue">${fmt(totalNoCumple)}</div></div>
    <div class="metricBox"><div class="metricLabel">Promedio general</div><div class="metricValue">${pct(promedio)}</div></div>
  </div>

  <div class="avoid">
    <table>
      <thead>
        <tr>
          <th>Estación</th>
          <th class="num">Registros</th>
          <th class="num">No cumple</th>
          <th class="num">Promedio</th>
        </tr>
      </thead>
      <tbody>
        ${state.resumen.map((r) => `
          <tr>
            <td><strong>${safe(r.estacion)}</strong></td>
            <td class="num">${fmt(r.totalEvaluaciones)}</td>
            <td class="num"><span class="${Number(r.totalNo || 0) > 0 ? "pill pillBad" : "pill pillOk"}">${fmt(r.totalNo)}</span></td>
            <td class="num"><span class="${cumplimientoBadge(r.porcentajeCumplimiento)}">${pct(r.porcentajeCumplimiento)}</span></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  </div>

  ${porEstacion.map(({ resumen, rows }, index) => {
    const grupos = groupFallas(rows);
    if (!grupos.length) return "";
    return `
      <section class="stationSection ${index > 0 ? "pageBreak" : ""}">
        <div class="stationHead">${safe(resumen.estacion || "Sin estación")}</div>
        ${grupos.map((g) => `
          <article class="bitacoraCard">
            <div class="bitacoraHead">
              <div>
                <div class="bitacoraTitle">Bitácora #${safe(g.checklistId || "-")}</div>
                <div class="meta">${safe(fmtFecha(g.fecha))} | Turno ${safe(g.turno || "-")} | ${safe(g.colaborador || "Sin colaborador")}</div>
              </div>
              <div><strong>Calificación:</strong> ${safe(g.calificacion || 0)}%</div>
            </div>
            ${renderPdfObs(g.observacionesApartado)}
            ${renderPdfFallas(g.fallas, g.observacionesApartado)}
          </article>
        `).join("")}
      </section>`;
  }).join("")}

  <script>
    window.addEventListener('load', () => {
      setTimeout(() => window.print(), 350);
    });
  </script>
</body>
</html>`;
  }

  async function exportPdf() {
  if (!state.resumen.length) {
    return alert("Primero genera un reporte con registros.");
  }

  const btn = $("btnPdf");
  btn.disabled = true;
  setMsg("Abriendo PDF...");

  try {
    const params = buildParams();
    const url = `${api}/api/reportes/pdf?${params.toString()}`;
    window.open(url, "_blank");
    setMsg("PDF abierto correctamente.");
  } catch (e) {
    console.error(e);
    setMsg(e.message || "No se pudo abrir el PDF", true);
  } finally {
    btn.disabled = false;
  }
}

  function openCorreo() {
    if (!state.resumen.length) return alert("Primero genera un reporte con registros.");
    $("modalCorreo").classList.add("open");
  }

  function closeCorreo() {
    $("modalCorreo").classList.remove("open");
  }

  async function enviarCorreo() {
    const to = $("mailTo").value.trim();
    if (!to) return alert("Escribe al menos un correo destino.");

    $("enviarCorreo").disabled = true;
    setMsg("Enviando correo...");

    try {
      const body = {
        to,
        subject: $("mailSubject").value.trim() || "Reporte de Checklists ARY",
        message: $("mailMessage").value.trim(),
        from: $("desde").value,
        toDate: $("hasta").value,
        estacionIds: getSelectedEstacionIds().join(","),
        colaborador: $("colaborador").value.trim()
      };

      await fetchJson(`${api}/api/reportes/enviar-correo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      closeCorreo();
      setMsg("Correo enviado correctamente.");
    } catch (e) {
      setMsg(e.message || "Error enviando correo", true);
    } finally {
      $("enviarCorreo").disabled = false;
    }
  }

  function injectStyles() {
    if (document.getElementById("reportes-observaciones-apartado-css")) return;

    const style = document.createElement("style");
    style.id = "reportes-observaciones-apartado-css";
    style.textContent = `
      .estacionNativeHidden{display:none!important}

      #estacionPickerWrap{
        position:relative!important;
        display:block!important;
        width:100%!important;
        min-width:0!important;
        max-width:100%!important;
        box-sizing:border-box!important;
      }

      #estacionPickerWrap .estacionPickerButton{
        appearance:none!important;
        -webkit-appearance:none!important;
        position:relative!important;
        width:100%!important;
        min-width:0!important;
        max-width:100%!important;
        min-height:42px!important;
        height:auto!important;
        display:flex!important;
        align-items:center!important;
        justify-content:space-between!important;
        gap:10px!important;
        padding:8px 12px!important;
        margin:0!important;
        border:1px solid #cbd5e1!important;
        border-radius:12px!important;
        background:#fff!important;
        color:#0f172a!important;
        font:inherit!important;
        text-align:left!important;
        cursor:pointer!important;
        box-sizing:border-box!important;
        overflow:hidden!important;
      }

      #estacionPickerWrap .estacionPickerButton:hover{
        border-color:#94a3b8!important;
      }

      #estacionPickerLabel{
        display:block!important;
        flex:1 1 auto!important;
        min-width:0!important;
        max-width:100%!important;
        overflow:hidden!important;
        text-overflow:ellipsis!important;
        white-space:nowrap!important;
        color:#0f172a!important;
      }

      #estacionPickerWrap .estacionPickerChevron{
        display:block!important;
        flex:0 0 auto!important;
        width:auto!important;
        height:auto!important;
        font-size:18px!important;
        line-height:1!important;
        color:#475569!important;
      }

      #estacionPickerWrap .estacionPickerMenu{
        display:none!important;
        position:absolute!important;
        z-index:1200!important;
        top:calc(100% + 6px)!important;
        left:0!important;
        right:auto!important;
        width:100%!important;
        min-width:100%!important;
        max-width:min(460px, calc(100vw - 24px))!important;
        box-sizing:border-box!important;
        padding:8px!important;
        margin:0!important;
        border:1px solid #cbd5e1!important;
        border-radius:12px!important;
        background:#fff!important;
        box-shadow:0 14px 32px rgba(15,23,42,.16)!important;
        max-height:320px!important;
        overflow-y:auto!important;
        overflow-x:hidden!important;
      }

      #estacionPickerWrap .estacionPickerMenu.open{
        display:block!important;
      }

      #estacionPickerWrap .estacionPickerTodas{
        appearance:none!important;
        -webkit-appearance:none!important;
        display:block!important;
        position:static!important;
        width:100%!important;
        min-width:0!important;
        max-width:100%!important;
        height:auto!important;
        min-height:36px!important;
        padding:8px 10px!important;
        margin:0 0 7px 0!important;
        border:1px solid #94a3b8!important;
        border-radius:9px!important;
        background:#fff!important;
        color:#334155!important;
        font:inherit!important;
        text-align:center!important;
        cursor:pointer!important;
        box-sizing:border-box!important;
      }

      #estacionPickerWrap .estacionPickerOptions{
        display:flex!important;
        flex-direction:column!important;
        gap:2px!important;
        width:100%!important;
        min-width:0!important;
        max-width:100%!important;
        box-sizing:border-box!important;
      }

      #estacionPickerWrap label.estacionPickerOption{
        all:unset;
        display:flex!important;
        align-items:center!important;
        justify-content:flex-start!important;
        gap:9px!important;
        width:100%!important;
        min-width:0!important;
        max-width:100%!important;
        min-height:38px!important;
        padding:8px 7px!important;
        margin:0!important;
        border:0!important;
        border-radius:8px!important;
        background:transparent!important;
        color:#0f172a!important;
        font:inherit!important;
        line-height:1.3!important;
        cursor:pointer!important;
        box-sizing:border-box!important;
      }

      #estacionPickerWrap label.estacionPickerOption:hover{
        background:#f1f5f9!important;
      }

      #estacionPickerWrap label.estacionPickerOption input[type="checkbox"][data-estacion-id]{
        appearance:auto!important;
        -webkit-appearance:checkbox!important;
        position:static!important;
        inset:auto!important;
        transform:none!important;
        display:block!important;
        flex:0 0 16px!important;
        width:16px!important;
        min-width:16px!important;
        max-width:16px!important;
        height:16px!important;
        min-height:16px!important;
        max-height:16px!important;
        padding:0!important;
        margin:0!important;
        border:initial!important;
        border-radius:initial!important;
        background:initial!important;
        box-shadow:none!important;
        opacity:1!important;
        visibility:visible!important;
        cursor:pointer!important;
        box-sizing:border-box!important;
      }

      #estacionPickerWrap label.estacionPickerOption span{
        display:block!important;
        position:static!important;
        flex:1 1 auto!important;
        width:auto!important;
        min-width:0!important;
        max-width:100%!important;
        height:auto!important;
        padding:0!important;
        margin:0!important;
        color:#0f172a!important;
        font:inherit!important;
        line-height:1.35!important;
        white-space:normal!important;
        overflow:visible!important;
        overflow-wrap:anywhere!important;
        word-break:normal!important;
        opacity:1!important;
        visibility:visible!important;
      }

      @media(max-width:768px){
        #estacionPickerWrap .estacionPickerMenu.open{
          position:static!important;
          top:auto!important;
          left:auto!important;
          right:auto!important;
          width:100%!important;
          min-width:100%!important;
          max-width:100%!important;
          margin-top:6px!important;
          box-shadow:0 8px 20px rgba(15,23,42,.10)!important;
        }
      }
      .okBox{background:#dcfce7;color:#166534;border:1px solid #bbf7d0;border-radius:12px;padding:12px;font-weight:800}
      .fallasPanel{background:linear-gradient(180deg,#f8fafc,#eef6ff);border:1px solid var(--line);border-radius:16px;padding:14px}
      .fallasPanelHead{display:flex;justify-content:space-between;gap:10px;align-items:center;font-weight:900;margin-bottom:12px;flex-wrap:wrap}
      .fallasList{display:grid;gap:12px}
      .fallaChecklist{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px;box-shadow:0 8px 18px rgba(15,23,42,.05)}
      .fallaChecklistHead{display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #edf2f7;padding-bottom:10px;margin-bottom:12px;flex-wrap:wrap}
      .fallaTitle{font-weight:900;font-size:15px}.fallaMeta{font-size:12px;color:var(--muted);margin-top:4px}
      .obsApartadoBlock{background:#eff6ff;border:1px solid #bfdbfe;border-radius:14px;padding:12px;margin:10px 0 12px}
      .obsApartadoBlock.mutedBlock{background:#f8fafc;border-color:#e2e8f0}
      .obsApartadoTitle{font-size:12px;color:#1d4ed8;font-weight:900;text-transform:uppercase;letter-spacing:.05em;margin-bottom:9px}
      .obsGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
      .obsCard{background:#fff;border:1px solid #bfdbfe;border-left:5px solid var(--pri);border-radius:12px;padding:10px}
      .obsCardTitle{font-size:12px;color:#1e40af;font-weight:900;text-transform:uppercase;letter-spacing:.03em}
      .obsText{font-size:13px;color:#334155;line-height:1.45;margin-top:6px}
      .obsEmpty{font-size:13px;color:#64748b;font-style:italic}
      .fallaApartadoSection{border:1px solid #fed7aa;background:#fff7ed;border-radius:14px;padding:10px;margin:10px 0}
      .fallaApartadoTitle{font-size:12px;color:#c2410c;font-weight:900;text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px}
      .fallaItem{border-left:4px solid #f97316;background:#fff;border-radius:11px;padding:10px;margin:8px 0;box-shadow:0 3px 10px rgba(249,115,22,.07)}
      .fallaNombre{font-weight:900;margin-top:0}.fallaObs{font-size:13px;margin-top:6px;line-height:1.4}
      .fallaObs.hasObs{background:#f8fafc;border:1px solid #e2e8f0;border-radius:9px;padding:8px;color:#334155}
      .fallaObs.noObs{color:#94a3b8;font-style:italic}
      .fallaObs.generalObs{background:#eff6ff;border:1px solid #bfdbfe;border-radius:9px;padding:8px;color:#1e40af;font-weight:800}
      @media print{
        @page{size:A4 portrait;margin:12mm}
        body{background:white}.wrap{max-width:none;padding:0}.card,.fallaChecklist,.obsCard,.fallaItem{box-shadow:none}
        .head a,.actions,#btnPdf,#btnCorreo,.rActions,.modal{display:none!important}
        .card{break-inside:auto;page-break-inside:auto;border-radius:0;border:0;padding:0;margin-bottom:10px}
        tr,.obsCard,.fallaItem,.fallaChecklistHead,.obsApartadoBlock{break-inside:avoid;page-break-inside:avoid}
        .fallasPanel{border:0;background:white;padding:0}
      }
    `;
    document.head.appendChild(style);
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-ver-fallas]");
    if (b) toggleFallas(b.dataset.verFallas);
  });

  injectStyles();

  $("btnGenerar").addEventListener("click", generar);
  $("btnPdf").addEventListener("click", exportPdf);
  $("btnCorreo").addEventListener("click", openCorreo);
  $("cerrarCorreo").addEventListener("click", closeCorreo);
  $("cancelarCorreo").addEventListener("click", closeCorreo);
  $("enviarCorreo").addEventListener("click", enviarCorreo);

  $("desde").value = daysAgoYMD(30);
  $("hasta").value = todayYMD();

  renderResumen([]);
  loadEstaciones();
})();
