import { useMemo, useState } from "react";

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function firstDayMonthYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

function safeNum(v) {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function safeStr(v) {
  return (v == null ? "" : String(v)).trim();
}

function parseRows(payload, parseArrayPayload) {
  if (typeof parseArrayPayload === "function") return parseArrayPayload(payload);
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.recordset)) return payload.recordset;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.rows)) return payload.rows;
  if (Array.isArray(payload?.result)) return payload.result;
  return [];
}

function pick(row, names, fallback = "") {
  for (const name of names) {
    if (row?.[name] != null) return row[name];
  }
  return fallback;
}

// La API puede regresar la observación con nombres distintos según el query/endpoint.
// Al cubrir estos alias evitamos que el reporte muestre “Sin observación” cuando sí existe texto.
const OBSERVACION_KEYS = [
  "Observaciones",
  "observaciones",
  "Observacion",
  "observacion",
  "Observación",
  "observación",
  "Comentario",
  "comentario",
  "Comentarios",
  "comentarios",
  "Nota",
  "nota",
  "Notas",
  "notas",
  "Obs",
  "obs",
  "DetalleObservacion",
  "detalleObservacion",
  "ObservacionItem",
  "observacionItem",
  "ObservacionesItem",
  "observacionesItem",
  "ObservacionGeneral",
  "observacionGeneral",
  "ObservacionesGenerales",
  "observacionesGenerales",
];

function normalizeReporteRow(row) {
  const total = safeNum(pick(row, ["TotalChecklists", "totalChecklists", "total", "Total"], 0));
  const cumple = safeNum(pick(row, ["TotalCumple", "totalCumple", "cumple", "Cumple"], 0));
  const noCumple = safeNum(pick(row, ["TotalNoCumple", "totalNoCumple", "noCumple", "NoCumple"], 0));
  const fallas = safeNum(pick(row, ["TotalFallas", "totalFallas", "fallas", "Fallas"], 0));
  const promedio = safeNum(pick(row, ["PromedioCalificacion", "promedioCalificacion", "promedio", "Promedio"], 0));

  return {
    estacionId: String(pick(row, ["EstacionId", "estacionId", "estacion_id"], "")),
    estacionNombre: safeStr(pick(row, ["EstacionNombre", "estacionNombre", "Nombre", "nombre", "Estacion", "estacion"], "Sin estación")),
    total,
    cumple,
    noCumple,
    fallas,
    promedio: Math.round(promedio),
  };
}

function normalizeFallaRow(row) {
  return {
    checklistId: pick(row, ["ChecklistId", "checklistId", "checklist_id", "Id", "id"], ""),
    estacionId: String(pick(row, ["EstacionId", "estacionId", "estacion_id"], "")),
    estacionNombre: safeStr(pick(row, ["EstacionNombre", "estacionNombre", "Nombre", "nombre", "Estacion", "estacion"], "Sin estación")),
    fecha: safeStr(pick(row, ["Fecha", "fecha"], "")),
    turno: safeStr(pick(row, ["Turno", "turno"], "")),
    colaborador: safeStr(pick(row, ["ColaboradorNombre", "colaboradorNombre", "Colaborador", "colaborador"], "Sin colaborador")),
    categoria: safeStr(pick(row, ["Categoria", "categoria"], "Sin categoría")),
    itemNombre: safeStr(pick(row, ["ItemNombre", "itemNombre", "Item", "item"], "Sin ítem")),
    observaciones: safeStr(pick(row, OBSERVACION_KEYS, "")),
    calificacion: safeNum(pick(row, ["Calificacion", "calificacion"], 0)),
  };
}

function escapeHtml(v) {
  return safeStr(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function fmtFecha(v) {
  const s = safeStr(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s || "-";
}

function groupByChecklist(fallas) {
  const map = new Map();
  for (const f of fallas) {
    const key = String(f.checklistId || "sin-id");
    if (!map.has(key)) {
      map.set(key, {
        checklistId: f.checklistId,
        estacionNombre: f.estacionNombre,
        fecha: f.fecha,
        turno: f.turno,
        colaborador: f.colaborador,
        calificacion: f.calificacion,
        fallas: [],
      });
    }
    map.get(key).fallas.push(f);
  }
  return [...map.values()].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || Number(b.checklistId) - Number(a.checklistId));
}

function abrirBitacora(checklistId) {
  if (!checklistId) return;
  const url = `${window.location.origin}${window.location.pathname}?bitacora=${encodeURIComponent(checklistId)}`;
  window.location.assign(url);
}

export default function Reportes({ api, estaciones = [], parseArrayPayload }) {
  const [from, setFrom] = useState(firstDayMonthYMD());
  const [to, setTo] = useState(todayYMD());
  const [estacionIds, setEstacionIds] = useState([]);
  const [turno, setTurno] = useState("");
  const [loading, setLoading] = useState(false);
  const [fallasLoading, setFallasLoading] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState([]);
  const [buscado, setBuscado] = useState(false);
  const [expandedStation, setExpandedStation] = useState("");
  const [fallasPorEstacion, setFallasPorEstacion] = useState({});

  const [mailOpen, setMailOpen] = useState(false);
  const [mailTo, setMailTo] = useState("");
  const [mailSubject, setMailSubject] = useState("Reporte de Checklists ARY");
  const [mailMessage, setMailMessage] = useState("Adjunto reporte PDF del rango seleccionado. Favor de revisar las estaciones con incidencias.");
  const [mailLoading, setMailLoading] = useState(false);

  const stationOptions = useMemo(() => {
    return (Array.isArray(estaciones) ? estaciones : [])
      .map((s) => {
        const id = String(
          pick(s, ["EstacionId", "estacionId", "id", "ID DE ESTACION"], "")
        ).trim();

        const nombre = safeStr(
          pick(
            s,
            ["Nombre", "nombre", "EstacionNombre", "estacionNombre", "NOMBRE DE ESTACION"],
            id ? `Estación ${id}` : "Sin estación"
          )
        );

        return { id, nombre };
      })
      .filter((s) => /^\d+$/.test(s.id));
  }, [estaciones]);

  const selectedStationSet = useMemo(
    () => new Set(estacionIds.map(String)),
    [estacionIds]
  );

  const selectedStationNames = useMemo(() => {
    return stationOptions
      .filter((s) => selectedStationSet.has(s.id))
      .map((s) => s.nombre);
  }, [stationOptions, selectedStationSet]);

  const estacionLabelCompleta = useMemo(() => {
    return selectedStationNames.length
      ? selectedStationNames.join(", ")
      : "Todas";
  }, [selectedStationNames]);

  const estacionLabelCompacta = useMemo(() => {
    if (!selectedStationNames.length) return "Todas";
    if (selectedStationNames.length <= 2) return selectedStationNames.join(", ");
    return `${selectedStationNames.length} estaciones seleccionadas`;
  }, [selectedStationNames]);

  const toggleEstacion = (id) => {
    const key = String(id);

    setEstacionIds((prev) => {
      const current = new Set(prev.map(String));

      if (current.has(key)) {
        current.delete(key);
      } else {
        current.add(key);
      }

      return [...current];
    });

    setRows([]);
    setBuscado(false);
    setExpandedStation("");
    setFallasPorEstacion({});
  };

  const limpiarEstaciones = () => {
    setEstacionIds([]);
    setRows([]);
    setBuscado(false);
    setExpandedStation("");
    setFallasPorEstacion({});
  };

  const filtrarPorEstacionesSeleccionadas = (data = []) => {
    if (!estacionIds.length) {
      return Array.isArray(data) ? data : [];
    }

    const allowed = new Set(estacionIds.map(String));

    return (Array.isArray(data) ? data : []).filter((row) => {
      const id = String(
        pick(row, ["EstacionId", "estacionId", "estacion_id"], "")
      ).trim();

      return allowed.has(id);
    });
  };

  const resumen = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        acc.total += r.total;
        acc.cumple += r.cumple;
        acc.noCumple += r.noCumple;
        acc.fallas += r.fallas;
        return acc;
      },
      { total: 0, cumple: 0, noCumple: 0, fallas: 0 }
    );
  }, [rows]);

  const promedioGeneral = useMemo(() => {
    const total = rows.reduce((acc, r) => acc + r.total, 0);
    if (!total) return 0;
    const weighted = rows.reduce((acc, r) => acc + r.promedio * r.total, 0);
    return Math.round(weighted / total);
  }, [rows]);

  const textoResumen = useMemo(() => {
    if (!rows.length) return "";
    const estacionesConFallas = rows.filter((r) => r.fallas > 0).map((r) => r.estacionNombre);
    return `Del ${fmtFecha(from)} al ${fmtFecha(to)} se revisaron ${resumen.total} registros en ${rows.length} estación(es). Se detectaron ${resumen.fallas} falla(s) en total. ${estacionesConFallas.length ? `Estaciones con incidencias: ${estacionesConFallas.join(", ")}.` : "No se detectaron incidencias."}`;
  }, [rows, from, to, resumen.total, resumen.fallas]);

  const buildQuery = (extra = {}) => {
    const qs = new URLSearchParams();
    const singleStationOverride =
      extra.estacionId !== undefined &&
      extra.estacionId !== null &&
      String(extra.estacionId).trim() !== "";

    if (from) qs.set("from", from);
    if (to) qs.set("to", to);

    if (!singleStationOverride && estacionIds.length) {
      qs.set("estacionIds", estacionIds.join(","));
    }

    if (turno) qs.set("turno", turno);

    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== null && String(v) !== "") {
        qs.set(k, String(v));
      }
    }

    return qs;
  };

  const fetchJsonRows = async (url) => {
    const res = await fetch(url);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : [];
    } catch {
      throw new Error(text || "La API no regresó JSON válido.");
    }
    if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
    return parseRows(data, parseArrayPayload);
  };

  const generarReporte = async () => {
    setError("");
    setLoading(true);
    setBuscado(true);
    setExpandedStation("");
    setFallasPorEstacion({});

    try {
      const data = await fetchJsonRows(`${api}/api/reportes/resumen?${buildQuery().toString()}`);
      const normalized = filtrarPorEstacionesSeleccionadas(data)
        .map(normalizeReporteRow)
        .sort((a, b) => a.estacionNombre.localeCompare(b.estacionNombre, "es"));
      setRows(normalized);
    } catch (e) {
      console.error(e);
      setRows([]);
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  };

  const cargarFallasEstacion = async (row) => {
    const key = String(row.estacionId || row.estacionNombre);

    if (expandedStation === key) {
      setExpandedStation("");
      return;
    }

    setExpandedStation(key);
    if (fallasPorEstacion[key]) return;

    setFallasLoading(true);
    setError("");
    try {
      const data = await fetchJsonRows(`${api}/api/reportes/fallas?${buildQuery({ estacionId: row.estacionId }).toString()}`);
      const fallas = data.map(normalizeFallaRow);
      setFallasPorEstacion((prev) => ({ ...prev, [key]: fallas }));
    } catch (e) {
      console.error(e);
      setFallasPorEstacion((prev) => ({ ...prev, [key]: [] }));
      setError(String(e?.message || e));
    } finally {
      setFallasLoading(false);
    }
  };

  const obtenerTodasFallas = async () => {
    const data = await fetchJsonRows(`${api}/api/reportes/fallas?${buildQuery().toString()}`);
    return filtrarPorEstacionesSeleccionadas(data).map(normalizeFallaRow);
  };

  const exportarPdf = async () => {
    if (!rows.length) {
      alert("Primero genera un reporte con registros.");
      return;
    }

    let fallas = [];
    try {
      fallas = await obtenerTodasFallas();
    } catch (e) {
      console.error(e);
      alert(`No se pudieron cargar las fallas para el PDF.\n${e?.message || e}`);
      return;
    }

    const filasResumen = rows
      .map(
        (r) => `
          <tr>
            <td>${escapeHtml(r.estacionNombre)}</td>
            <td class="center">${r.total}</td>
            <td class="center">${r.fallas}</td>
            <td class="center">${r.promedio}%</td>
          </tr>`
      )
      .join("");

    const grupos = groupByChecklist(fallas);
    const detalleHtml = grupos.length
      ? grupos
          .map((g, groupIndex) => {
            const itemsHtml = g.fallas
              .map((f, idx) => {
                const obs = safeStr(f.observaciones);
                return `
                  <article class="fallaRow js-print-block">
                    <div class="fallaCols">
                      <div class="fallaCol fallaColCat">
                        <div class="fallaLabel">Categoría</div>
                        <div class="fallaText strongText">${escapeHtml(f.categoria)}</div>
                      </div>
                      <div class="fallaCol fallaColItem">
                        <div class="fallaLabel">Falla</div>
                        <div class="fallaText">${escapeHtml(f.itemNombre)}</div>
                      </div>
                      <div class="fallaCol fallaColObs">
                        <div class="obsBox ${obs ? "obsOn" : "obsEmpty"}">
                          <div class="obsPill">${obs ? "📝 Observación registrada" : "⚠️ Sin observación"}</div>
                          <div class="obsText">${escapeHtml(obs || "No se capturó observación para esta falla.")}</div>
                        </div>
                      </div>
                    </div>
                  </article>`;
              })
              .join("");

            return `
              <section class="checklistBlock ${groupIndex > 0 ? "checklistMargin" : ""}">
                <header class="checklistHead js-print-block">
                  <div>
                    <div class="checklistTitle">${escapeHtml(g.estacionNombre)} · Bitácora #${escapeHtml(g.checklistId)}</div>
                    <div class="checklistMeta">${escapeHtml(fmtFecha(g.fecha))} · Turno ${escapeHtml(g.turno || "-")} · ${escapeHtml(g.colaborador)} · Calificación ${g.calificacion}%</div>
                  </div>
                  <div class="countPill">${g.fallas.length} falla(s)</div>
                </header>
                <div class="fallaList">${itemsHtml}</div>
              </section>`;
          })
          .join("")
      : `<div class="noFallas keepTogether js-print-block">No se detectaron fallas en el rango seleccionado.</div>`;

    const html = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Reporte de checklists</title>
          <style>
            @page{size:A4 portrait;margin:12mm 10mm;}
            *{box-sizing:border-box;}
            html,body{width:100%;min-height:100%;}
            body{
              margin:0;
              padding:0;
              background:#fff;
              color:#0f172a;
              font-family:Arial,Helvetica,sans-serif;
              font-size:11px;
              line-height:1.32;
              -webkit-print-color-adjust:exact;
              print-color-adjust:exact;
            }
            .printPage{width:100%;max-width:190mm;margin:0 auto;padding:0;}
            .head{
              display:table;
              width:100%;
              table-layout:fixed;
              border-bottom:3px solid #1d4ed8;
              padding-bottom:8px;
              margin-bottom:10px;
              break-inside:avoid;
              page-break-inside:avoid;
            }
            .headLeft,.headRight{display:table-cell;vertical-align:top;}
            .headRight{width:38%;text-align:right;}
            h1{margin:0;font-size:20px;line-height:1.1;}
            h2{
              font-size:14px;
              margin:14px 0 7px;
              padding:6px 8px;
              border-left:5px solid #2563eb;
              background:#eff6ff;
              border-radius:8px;
              break-after:avoid;
              page-break-after:avoid;
            }
            .sub{font-size:10px;color:#475569;margin-top:4px;line-height:1.35;font-weight:700;}
            .summaryText{
              border:1px solid #bfdbfe;
              background:#eff6ff;
              border-radius:10px;
              padding:9px 10px;
              margin:9px 0 10px;
              font-size:11px;
              font-weight:800;
              line-height:1.4;
              break-inside:avoid;
              page-break-inside:avoid;
            }
            table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:6px;font-size:10.5px;}
            thead{display:table-header-group;}
            tr{break-inside:avoid;page-break-inside:avoid;}
            th{background:#eff6ff;text-align:left;padding:6px;border:1px solid #cbd5e1;font-weight:900;}
            td{padding:6px;border:1px solid #e2e8f0;font-weight:700;vertical-align:top;overflow-wrap:anywhere;word-break:break-word;}
            .center{text-align:center;}
            .keepTogether{break-inside:avoid;page-break-inside:avoid;}
            .resumenBlock{break-inside:avoid;page-break-inside:avoid;}
            .checklistBlock{
              border:1px solid #fed7aa;
              border-radius:11px;
              margin:8px 0 12px;
              overflow:visible;
              background:#fff;
              break-inside:auto;
              page-break-inside:auto;
            }
            .checklistBlock.checklistMargin{margin-top:10px;}
            .checklistHead{
              display:table;
              width:100%;
              table-layout:fixed;
              background:#fff7ed;
              border-bottom:1px solid #fed7aa;
              padding:8px 9px;
              border-radius:11px 11px 0 0;
              break-inside:avoid;
              page-break-inside:avoid;
              break-after:avoid;
              page-break-after:avoid;
            }
            .checklistHead > div{display:table-cell;vertical-align:top;}
            .checklistHead > div:last-child{width:70px;text-align:right;}
            .checklistTitle{font-size:11.5px;font-weight:900;color:#7c2d12;overflow-wrap:anywhere;}
            .checklistMeta{font-size:10px;color:#64748b;font-weight:800;margin-top:2px;}
            .countPill{display:inline-block;border-radius:999px;background:#fff;border:1px solid #fed7aa;padding:4px 7px;font-size:9.5px;font-weight:900;color:#9a3412;}
            .fallaList{padding:6px 8px 8px;}
            .fallaRow{
              border:1px solid #e2e8f0;
              border-left:5px solid #ea580c;
              border-radius:10px;
              margin:6px 0;
              padding:6px;
              background:#fff;
              break-inside:avoid;
              page-break-inside:avoid;
            }
            .fallaCols{display:table;width:100%;table-layout:fixed;}
            .fallaCol{display:table-cell;vertical-align:top;padding:0 6px;border-right:1px dashed #e2e8f0;}
            .fallaCol:last-child{border-right:0;}
            .fallaColCat{width:23%;}
            .fallaColItem{width:34%;}
            .fallaColObs{width:43%;}
            .fallaLabel{font-size:8.5px;font-weight:900;text-transform:uppercase;letter-spacing:.35px;color:#64748b;margin-bottom:2px;}
            .fallaText{font-size:10.5px;font-weight:800;line-height:1.28;overflow-wrap:anywhere;word-break:break-word;}
            .strongText{color:#c2410c;}
            .obsBox{border-radius:9px;padding:6px 7px;border:1px solid #e2e8f0;overflow-wrap:anywhere;word-break:break-word;}
            .obsOn{background:#fffbeb;border-color:#f59e0b;color:#78350f;}
            .obsEmpty{background:#f8fafc;border-color:#cbd5e1;color:#64748b;}
            .obsPill{display:inline-block;border:1px solid rgba(146,64,14,.2);background:#fff;border-radius:999px;padding:2px 7px;margin-bottom:4px;font-size:8.5px;font-weight:900;text-transform:uppercase;color:#92400e;}
            .obsText{white-space:pre-wrap;font-size:10px;line-height:1.28;font-weight:800;overflow-wrap:anywhere;word-break:break-word;}
            .noFallas{border:1px solid #bbf7d0;background:#dcfce7;color:#166534;border-radius:10px;padding:10px;font-weight:900;}
            .forcePageBreak{break-before:page;page-break-before:always;}
            @media print{
              body{margin:0;}
              .printPage{max-width:none;width:100%;}
              h2,.head,.summaryText,.resumenBlock,.checklistHead,.fallaRow,.noFallas{break-inside:avoid;page-break-inside:avoid;}
            }
          </style>
        </head>
        <body>
          <main class="printPage">
            <div class="head js-print-block">
              <div class="headLeft">
                <h1>Reporte de checklists</h1>
                <div class="sub">Rango: ${escapeHtml(fmtFecha(from))} a ${escapeHtml(fmtFecha(to))} · Estación: ${escapeHtml(estacionLabelCompleta)} · Turno: ${escapeHtml(turno || "Todos")}</div>
              </div>
              <div class="headRight sub">Generado: ${escapeHtml(new Date().toLocaleString("es-MX"))}</div>
            </div>

            <div class="summaryText js-print-block">${escapeHtml(textoResumen || "Reporte generado con el rango seleccionado.")}</div>

            <section class="resumenBlock js-print-block">
              <h2>Resumen por estación</h2>
              <table>
                <colgroup>
                  <col style="width:46%" />
                  <col style="width:18%" />
                  <col style="width:18%" />
                  <col style="width:18%" />
                </colgroup>
                <thead>
                  <tr><th>Estación</th><th class="center">Registros</th><th class="center">No cumple</th><th class="center">Promedio</th></tr>
                </thead>
                <tbody>${filasResumen}</tbody>
              </table>
            </section>

            <h2 class="js-print-block">Detalle de fallas encontradas</h2>
            ${detalleHtml}
          </main>

          <script>
            function prepararSaltosDePagina() {
              var blocks = Array.prototype.slice.call(document.querySelectorAll('.js-print-block'));
              var pageHeight = (297 - 24) * 96 / 25.4;
              var used = 0;
              blocks.forEach(function (el, index) {
                el.classList.remove('forcePageBreak');
                var h = el.getBoundingClientRect().height;
                if (index > 0 && used > 0 && h < pageHeight && used + h > pageHeight) {
                  el.classList.add('forcePageBreak');
                  used = h;
                } else {
                  used += h;
                }
                if (used > pageHeight) used = h % pageHeight;
              });
            }
            window.onload = function () {
              setTimeout(function () {
                prepararSaltosDePagina();
                setTimeout(function () { window.print(); }, 150);
              }, 250);
            };
          </script>
        </body>
      </html>`;

    const w = window.open("", "_blank", "width=1100,height=800");
    if (!w) {
      alert("El navegador bloqueó la ventana de impresión. Permite pop-ups para esta página.");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };



  const abrirEnviarCorreo = () => {
    if (!rows.length) {
      alert("Primero genera un reporte con registros.");
      return;
    }
    setMailOpen(true);
  };

  const enviarReporteCorreo = async () => {
    if (!mailTo.trim()) {
      alert("Escribe al menos un correo destino.");
      return;
    }

    setMailLoading(true);
    setError("");

    try {
      const res = await fetch(`${api}/api/reportes/enviar-correo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: mailTo,
          subject: mailSubject || "Reporte de Checklists ARY",
          message: mailMessage || "Adjunto reporte PDF del rango seleccionado.",
          from,
          toDate: to,
          estacionIds: estacionIds.join(","),
          turno,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data?.error || `Error ${res.status}`);
      }

      alert(data?.message || "Correo enviado correctamente.");
      setMailOpen(false);
    } catch (e) {
      console.error(e);
      setError(String(e?.message || e));
      alert(`No se pudo enviar el correo.\n${e?.message || e}`);
    } finally {
      setMailLoading(false);
    }
  };


  return (
    <div className="reportesPage">
      <style>{`
        .reportesPage{width:100%;min-height:calc(100vh - 72px);padding:18px 16px 42px;background:linear-gradient(180deg,#f8fafc,#eef2ff);color:#0f172a;}
        .reportesShell{width:min(1180px,100%);margin:0 auto;background:rgba(255,255,255,.94);border:1px solid rgba(15,23,42,.12);border-radius:18px;box-shadow:0 18px 55px rgba(15,23,42,.14);overflow:hidden;}
        .reportesHeader{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:18px 20px 14px;border-bottom:1px solid rgba(15,23,42,.10);background:rgba(248,250,252,.95);}
        .reportesTitle{margin:0;font-size:20px;font-weight:1000;letter-spacing:.2px;}
        .reportesSub{margin-top:4px;color:#64748b;font-size:12px;font-weight:800;}
        .reportesFilters{display:grid;grid-template-columns:150px 150px minmax(200px,1fr) 140px auto auto auto;gap:10px;align-items:end;padding:16px 20px;border-bottom:1px solid rgba(15,23,42,.08);}
        .rField{display:flex;flex-direction:column;gap:6px;min-width:0}.rLabel{font-size:11px;font-weight:1000;text-transform:uppercase;letter-spacing:.5px;color:#64748b}
        .rInput{width:100%;min-height:38px;border:1px solid rgba(15,23,42,.16);border-radius:12px;padding:8px 10px;background:#fff;color:#0f172a;outline:none;font-weight:800;}
        .rInput:focus{border-color:#6366f1;box-shadow:0 0 0 3px rgba(99,102,241,.15)}
        .rBtn{min-height:42px;border:0;border-radius:12px;padding:10px 16px;cursor:pointer;font-weight:1000;white-space:nowrap;box-shadow:0 10px 24px rgba(37,99,235,.18);}
        .rBtnPrimary{color:#fff;background:linear-gradient(135deg,#6366f1,#38bdf8)}.rBtnSecondary{color:#0f172a;background:#fff;border:1px solid rgba(15,23,42,.16)}
        .rBtnMini{min-height:32px;padding:7px 10px;border-radius:10px;font-size:12px;box-shadow:none}.rBtnDanger{color:#991b1b;background:#fff;border:1px solid #fecaca}
        .rBtn:disabled{opacity:.65;cursor:not-allowed;box-shadow:none}
        .reportesContent{padding:16px 20px 18px}.rTextoClaro{border:1px solid #bfdbfe;background:#eff6ff;border-radius:14px;padding:12px 14px;margin-bottom:14px;color:#1e3a8a;font-weight:850;line-height:1.45}
        .reportesTableWrap{width:100%;overflow:auto;border:1px solid rgba(15,23,42,.10);border-radius:14px;background:#fff}.reportesTable{width:100%;min-width:780px;border-collapse:collapse;font-size:14px}
        .reportesTable th{text-align:left;padding:13px 12px;background:#f8fafc;border-bottom:1px solid rgba(15,23,42,.12);font-size:12px;font-weight:1000;color:#0f172a;}
        .reportesTable td{padding:13px 12px;border-bottom:1px solid rgba(15,23,42,.08);font-weight:850;color:#0f172a;vertical-align:top}.reportesTable tr:last-child td{border-bottom:0}
        .rNum{text-align:center;font-weight:1000}.rStation{font-weight:1000}.rActions{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}.rEmpty{padding:18px;color:#64748b;font-weight:800;text-align:center}
        .rError{margin-bottom:12px;padding:10px 12px;border-radius:12px;background:#fee2e2;color:#991b1b;font-weight:900;border:1px solid #fecaca;white-space:pre-wrap}.reportesFooter{text-align:center;color:#64748b;font-size:12px;font-weight:700;margin-top:12px}
        .fallasPanel{margin-top:14px;border:1px solid rgba(15,23,42,.12);border-radius:16px;background:#fff;overflow:hidden}.fallasPanelHead{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:12px 14px;background:#f8fafc;border-bottom:1px solid rgba(15,23,42,.08);font-weight:1000}
        .fallasList{padding:12px;display:grid;gap:12px}.fallaChecklist{border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;background:#fff}.fallaChecklistHead{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding:10px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0}
        .fallaTitle{font-weight:1000}.fallaMeta{font-size:12px;color:#64748b;font-weight:850;margin-top:3px}.fallaItems{display:grid;gap:8px;padding:10px 12px}.fallaItem{position:relative;border:1px solid #fed7aa;border-left:6px solid #ea580c;background:linear-gradient(135deg,#fff7ed,#fff);border-radius:14px;padding:11px 12px;box-shadow:0 10px 26px rgba(234,88,12,.08)}.fallaCat{font-size:11px;font-weight:1000;color:#c2410c;text-transform:uppercase;letter-spacing:.35px}.fallaNombre{font-weight:1000;margin-top:3px}.fallaObs{margin-top:9px;padding:9px 10px;border-radius:12px;font-size:13px;line-height:1.35;border:1px solid #fde68a;background:#fffbeb;color:#78350f;font-style:normal;font-weight:850;display:grid;gap:4px}.fallaObsOn{border-color:#f59e0b;background:linear-gradient(135deg,#fffbeb,#fff7ed);box-shadow:0 8px 22px rgba(245,158,11,.12)}.fallaObsEmpty{border-color:#e2e8f0;background:#f8fafc;color:#64748b}.obsBadge{display:inline-flex;align-items:center;gap:6px;width:max-content;border-radius:999px;padding:3px 8px;background:#fff;color:#92400e;font-size:11px;font-weight:1000;text-transform:uppercase;letter-spacing:.35px;border:1px solid rgba(146,64,14,.18)}.obsText{white-space:pre-wrap}.okBox{padding:14px;color:#166534;background:#dcfce7;font-weight:900;border-radius:12px}

        .stationMulti{position:relative;width:100%;min-width:0}
        .stationMulti>summary{list-style:none}
        .stationMulti>summary::-webkit-details-marker{display:none}
        .stationMultiSummary{display:flex!important;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;box-sizing:border-box;overflow:hidden}
        .stationMultiLabel{display:block;flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .stationMultiChevron{display:block;flex:0 0 auto;font-size:18px;line-height:1;color:#475569}
        .stationMulti[open] .stationMultiChevron{transform:rotate(180deg)}
        .stationMultiMenu{position:absolute;z-index:1200;top:calc(100% + 6px);left:0;width:100%;min-width:100%;max-width:min(460px,calc(100vw - 24px));max-height:320px;padding:8px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;box-shadow:0 14px 32px rgba(15,23,42,.16);overflow-y:auto;overflow-x:hidden;box-sizing:border-box}
        .stationMultiAll{display:block;width:100%;min-height:36px;margin:0 0 7px;padding:8px 10px;border:1px solid #94a3b8;border-radius:9px;background:#fff;color:#334155;font:inherit;font-weight:900;cursor:pointer}
        .stationMultiOptions{display:flex;flex-direction:column;gap:2px;width:100%;min-width:0}
        .stationMultiOption{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:9px!important;width:100%!important;min-width:0!important;min-height:38px!important;padding:8px 7px!important;margin:0!important;border-radius:8px!important;background:transparent!important;color:#0f172a!important;cursor:pointer!important;box-sizing:border-box!important}
        .stationMultiOption:hover{background:#f1f5f9!important}
        .stationMultiOption input[type="checkbox"]{appearance:auto!important;-webkit-appearance:checkbox!important;position:static!important;transform:none!important;display:block!important;flex:0 0 16px!important;width:16px!important;min-width:16px!important;max-width:16px!important;height:16px!important;min-height:16px!important;max-height:16px!important;margin:0!important;padding:0!important;opacity:1!important;visibility:visible!important;cursor:pointer!important}
        .stationMultiOption span{display:block!important;flex:1 1 auto!important;min-width:0!important;white-space:normal!important;overflow-wrap:anywhere!important;line-height:1.35!important}
        .mailBackdrop{position:fixed;inset:0;z-index:999;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:18px}.mailModal{width:min(620px,100%);background:#fff;border-radius:18px;border:1px solid rgba(15,23,42,.14);box-shadow:0 28px 90px rgba(15,23,42,.32);overflow:hidden}.mailHead{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:16px 18px;border-bottom:1px solid rgba(15,23,42,.10);background:#f8fafc}.mailHead h3{margin:0;font-size:18px}.mailBody{padding:16px 18px;display:grid;gap:12px}.mailActions{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;padding:0 18px 18px}.mailNote{font-size:12px;color:#64748b;font-weight:800;line-height:1.35}.mailTextarea{min-height:92px;resize:vertical;font-family:inherit}

        @media (max-width:1000px){.reportesFilters{grid-template-columns:repeat(2,minmax(0,1fr))}.rBtn{width:100%}}
        @media (max-width:560px){.reportesPage{padding:10px 8px 28px}.reportesHeader{padding:14px;display:block}.reportesFilters{grid-template-columns:1fr;padding:14px}.reportesContent{padding:14px}.reportesTable{min-width:760px;font-size:13px}.fallasChecklistHead{display:block}.rActions{justify-content:flex-start}.stationMultiMenu{position:static;width:100%;min-width:100%;max-width:100%;margin-top:6px;box-shadow:0 8px 20px rgba(15,23,42,.10)}}
      `}</style>

      <div className="reportesShell">
        <div className="reportesHeader">
          <div>
            <h2 className="reportesTitle">📊 Reportes resumidos</h2>
            <div className="reportesSub">Resumen por rango de fechas, dividido por estación y con detalle de fallas</div>
          </div>
          <div className="reportesSub">API: {api}</div>
        </div>

        <div className="reportesFilters">
          <div className="rField"><div className="rLabel">Desde</div><input className="rInput" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="rField"><div className="rLabel">Hasta</div><input className="rInput" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div className="rField">
            <div className="rLabel">Estación</div>
            <details className="stationMulti">
              <summary className="rInput stationMultiSummary">
                <span className="stationMultiLabel">{estacionLabelCompacta}</span>
                <span className="stationMultiChevron" aria-hidden="true">⌄</span>
              </summary>

              <div className="stationMultiMenu">
                <button
                  className="stationMultiAll"
                  type="button"
                  onClick={limpiarEstaciones}
                >
                  Todas
                </button>

                <div className="stationMultiOptions">
                  {stationOptions.map((s) => (
                    <label className="stationMultiOption" key={s.id}>
                      <input
                        type="checkbox"
                        checked={selectedStationSet.has(s.id)}
                        onChange={() => toggleEstacion(s.id)}
                      />
                      <span>{s.nombre}</span>
                    </label>
                  ))}
                </div>
              </div>
            </details>
          </div>
          <div className="rField"><div className="rLabel">Turno</div><select className="rInput" value={turno} onChange={(e) => setTurno(e.target.value)}><option value="">-- Todos --</option><option value="MAT">MAT</option><option value="VES">VES</option><option value="NOC">NOC</option></select></div>
          <button className="rBtn rBtnPrimary" type="button" onClick={generarReporte} disabled={loading}>{loading ? "Generando..." : "📊 Generar reporte"}</button>
          <button className="rBtn rBtnSecondary" type="button" onClick={exportarPdf} disabled={!rows.length || loading}>📄 Exportar PDF</button>
          <button className="rBtn rBtnSecondary" type="button" onClick={abrirEnviarCorreo} disabled={!rows.length || loading}>✉️ Enviar por correo</button>
        </div>

        <div className="reportesContent">
          {error ? <div className="rError">{error}</div> : null}
          <div className="reportesTableWrap">
            <table className="reportesTable">
              <thead><tr><th>Estación</th><th className="rNum">Registros realizados</th><th className="rNum">Total no cumple</th><th className="rNum">Promedio de la estación</th><th className="rNum">Acciones</th></tr></thead>
              <tbody>
                {!buscado ? (
                  <tr><td colSpan="5" className="rEmpty">Selecciona un rango y presiona “Generar reporte”.</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan="5" className="rEmpty">No se encontraron registros para ese rango.</td></tr>
                ) : (
                  rows.map((r) => {
                    const key = String(r.estacionId || r.estacionNombre);
                    const fallas = fallasPorEstacion[key] || [];
                    return (
                      <>
                        <tr key={`row-${key}`}>
                          <td className="rStation">{r.estacionNombre}</td>
                          <td className="rNum">{r.total}</td>
                          <td className="rNum">{r.fallas}</td>
                          <td className="rNum">{r.promedio}%</td>
                          <td className="rActions">
                            <button className="rBtn rBtnSecondary rBtnMini" type="button" onClick={() => cargarFallasEstacion(r)} disabled={fallasLoading || r.fallas <= 0}>{expandedStation === key ? "Ocultar fallas" : "Ver fallas"}</button>
                          </td>
                        </tr>
                        {expandedStation === key ? (
                          <tr key={`fallas-${key}`}>
                            <td colSpan="5">
                              <div className="fallasPanel">
                                <div className="fallasPanelHead"><span>Detalle de fallas - {r.estacionNombre}</span><span>{fallasLoading && !fallas.length ? "Cargando..." : `${fallas.length} falla(s)`}</span></div>
                                <div className="fallasList">
                                  {fallasLoading && !fallas.length ? <div className="rEmpty">Cargando fallas...</div> : null}
                                  {!fallasLoading && !fallas.length ? <div className="okBox">No hay fallas registradas para esta estación en el rango seleccionado.</div> : null}
                                  {groupByChecklist(fallas).map((g) => (
                                    <div className="fallaChecklist" key={`check-${g.checklistId}`}>
                                      <div className="fallaChecklistHead">
                                        <div><div className="fallaTitle">Bitácora #{g.checklistId}</div><div className="fallaMeta">{fmtFecha(g.fecha)} | Turno {g.turno || "-"} | {g.colaborador} | Calificación {g.calificacion}%</div></div>
                                        <button className="rBtn rBtnPrimary rBtnMini" type="button" onClick={() => abrirBitacora(g.checklistId)}>Ver bitácora</button>
                                      </div>
                                      <div className="fallaItems">
                                        {g.fallas.map((f, idx) => (
                                          <div className="fallaItem" key={`${g.checklistId}-${idx}`}>
                                            <div className="fallaCat">{f.categoria}</div>
                                            <div className="fallaNombre">{f.itemNombre}</div>
                                            {(() => {
                                              const obs = safeStr(f.observaciones);
                                              return (
                                                <div className={`fallaObs ${obs ? "fallaObsOn" : "fallaObsEmpty"}`}>
                                                  <span className="obsBadge">{obs ? "📝 Observación" : "⚠️ Sin observación"}</span>
                                                  <span className="obsText">{obs || "No se capturó observación para esta falla."}</span>
                                                </div>
                                              );
                                            })()}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="reportesFooter">Registros incluidos: {resumen.total} {rows.length ? `| Promedio general: ${promedioGeneral}%` : ""}</div>
        </div>
      </div>

      {mailOpen && (
        <div className="mailBackdrop" onMouseDown={() => !mailLoading && setMailOpen(false)}>
          <div className="mailModal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mailHead">
              <div>
                <h3>✉️ Enviar reporte por correo</h3>
                <div className="mailNote">El backend enviará el PDF adjunto y el correo incluirá botones de Ver bitácora.</div>
              </div>
              <button className="rBtn rBtnSecondary rBtnMini" type="button" onClick={() => setMailOpen(false)} disabled={mailLoading}>Cerrar</button>
            </div>
            <div className="mailBody">
              <div className="rField">
                <div className="rLabel">Para</div>
                <input className="rInput" value={mailTo} onChange={(e) => setMailTo(e.target.value)} placeholder="correo@empresa.com, otro@empresa.com" />
              </div>
              <div className="rField">
                <div className="rLabel">Asunto</div>
                <input className="rInput" value={mailSubject} onChange={(e) => setMailSubject(e.target.value)} />
              </div>
              <div className="rField">
                <div className="rLabel">Mensaje</div>
                <textarea className="rInput mailTextarea" value={mailMessage} onChange={(e) => setMailMessage(e.target.value)} />
              </div>
              <div className="mailNote">Rango: {fmtFecha(from)} a {fmtFecha(to)}. El PDF se genera en el servidor con el mismo resumen y el detalle de fallas.</div>
            </div>
            <div className="mailActions">
              <button className="rBtn rBtnSecondary" type="button" onClick={() => setMailOpen(false)} disabled={mailLoading}>Cancelar</button>
              <button className="rBtn rBtnPrimary" type="button" onClick={enviarReporteCorreo} disabled={mailLoading}>{mailLoading ? "Enviando..." : "Enviar correo"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
