import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import SignaturePad from "signature_pad";
import Reportes from "./Reportes";
/** ✅ Compatible en todos (evita \p{Diacritic} que rompe y deja pantalla negra) */
function normalizeCat(s = "") {
  return String(s)
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function pickCategory(defs, wanted) {
  const w = normalizeCat(wanted);
  return defs.filter((d) => normalizeCat(d.Categoria) === w);
}

function sortDefs(arr) {
  return [...arr].sort(
    (a, b) =>
      (a.OrdenCategoria || 0) - (b.OrdenCategoria || 0) ||
      (a.OrdenItem || 0) - (b.OrdenItem || 0)
  );
}

function parseArrayPayload(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.recordset)) return data.recordset;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.rows)) return data.rows;
  if (Array.isArray(data?.result)) return data.result;
  return [];
}

function safeStr(v) {
  return (v == null ? "" : String(v)).trim();
}


/* ✅ Limpia nombres técnicos que vienen de SQL/DB solo para mostrarlos en pantalla.
   Ejemplo: dbo.valores_relevantes.limpieza_si -> Limpieza
   No cambia IDs, payloads ni otros apartados del sistema. */
function cleanDisplayFieldName(v) {
  const original = safeStr(v);
  if (!original) return "";

  let s = original.replace(/\[([^\]]+)\]/g, "$1").trim();
  const hasTechnicalPrefix = /^dbo\./i.test(s) || /(^|\.)valores_relevantes\./i.test(s);
  const looksLikeDbPath = /^[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+$/.test(s);

  // Si no parece nombre técnico, lo dejamos exactamente igual para no afectar otros textos.
  if (!hasTechnicalPrefix && !looksLikeDbPath) return original;

  s = s.split(".").filter(Boolean).pop() || s;
  s = s.replace(/_(si|no|sí|cumple|no_cumple)$/i, "");
  s = s.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

  if (!s) return original;

  return s
    .toLocaleLowerCase("es-MX")
    .replace(/(^|\s)([a-záéíóúñü])/g, (_, space, letter) => space + letter.toLocaleUpperCase("es-MX"));
}


/* ✅ PDF en 1 hoja: no toca guardado, API, bitácora, firmas ni notificaciones.
   Solo arma una versión visual compacta del contenido actual para descargar. */
const HTML2PDF_CDN = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";

function escapeHtml(v) {
  return safeStr(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttr(v) {
  return escapeHtml(v).replace(/`/g, "&#096;");
}

function htmlLines(v) {
  return escapeHtml(v).replace(/\r?\n/g, "<br />");
}

function sanitizeFilename(v) {
  const cleaned = safeStr(v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return cleaned || "reporte";
}

function ymdToDMY(v) {
  const s = safeStr(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  const dt = parseDateFlexible(s);
  return dt ? dt.toLocaleDateString("es-MX") : s || "-";
}

function loadHtml2PdfLib() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("El PDF solo se puede generar desde el navegador."));
  }

  if (window.html2pdf) return Promise.resolve(window.html2pdf);

  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-html2pdf="true"]');

    const done = () => {
      if (window.html2pdf) resolve(window.html2pdf);
      else reject(new Error("No se pudo cargar html2pdf.js."));
    };

    if (existing) {
      existing.addEventListener("load", done, { once: true });
      existing.addEventListener("error", () => reject(new Error("No se pudo cargar html2pdf.js.")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = HTML2PDF_CDN;
    script.async = true;
    script.defer = true;
    script.dataset.html2pdf = "true";
    script.onload = done;
    script.onerror = () => reject(new Error("No se pudo cargar html2pdf.js. Revisa tu conexión."));
    document.head.appendChild(script);
  });
}

async function downloadOnePagePdf({ html, filename }) {
  const html2pdf = await loadHtml2PdfLib();
  const root = document.createElement("div");
  root.className = "pdfExportRoot";
  root.innerHTML = html;
  document.body.appendChild(root);

  try {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const sheet = root.querySelector(".pdfSheetOnePage");
    const content = root.querySelector(".pdfScaleOnePage");

    if (sheet && content) {
      content.style.transform = "scale(1)";
      content.style.width = "100%";
      await new Promise((resolve) => requestAnimationFrame(resolve));

      const availableWidth = sheet.clientWidth - 28;
      const availableHeight = sheet.clientHeight - 28;

      let scale = Math.min(
        1,
        availableWidth / Math.max(content.scrollWidth, 1),
        availableHeight / Math.max(content.scrollHeight, 1)
      );

      // Si el contenido es largo, se abre horizontalmente antes de escalar para evitar cortes.
      if (scale < 0.98) {
        content.style.width = `${100 / Math.max(scale, 0.45)}%`;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        scale = Math.min(
          1,
          availableWidth / Math.max(content.scrollWidth, 1),
          availableHeight / Math.max(content.scrollHeight, 1)
        );
      }

      content.style.transform = `scale(${Math.max(scale, 0.42)})`;
    }

    await new Promise((resolve) => requestAnimationFrame(resolve));

    const opt = {
      margin: 0,
      filename,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        scrollX: 0,
        scrollY: 0,
        windowWidth: 1123,
        windowHeight: 794,
      },
      jsPDF: { unit: "mm", format: "a4", orientation: "landscape", compress: true },
      pagebreak: { mode: ["avoid-all"] },
    };

    await html2pdf().set(opt).from(root.querySelector(".pdfSheetOnePage") || root).save();
  } finally {
    root.remove();
  }
}

function buildPdfShell({ title, subtitle, metaHtml, summaryHtml = "", bodyHtml, footerHtml = "" }) {
  return `
    <div class="pdfSheetOnePage">
      <div class="pdfScaleOnePage">
        <style>
          .pdfExportRoot{position:fixed;left:-20000px;top:0;z-index:-1;background:#fff;}
          .pdfSheetOnePage{width:1123px;height:794px;box-sizing:border-box;padding:14px;background:#fff;color:#0f172a;font-family:Inter,Arial,sans-serif;overflow:hidden;}
          .pdfScaleOnePage{transform-origin:top left;}
          .pdfHero{border-radius:18px;padding:18px 22px;background:linear-gradient(135deg,#0f172a,#1d4ed8);color:#fff;margin-bottom:10px;}
          .pdfHeroTitle{font-size:26px;font-weight:1000;line-height:1;margin:0;letter-spacing:.2px;}
          .pdfHeroSub{font-size:10px;font-weight:800;opacity:.88;margin-top:4px;}
          .pdfMeta{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px;margin-bottom:8px;}
          .pdfMetaBox{border:1px solid #dbe3ef;border-radius:12px;padding:8px 10px;background:#f8fafc;min-height:44px;}
          .pdfLabel{font-size:7.5px;font-weight:1000;color:#64748b;text-transform:uppercase;letter-spacing:.45px;margin-bottom:2px;}
          .pdfValue{font-size:12px;font-weight:1000;color:#0f172a;line-height:1.1;overflow-wrap:anywhere;}
          .pdfSummary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin-bottom:8px;}
          .pdfSummaryBox{border:1px solid #dbe3ef;border-radius:12px;padding:7px 10px;background:#fff;}
          .pdfSummaryNum{font-size:20px;font-weight:1000;color:#0f172a;line-height:1;}
          .pdfSummaryTxt{font-size:8px;font-weight:1000;color:#64748b;text-transform:uppercase;margin-top:2px;}
          .pdfSections{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;align-items:start;}
          .pdfCard{border:1px solid #dbe3ef;border-radius:14px;background:#fff;overflow:hidden;break-inside:avoid;box-shadow:0 4px 12px rgba(15,23,42,.05);}
          .pdfCardHead{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#eff6ff;border-bottom:1px solid #dbeafe;padding:8px 10px;}
          .pdfCardTitle{font-size:10px;font-weight:1000;color:#0f172a;text-transform:uppercase;line-height:1.15;}
          .pdfProgress{font-size:9px;font-weight:1000;color:#2563eb;white-space:nowrap;}
          .pdfRows{padding:5px 8px 7px;}
          .pdfRow{display:grid;grid-template-columns:minmax(0,1fr) 54px;gap:6px;align-items:start;padding:4px 0;border-bottom:1px dashed #dbe3ef;}
          .pdfRow:last-child{border-bottom:none;}
          .pdfItem{font-size:8.7px;font-weight:850;color:#0f172a;line-height:1.15;overflow-wrap:anywhere;}
          .pdfObs{font-size:7.6px;color:#64748b;font-style:italic;margin-top:2px;line-height:1.15;}
          .pdfState{font-size:8px;font-weight:1000;border-radius:999px;padding:3px 5px;text-align:center;border:1px solid #dbe3ef;white-space:nowrap;}
          .pdfState.ok{background:#dcfce7;color:#15803d;border-color:#bbf7d0;}
          .pdfState.fail{background:#fee2e2;color:#b91c1c;border-color:#fecaca;}
          .pdfFooterGrid{display:grid;grid-template-columns:minmax(0,1.2fr) 1fr;gap:8px;margin-top:8px;}
          .pdfFooterBox{border:1px solid #dbe3ef;border-radius:14px;background:#f8fafc;padding:8px 10px;min-height:56px;}
          .pdfFooterText{font-size:9px;font-weight:800;color:#334155;line-height:1.25;overflow-wrap:anywhere;}
          .pdfSignGrid{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
          .pdfSignBox{border:1px solid #dbe3ef;border-radius:12px;background:#fff;padding:7px;text-align:center;min-height:78px;}
          .pdfSignImg{height:42px;width:100%;object-fit:contain;display:block;margin-bottom:4px;}
          .pdfSignEmpty{height:42px;border:1px dashed #cbd5e1;border-radius:9px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:8px;font-weight:900;margin-bottom:4px;}
          .pdfSignName{font-size:9px;font-weight:1000;color:#0f172a;border-top:1px solid #cbd5e1;padding-top:4px;overflow-wrap:anywhere;}
          .pdfGenerated{font-size:7.5px;color:#64748b;margin-top:6px;}
          .pdfDetailTable{width:100%;border-collapse:separate;border-spacing:0;font-size:8.6px;overflow:hidden;border:1px solid #dbe3ef;border-radius:12px;}
          .pdfDetailTable th{background:#eff6ff;color:#0f172a;font-size:8px;text-transform:uppercase;text-align:left;padding:7px;font-weight:1000;border-bottom:1px solid #dbeafe;}
          .pdfDetailTable td{padding:5px 7px;border-bottom:1px dashed #dbe3ef;vertical-align:top;line-height:1.15;}
          .pdfDetailTable tr:last-child td{border-bottom:none;}
        </style>
        <div class="pdfHero">
          <h1 class="pdfHeroTitle">${escapeHtml(title)}</h1>
          <div class="pdfHeroSub">${escapeHtml(subtitle)}</div>
        </div>
        ${metaHtml}
        ${summaryHtml}
        ${bodyHtml}
        ${footerHtml}
        <div class="pdfGenerated">Generado: ${escapeHtml(new Date().toLocaleString("es-MX"))}</div>
      </div>
    </div>`;
}

function todayLocalYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseYMDLocal(v) {
  const s = safeStr(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;

  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function isImageDataUrl(v) {
  return /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(safeStr(v));
}

function getStationIdAny(s) {
  const v =
    s?.EstacionId ??
    s?.estacionId ??
    s?.estacion_id ??
    s?.StationId ??
    s?.stationId ??
    s?.station_id ??
    s?.IdEstacion ??
    s?.idEstacion ??
    s?.Id ??
    s?.id ??
    null;

  return v == null ? "" : String(v);
}

function getStationNameAny(s) {
  return safeStr(
    s?.Nombre ??
      s?.nombre ??
      s?.NombreEstacion ??
      s?.nombreEstacion ??
      s?.EstacionNombre ??
      s?.estacionNombre ??
      s?.Estacion ??
      s?.estacion ??
      s?.station_name ??
      s?.stationName ??
      s?.Name ??
      s?.name ??
      ""
  );
}

function normalizeStations(raw) {
  const arr = parseArrayPayload(raw);
  return arr
    .map((s) => {
      const EstacionId = getStationIdAny(s);
      const Nombre = getStationNameAny(s);
      return { ...s, EstacionId, Nombre };
    })
    .filter((s) => s.EstacionId);
}

function normalizeDefs(raw) {
  const arr = parseArrayPayload(raw);
  return arr
    .map((d) => {
      const DefinicionId =
        d?.DefinicionId ??
        d?.definicionId ??
        d?.definicion_id ??
        d?.CheckItemId ??
        d?.checkItemId ??
        d?.check_item_id ??
        d?.Id ??
        d?.id ??
        null;

      const Categoria = cleanDisplayFieldName(
        d?.Categoria ??
          d?.categoria ??
          d?.Section ??
          d?.section ??
          d?.Seccion ??
          d?.seccion ??
          ""
      );

      const ItemNombre = cleanDisplayFieldName(
        d?.ItemNombre ??
          d?.itemNombre ??
          d?.NombreItem ??
          d?.nombreItem ??
          d?.Title ??
          d?.title ??
          ""
      );

      const OrdenCategoria =
        Number(d?.OrdenCategoria ?? d?.ordenCategoria ?? d?.orden_categoria ?? 0) || 0;
      const OrdenItem =
        Number(d?.OrdenItem ?? d?.ordenItem ?? d?.orden_item ?? 0) || 0;

      return { ...d, DefinicionId, Categoria, ItemNombre, OrdenCategoria, OrdenItem };
    })
    .filter((d) => d.DefinicionId != null);
}

function parseDateFlexible(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (!s) return null;

  // YYYY-MM-DD (local, sin UTC para evitar corrimientos de día)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return parseYMDLocal(s);

  // ✅ SQL Server: "YYYY-MM-DD HH:mm:ss" o "YYYY-MM-DD HH:mm:ss.SSS"
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?(\.\d+)?$/.test(s)) {
    const iso = s.replace(" ", "T");
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtDateMX(date) {
  if (!date) return "";
  try {
    return date.toLocaleDateString("es-MX", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    const d = date.getDate().toString().padStart(2, "0");
    const m = (date.getMonth() + 1).toString().padStart(2, "0");
    const y = date.getFullYear();
    return `${d}/${m}/${y}`;
  }
}

function fmtTime(date) {
  if (!date) return "";
  try {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    const h = date.getHours().toString().padStart(2, "0");
    const m = date.getMinutes().toString().padStart(2, "0");
    return `${h}:${m}`;
  }
}

const FirmaCanvas = forwardRef(function FirmaCanvas(
  { label, value, onChangeDataUrl, onSignatureChange },
  ref
) {
  const canvasRef = useRef(null);
  const padRef = useRef(null);
  const lastDataUrlRef = useRef(null);
  const applyingValueRef = useRef(false);

  const notifySignatureState = (signed) => {
    try {
      onSignatureChange?.(Boolean(signed));
    } catch {}
  };

  const restoreValueToPad = () => {
    const pad = padRef.current;
    const dataUrl = isImageDataUrl(value) ? value : null;

    if (!pad || !dataUrl || lastDataUrlRef.current === dataUrl) return false;

    applyingValueRef.current = true;
    try {
      pad.clear();
      pad.fromDataURL(dataUrl);
      lastDataUrlRef.current = dataUrl;
      notifySignatureState(true);
      return true;
    } catch (error) {
      console.error("No se pudo restaurar la firma:", error);
      return false;
    } finally {
      applyingValueRef.current = false;
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      clear() {
        lastDataUrlRef.current = null;
        try {
          padRef.current?.clear?.();
        } catch {}
        onChangeDataUrl?.(null);
        notifySignatureState(false);
      },
      isEmpty() {
        try {
          return padRef.current?.isEmpty?.() ?? true;
        } catch {
          return true;
        }
      },
      getDataUrl() {
        try {
          if (isImageDataUrl(lastDataUrlRef.current)) {
            return lastDataUrlRef.current;
          }

          const pad = padRef.current;
          if (!pad || pad.isEmpty()) return null;

          // Solo genera el PNG al guardar o descargar PDF.
          // Mientras se firma no crea Base64 ni provoca renders pesados en Android.
          const dataUrl = pad.toDataURL("image/png");
          lastDataUrlRef.current = dataUrl;
          return dataUrl;
        } catch (error) {
          console.error("No se pudo convertir la firma a PNG:", error);
          return null;
        }
      },
    }),
    [onChangeDataUrl, onSignatureChange]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.style.touchAction = "none";
    canvas.style.msTouchAction = "none";
    canvas.style.backgroundColor = "#ffffff";
    canvas.style.transform = "none";
    canvas.style.webkitTransform = "none";
    canvas.style.webkitTapHighlightColor = "transparent";
    canvas.style.webkitTouchCallout = "none";
    canvas.style.webkitUserSelect = "none";
    canvas.style.userSelect = "none";
    canvas.setAttribute("tabindex", "-1");

    try {
      padRef.current?.off?.();
      padRef.current?.clear?.();
    } catch {}

    const pad = new SignaturePad(canvas, {
      minWidth: 1.1,
      maxWidth: 2.4,
      velocityFilterWeight: 0.5,
      throttle: 16,
      minDistance: 1,
      dotSize: 1.3,
      backgroundColor: "rgb(255,255,255)",
      penColor: "rgb(15,23,42)",
    });
    padRef.current = pad;

    const markChanged = () => {
      if (applyingValueRef.current) return;

      // Invalida la imagen anterior, pero NO genera una nueva aquí.
      lastDataUrlRef.current = null;
      notifySignatureState(!pad.isEmpty());
    };

    const modernEvents = typeof pad.addEventListener === "function";
    if (modernEvents) {
      try {
        pad.addEventListener("beginStroke", markChanged);
        pad.addEventListener("endStroke", markChanged);
      } catch {}
    } else {
      pad.onBegin = markChanged;
      pad.onEnd = markChanged;
    }

    const resizeCanvasOnce = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));

      if (!width || !height) return;
      if (canvas.width === width && canvas.height === height) return;

      const strokeData = !pad.isEmpty() ? pad.toData() : null;

      // DPR fijo en 1: evita texturas gigantes y fallos de composición en Android.
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
      }

      pad.clear();

      if (strokeData?.length) {
        pad.fromData(strokeData);
        notifySignatureState(true);
        return;
      }

      if (!restoreValueToPad()) {
        notifySignatureState(false);
      }
    };

    const initialRaf = requestAnimationFrame(resizeCanvasOnce);
    let orientationTimer = 0;

    const handleOrientation = () => {
      window.clearTimeout(orientationTimer);
      orientationTimer = window.setTimeout(resizeCanvasOnce, 250);
    };

    // No escucha cada resize del navegador móvil: la barra de Chrome puede
    // cambiar el viewport durante el gesto y reiniciar el canvas a media firma.
    window.addEventListener("orientationchange", handleOrientation);

    return () => {
      cancelAnimationFrame(initialRaf);
      window.clearTimeout(orientationTimer);
      window.removeEventListener("orientationchange", handleOrientation);

      try {
        pad.removeEventListener?.("beginStroke", markChanged);
        pad.removeEventListener?.("endStroke", markChanged);
      } catch {}

      try {
        pad.onBegin = null;
        pad.onEnd = null;
        pad.off?.();
      } catch {}

      padRef.current = null;
    };
  }, [onChangeDataUrl, onSignatureChange]);

  useEffect(() => {
    restoreValueToPad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="sigBox">
      <div className="sigHead">
        <span className="sigLabel">{label}</span>
        <button
          type="button"
          className="btnSmall"
          onClick={() => {
            lastDataUrlRef.current = null;
            try {
              padRef.current?.clear?.();
            } catch {}
            onChangeDataUrl?.(null);
            notifySignatureState(false);
          }}
        >
          Limpiar
        </button>
      </div>
      <canvas ref={canvasRef} className="sigCanvas" />
    </div>
  );
});

function SectionChecklist({ title, defs, items, setCumple, setObs, baseNumber = 1 }) {
  return (
    <div className="section">
      <div className="sectionTitle">{title}</div>

      <div className="sectionBody">
        <div className="chkGridHeader">
          <div className="colItem"></div>
          <div className="colC">CUMPLE</div>
          <div className="colN">NO CUMPLE</div>
        </div>

        {defs.map((def, idx) => {
          const defId = String(def.DefinicionId);
          const st = items[defId] || { cumple: true, observaciones: "" };
          const n = baseNumber + idx;

          return (
            <div key={defId} className="chkRow">
              <div className="colItem">
                <span className="n">{n})</span> {cleanDisplayFieldName(def.ItemNombre)}

                <div className="obsInline">
                  <span>Obs:</span>
                  <input
                    value={st.observaciones || ""}
                    onChange={(e) => setObs(defId, e.target.value)}
                    placeholder={st.cumple ? "Opcional (se habilita en No cumple)" : "Describe el motivo..."}
                    disabled={st.cumple === true}
                  />
                </div>
              </div>

              <div className="colC">
                <input
                  type="radio"
                  name={`r_${defId}`}
                  checked={st.cumple === true}
                  onChange={() => setCumple(defId, true)}
                />
              </div>

              <div className="colN">
                <input
                  type="radio"
                  name={`r_${defId}`}
                  checked={st.cumple === false}
                  onChange={() => setCumple(defId, false)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* =========================
   ✅ UI Helpers para Bitácora
   ========================= */
const UI = {
  colors: {
    primary: "#2563eb",
    primaryHover: "#1d4ed8",
    bg: "#f8fafc",
    card: "#ffffff",
    text: "#0f172a",
    textSecondary: "#64748b",
    border: "#e2e8f0",
    success: "#16a34a",
    successBg: "#dcfce7",
    danger: "#dc2626",
    dangerBg: "#fee2e2",
    tagBg: "#e0f2fe",
    tagText: "#0369a1",
    stationBg: "#f1f5f9",
    stationText: "#01040c",
    userBg: "#f3e8ff",
    userText: "#7e22ce",
    warnBg: "#fff7ed",
    warnText: "#c2410c",
    warnBorder: "#ffedd5",
  },
};


const CHECKLIST_DRAFT_KEY = "ary_checklist_borrador";

function loadChecklistDraft(storageKey = CHECKLIST_DRAFT_KEY) {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    // Las firmas Base64 pueden ocupar mucha memoria en Android.
    // No se restauran desde el borrador; siguen guardándose normalmente en SQL.
    delete parsed.supervisorFirmaDataUrl;
    delete parsed.encargadoFirmaDataUrl;

    return parsed;
  } catch {
    return {};
  }
}

function saveChecklistDraft(draft, storageKey = CHECKLIST_DRAFT_KEY) {
  try {
    if (typeof localStorage === "undefined") return;

    // Nunca guardar imágenes Base64 de firmas en localStorage.
    const ligero = { ...draft };
    delete ligero.supervisorFirmaDataUrl;
    delete ligero.encargadoFirmaDataUrl;

    localStorage.setItem(storageKey, JSON.stringify(ligero));
  } catch (e) {
    console.warn("No se pudo guardar el borrador local:", e);
  }
}

function clearChecklistDraft(storageKey = CHECKLIST_DRAFT_KEY) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(storageKey);
  } catch {}
}

function Badge({ children, tone = "tag" }) {
  const c = UI.colors;
  let style = {};
  if (tone === "tag")
    style = {
      background: c.tagBg,
      color: c.tagText,
      border: "1px solid rgba(3,105,161,.15)",
    };
  if (tone === "station")
    style = {
      background: c.stationBg,
      color: c.stationText,
      border: "1px solid rgba(15,23,42,.10)",
    };
  if (tone === "user")
    style = {
      background: c.userBg,
      color: c.userText,
      border: "1px solid rgba(126,34,206,.15)",
    };
  if (tone === "turno")
    style = {
      background: "rgba(37,99,235,.10)",
      color: c.primary,
      border: "1px solid rgba(37,99,235,.18)",
    };

  return (
    <span className="bBadge" style={style}>
      {children}
    </span>
  );
}

function StatusPill({ ok, children }) {
  const c = UI.colors;
  return (
    <span
      className="bStatus"
      style={{
        background: ok ? c.successBg : c.dangerBg,
        color: ok ? c.success : c.danger,
        border: `1px solid ${
          ok ? "rgba(22,163,74,.20)" : "rgba(220,38,38,.20)"
        }`,
      }}
    >
      {children}
    </span>
  );
}

function normalizeLogRow(row, estacionesMap) {
  const id = row.ChecklistId ?? row.checklistId ?? row.checklist_id ?? row.Id ?? row.id ?? null;

  const estacionId = row.EstacionId ?? row.estacionId ?? row.estacion_id ?? row.station_id ?? null;
  const estacionNombreRaw =
    row.EstacionNombre ??
    row.estacionNombre ??
    row.estacion_nombre ??
    row.NombreEstacion ??
    row.nombreEstacion ??
    row.station_name ??
    "";

  const estFromMap = estacionesMap?.get(String(estacionId || ""))?.Nombre;
  const estacionNombre = safeStr(estFromMap || estacionNombreRaw);

  const turno = safeStr(row.Turno ?? row.turno);
  const fecha = safeStr(row.Fecha ?? row.fecha) || "";

  const createdAt =
    row.CreatedAt ??
    row.created_at ??
    row.createdAt ??
    row.PerformedAt ??
    row.performed_at ??
    row.FechaHora ??
    row.fechaHora ??
    null;

  const dt = parseDateFlexible(createdAt) || parseDateFlexible(fecha);

  const colaborador = safeStr(
    row.ColaboradorNombre ??
      row.colaboradorNombre ??
      row.colaborador_nombre ??
      row.Colaborador ??
      row.colaborador
  );

  const supervisor = safeStr(row.SupervisorNombre ?? row.supervisorNombre ?? row.supervisor_nombre);
  const encargado = safeStr(row.EncargadoNombre ?? row.encargadoNombre ?? row.encargado_nombre);
  const calificacion = row.Calificacion ?? row.calificacion ?? null;

  const hasFail =
    row.HasFail ??
    row.hasFail ??
    (row.FailItems != null ? Number(row.FailItems) > 0 : row.failItems != null ? Number(row.failItems) > 0 : null);

  const ok = hasFail == null ? (calificacion != null ? Number(calificacion) >= 100 : true) : !Boolean(hasFail);

  return {
    id,
    estacionId: estacionId != null ? String(estacionId) : "",
    estacionNombre,
    turno,
    fecha,
    dt,
    colaborador,
    supervisor,
    encargado,
    calificacion: calificacion != null ? Number(calificacion) : null,
    ok,
    raw: row,
  };
}

function normalizeDetail(payload, defsById, estacionesMap) {
  let header = payload?.header || payload?.Header || payload?.checklist || payload?.Checklist || null;
  let items = payload?.items || payload?.Items || payload?.recordset || payload?.data || payload?.rows || payload?.result || null;

  if (Array.isArray(payload)) {
    items = payload;
    header = null;
  }

  items = Array.isArray(items) ? items : parseArrayPayload(items);

  if (!header && payload && typeof payload === "object" && !Array.isArray(payload)) {
    const maybeId = payload.ChecklistId ?? payload.checklistId ?? payload.checklist_id ?? payload.Id ?? payload.id ?? null;
    if (maybeId != null) header = payload;
  }

  const first = items?.[0] || null;
  if (!header && first) header = first;

  const id = header?.ChecklistId ?? header?.checklistId ?? header?.checklist_id ?? header?.Id ?? header?.id ?? null;

  const estacionId = header?.EstacionId ?? header?.estacionId ?? header?.estacion_id ?? null;
  const estFromMap = estacionesMap?.get(String(estacionId || ""))?.Nombre;

  const estacionNombreRaw =
    header?.EstacionNombre ??
    header?.estacionNombre ??
    header?.estacion_nombre ??
    header?.NombreEstacion ??
    header?.nombreEstacion ??
    "";

  const estacionNombre = safeStr(estFromMap || estacionNombreRaw);

  const turno = safeStr(header?.Turno ?? header?.turno);
  const fecha = safeStr(header?.Fecha ?? header?.fecha);

  const createdAt =
    header?.CreatedAt ??
    header?.created_at ??
    header?.createdAt ??
    header?.PerformedAt ??
    header?.performed_at ??
    header?.FechaHora ??
    header?.fechaHora ??
    null;

  const dt = parseDateFlexible(createdAt) || parseDateFlexible(fecha);

  const colaborador = safeStr(
    header?.ColaboradorNombre ??
      header?.colaboradorNombre ??
      header?.colaborador_nombre ??
      header?.Colaborador ??
      header?.colaborador
  );
  const supervisor = safeStr(
    header?.SupervisorNombre ??
      header?.supervisorNombre ??
      header?.supervisor_nombre ??
      header?.Supervisor ??
      header?.supervisor
  );
  const encargado = safeStr(
    header?.EncargadoNombre ??
      header?.encargadoNombre ??
      header?.encargado_nombre ??
      header?.Encargado ??
      header?.encargado
  );

  const obsGen = safeStr(
    header?.ObservacionesGenerales ??
      header?.observacionesGenerales ??
      header?.observaciones_generales ??
      header?.ObsGenerales ??
      header?.obsGenerales
  );

  const calificacion = header?.Calificacion ?? header?.calificacion ?? null;

  const supervisorFirmaDataUrl =
    header?.SupervisorFirmaDataUrl ??
    header?.supervisorFirmaDataUrl ??
    header?.supervisor_firma_data_url ??
    header?.SupervisorFirma ??
    header?.supervisorFirma ??
    null;

  const encargadoFirmaDataUrl =
    header?.EncargadoFirmaDataUrl ??
    header?.encargadoFirmaDataUrl ??
    header?.encargado_firma_data_url ??
    header?.EncargadoFirma ??
    header?.encargadoFirma ??
    null;

  const normalizedItems = (items || []).map((it) => {
    const definicionId =
      it.DefinicionId ?? it.definicionId ?? it.definicion_id ?? it.check_item_id ?? it.CheckItemId ?? null;

    const def = definicionId != null ? defsById.get(String(definicionId)) : null;

    const categoria =
      cleanDisplayFieldName(it.Categoria ?? it.categoria ?? it.Section ?? it.section) ||
      cleanDisplayFieldName(def?.Categoria) ||
      "SIN CATEGORÍA";

    const itemNombre =
      cleanDisplayFieldName(it.ItemNombre ?? it.itemNombre ?? it.Title ?? it.title) ||
      cleanDisplayFieldName(def?.ItemNombre) ||
      `Item ${definicionId ?? ""}`;

    const cumple = it.Cumple ?? it.cumple ?? it.Status ?? it.status;
    const cumpleNorm = normalizeCat(cumple);
    const ok = Boolean(
      cumple === true ||
        cumple === 1 ||
        cumple === "1" ||
        cumpleNorm === "TRUE" ||
        cumpleNorm === "SI" ||
        cumpleNorm === "CUMPLE" ||
        cumpleNorm === "OK"
    );

    const obs = safeStr(it.Observaciones ?? it.observaciones ?? it.Note ?? it.note);

    return {
      definicionId: definicionId != null ? String(definicionId) : "",
      categoria,
      itemNombre,
      ok,
      obs,
      raw: it,
    };
  });

  const failCount = normalizedItems.reduce((acc, x) => acc + (x.ok ? 0 : 1), 0);
  const ok = failCount === 0;

  return {
    header: {
      id,
      estacionId: estacionId != null ? String(estacionId) : "",
      estacionNombre,
      turno,
      fecha,
      dt,
      colaborador,
      supervisor,
      encargado,
      obsGen,
      calificacion: calificacion != null ? Number(calificacion) : null,
      ok,
      supervisorFirmaDataUrl,
      encargadoFirmaDataUrl,
    },
    items: normalizedItems,
    failCount,
  };
}

export default function App() {
  const api = "/modulos/evaluacion-promotores";

  // Cada ventana de "Nuevo Registro" usa su propio borrador.
  // Así la página nueva abre limpia y no pisa lo que haya en otra pestaña.
  const registroToken = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get("nuevo") || "";
    } catch {
      return "";
    }
  }, []);
  const draftStorageKey = useMemo(
    () => (registroToken ? `${CHECKLIST_DRAFT_KEY}:${registroToken}` : CHECKLIST_DRAFT_KEY),
    [registroToken]
  );
  const draftInicial = useMemo(() => loadChecklistDraft(draftStorageKey), [draftStorageKey]);

  const [view, setView] = useState("checklist"); // "checklist" | "bitacora" | "reportes"

  const [estaciones, setEstaciones] = useState([]);
  const [defs, setDefs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");

  const [estacionId, setEstacionId] = useState(() => draftInicial.estacionId || "");
  const [turno, setTurno] = useState(() => draftInicial.turno || "MAT");
  const [fecha, setFecha] = useState(() => draftInicial.fecha || todayLocalYMD());
  const [colaboradorNombre, setColaboradorNombre] = useState(() => draftInicial.colaboradorNombre || "");

  const [obsGenerales, setObsGenerales] = useState(() => draftInicial.obsGenerales || "");
  const [supervisorNombre, setSupervisorNombre] = useState(() => draftInicial.supervisorNombre || "");
  const [encargadoNombre, setEncargadoNombre] = useState(() => draftInicial.encargadoNombre || "");
  // Las firmas no se cargan desde localStorage para evitar pantalla negra en Android.
  const [supervisorFirmaDataUrl, setSupervisorFirmaDataUrl] = useState(null);
  const [encargadoFirmaDataUrl, setEncargadoFirmaDataUrl] = useState(null);
  const [supervisorFirmada, setSupervisorFirmada] = useState(false);
  const [encargadoFirmada, setEncargadoFirmada] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [items, setItems] = useState(() => draftInicial.items || {}); // { [defId]: { cumple, observaciones } }

  useEffect(() => {
    // Evita escribir localStorage en cada pulsación y nunca incluye las firmas.
    const draftTimer = window.setTimeout(() => {
      saveChecklistDraft(
        {
          estacionId,
          turno,
          fecha,
          colaboradorNombre,
          obsGenerales,
          supervisorNombre,
          encargadoNombre,
          items,
        },
        draftStorageKey
      );
    }, 300);

    return () => window.clearTimeout(draftTimer);
  }, [
    estacionId,
    turno,
    fecha,
    colaboradorNombre,
    obsGenerales,
    supervisorNombre,
    encargadoNombre,
    items,
    draftStorageKey,
  ]);

  const supervisorPadRef = useRef(null);
  const encargadoPadRef = useRef(null);

  const [bEstacionId, setBEstacionId] = useState("");
  const [bTurno, setBTurno] = useState("");
  const [bFrom, setBFrom] = useState("");
  const [bTo, setBTo] = useState("");
  const [bColaborador, setBColaborador] = useState("");

  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState("");
  const [log, setLog] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detail, setDetail] = useState(null);

  const [deepLinkDone, setDeepLinkDone] = useState(false);

  useEffect(() => {
    const ac = new AbortController();

    (async () => {
      try {
        setLoading(true);
        setApiError("");

        const fetchJson = async (url) => {
          const r = await fetch(url, { signal: ac.signal });
          if (!r.ok) {
            const t = await r.text().catch(() => "");
            throw new Error(`${r.status} ${r.statusText} -> ${url}\n${t}`);
          }
          return r.json();
        };

        const [eRaw, dRaw] = await Promise.all([
          fetchJson(`${api}/api/estaciones`),
          fetchJson(`${api}/api/checklist-definiciones`),
        ]);

        const e = normalizeStations(eRaw);
        const d = normalizeDefs(dRaw);

        setEstaciones(e);
        setDefs(d);

        const init = {};
        for (const def of d) {
          init[String(def.DefinicionId)] = { cumple: true, observaciones: "" };
        }
        setItems((prev) => {
          if (prev && Object.keys(prev).length > 0) {
            return { ...init, ...prev };
          }
          return init;
        });

        if (e.length) setEstacionId((prev) => prev || String(e[0].EstacionId));
      } catch (err) {
        if (err?.name === "AbortError") return;
        console.error(err);
        setDefs([]);
        setEstaciones([]);
        setApiError(String(err?.message || err));
      } finally {
        setLoading(false);
      }
    })();

    return () => ac.abort();
  }, [api]);

  const estacionesMap = useMemo(() => {
    const m = new Map();
    for (const s of estaciones) m.set(String(s.EstacionId), s);
    return m;
  }, [estaciones]);

  const defsById = useMemo(() => {
    const m = new Map();
    for (const d of defs) m.set(String(d.DefinicionId), d);
    return m;
  }, [defs]);

  const servicio = useMemo(() => sortDefs(pickCategory(defs, "SERVICIO AL CLIENTE")), [defs]);
  const presentacion = useMemo(() => sortDefs(pickCategory(defs, "PRESENTACIÓN")), [defs]);
  const area = useMemo(() => sortDefs(pickCategory(defs, "ÁREA DE TRABAJO")), [defs]);

  const totalItems = defs.length || 0;

  const cumpleCount = useMemo(() => {
    let c = 0;
    for (const def of defs) {
      const id = String(def.DefinicionId);
      if (items[id]?.cumple === true) c++;
    }
    return c;
  }, [defs, items]);

  const calificacion = totalItems ? Math.round((cumpleCount / totalItems) * 100) : 0;

  const setCumple = (defId, cumple) => {
    setItems((prev) => ({
      ...prev,
      [defId]: {
        ...prev[defId],
        cumple: !!cumple,
        observaciones: cumple ? "" : prev[defId]?.observaciones || "",
      },
    }));
  };

  const setObs = (defId, obs) => {
    setItems((prev) => ({
      ...prev,
      [defId]: { ...prev[defId], observaciones: obs },
    }));
  };

  const marcarTodoCumple = () => {
    const next = {};
    for (const def of defs) {
      next[String(def.DefinicionId)] = { cumple: true, observaciones: "" };
    }
    setItems(next);
  };

  const limpiarFormularioDespuesDeGuardar = () => {
    const next = {};
    for (const def of defs) {
      next[String(def.DefinicionId)] = { cumple: true, observaciones: "" };
    }

    clearChecklistDraft(draftStorageKey);
    setItems(next);
    setTurno("MAT");
    setFecha(todayLocalYMD());
    setColaboradorNombre("");
    setObsGenerales("");
    setSupervisorNombre("");
    setEncargadoNombre("");
    setSupervisorFirmaDataUrl(null);
    setEncargadoFirmaDataUrl(null);
    setSupervisorFirmada(false);
    setEncargadoFirmada(false);
    setEstacionId(estaciones[0]?.EstacionId ? String(estaciones[0].EstacionId) : "");

    try {
      supervisorPadRef.current?.clear?.();
      encargadoPadRef.current?.clear?.();
    } catch {}
  };

  const clearSelection = () => {
    setSelectedId(null);
    setDetail(null);
    setDetailError("");
  };

  const iniciarNuevoRegistro = () => {
    // Abre una página/pestaña independiente con un formulario limpio.
    // El token crea un borrador separado, por lo que no reutiliza datos de esta pestaña.
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("bitacora");
      url.searchParams.delete("checklistId");
      url.searchParams.set("nuevo", `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

      const nuevaVentana = window.open(url.toString(), "_blank", "noopener,noreferrer");

      // Algunos WebView bloquean pestañas nuevas. En ese caso navega a la página limpia.
      if (!nuevaVentana) window.location.assign(url.toString());
    } catch (error) {
      console.error("No se pudo abrir un nuevo registro:", error);
      limpiarFormularioDespuesDeGuardar();
      clearSelection();
      setView("checklist");
      window.scrollTo(0, 0);
    }
  };

  const loadLog = async (forceAll = false) => {
    setLogError("");
    setLogLoading(true);
    clearSelection();

    try {
      const qs = new URLSearchParams();

      if (!forceAll) {
        if (bEstacionId) qs.set("estacionId", bEstacionId);
        if (bTurno) qs.set("turno", bTurno);
        if (bFrom) qs.set("from", bFrom);
        if (bTo) qs.set("to", bTo);
        if (bColaborador.trim()) qs.set("colaborador", bColaborador.trim());
      }

      const r = await fetch(`${api}/api/checklists?${qs.toString()}`);
      if (!r.ok) {
        const t = await r.text().catch(() => "");
        throw new Error(`${r.status} ${r.statusText}\n${t}`);
      }

      const data = await r.json();
      const arr = parseArrayPayload(data);

      const normalized = arr
        .map((x) => normalizeLogRow(x, estacionesMap))
        .filter((x) => x.id != null)
        .sort((a, b) => (b.dt?.getTime() || 0) - (a.dt?.getTime() || 0))
        .slice(0, 20);

      setLog(normalized);
    } catch (e) {
      console.error(e);
      setLog([]);
      setLogError(String(e?.message || e));
    } finally {
      setLogLoading(false);
    }
  };

  const openDetail = async (row) => {
    if (!row?.id) return;

    setSelectedId(row.id);
    setDetail(null);
    setDetailError("");
    setDetailLoading(true);

    try {
      const r = await fetch(`${api}/api/checklists/${row.id}`);
      if (!r.ok) {
        const t = await r.text().catch(() => "");
        throw new Error(`${r.status} ${r.statusText}\n${t}`);
      }

      const data = await r.json();
      const d = normalizeDetail(data, defsById, estacionesMap);
      setDetail(d);
    } catch (e) {
      console.error(e);
      setDetailError(String(e?.message || e));
    } finally {
      setDetailLoading(false);
    }
  };

 
  useEffect(() => {
    if (deepLinkDone) return;
    if (!defs.length) return;

    const qs = new URLSearchParams(window.location.search);
    const bitacoraId = qs.get("bitacora") || qs.get("checklistId");

    if (!bitacoraId) return;

    setDeepLinkDone(true);
    setView("bitacora");

    setTimeout(() => {
      openDetail({ id: bitacoraId });
    }, 150);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkDone, defs.length]);
  // Durante el render solo usamos banderas ligeras. El PNG se genera al guardar.
  const supervisorFirmaActual =
    supervisorFirmada || isImageDataUrl(supervisorFirmaDataUrl);
  const encargadoFirmaActual =
    encargadoFirmada || isImageDataUrl(encargadoFirmaDataUrl);

  const puedeGuardar =
    defs.length > 0 &&
    !guardando &&
    !!estacionId &&
    !!safeStr(fecha) &&
    !!safeStr(colaboradorNombre) &&
    !!safeStr(supervisorNombre) &&
    !!safeStr(encargadoNombre) &&
    supervisorFirmaActual &&
    encargadoFirmaActual;

  const buildChecklistPdfHtml = () => {
    const estacionNombre = estacionesMap.get(String(estacionId || ""))?.Nombre || "Sin estación";
    const pdfSections = [
      { title: "SERVICIO AL CLIENTE", defs: servicio },
      { title: "PRESENTACIÓN", defs: presentacion },
      { title: "ÁREA DE TRABAJO", defs: area },
    ].filter((x) => x.defs.length > 0);

    const totalNoCumple = defs.reduce((acc, def) => {
      const id = String(def.DefinicionId);
      return acc + (items[id]?.cumple === false ? 1 : 0);
    }, 0);

    const pendientes = defs.reduce((acc, def) => {
      const id = String(def.DefinicionId);
      return acc + (!items[id] ? 1 : 0);
    }, 0);

    const metaHtml = `
      <div class="pdfMeta">
        <div class="pdfMetaBox"><div class="pdfLabel">Estación</div><div class="pdfValue">${escapeHtml(estacionNombre)}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Fecha</div><div class="pdfValue">${escapeHtml(ymdToDMY(fecha))}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Turno</div><div class="pdfValue">${escapeHtml(turno || "-")}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Colaborador</div><div class="pdfValue">${escapeHtml(colaboradorNombre || "Sin colaborador")}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Calificación</div><div class="pdfValue">${calificacion}%</div></div>
      </div>`;

    const summaryHtml = `
      <div class="pdfSummary">
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${cumpleCount}</div><div class="pdfSummaryTxt">Cumple</div></div>
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${totalNoCumple}</div><div class="pdfSummaryTxt">No cumple</div></div>
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${pendientes}</div><div class="pdfSummaryTxt">Pendientes</div></div>
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${totalItems}</div><div class="pdfSummaryTxt">Total</div></div>
      </div>`;

    const bodyHtml = `
      <div class="pdfSections">
        ${pdfSections
          .map((section) => {
            const okSection = section.defs.reduce((acc, def) => {
              const id = String(def.DefinicionId);
              return acc + (items[id]?.cumple === false ? 0 : 1);
            }, 0);

            const rows = section.defs
              .map((def) => {
                const id = String(def.DefinicionId);
                const st = items[id] || { cumple: true, observaciones: "" };
                const ok = st.cumple !== false;
                const obs = safeStr(st.observaciones);

                return `
                  <div class="pdfRow">
                    <div>
                      <div class="pdfItem">${escapeHtml(cleanDisplayFieldName(def.ItemNombre))}</div>
                      ${obs ? `<div class="pdfObs">Obs: ${htmlLines(obs)}</div>` : ""}
                    </div>
                    <div class="pdfState ${ok ? "ok" : "fail"}">${ok ? "CUMPLE" : "NO"}</div>
                  </div>`;
              })
              .join("");

            return `
              <div class="pdfCard">
                <div class="pdfCardHead">
                  <div class="pdfCardTitle">${escapeHtml(section.title)}</div>
                  <div class="pdfProgress">${okSection}/${section.defs.length}</div>
                </div>
                <div class="pdfRows">${rows}</div>
              </div>`;
          })
          .join("")}
      </div>`;

    const firmaSupervisor = supervisorPadRef.current?.getDataUrl?.() || supervisorFirmaDataUrl || "";
    const firmaEncargado = encargadoPadRef.current?.getDataUrl?.() || encargadoFirmaDataUrl || "";

    const footerHtml = `
      <div class="pdfFooterGrid">
        <div class="pdfFooterBox">
          <div class="pdfLabel">Observaciones generales</div>
          <div class="pdfFooterText">${obsGenerales ? htmlLines(obsGenerales) : "Sin observaciones"}</div>
        </div>
        <div class="pdfSignGrid">
          <div class="pdfSignBox">
            <div class="pdfLabel">Firma supervisor/encargado</div>
            ${isImageDataUrl(firmaSupervisor) ? `<img class="pdfSignImg" src="${escapeAttr(firmaSupervisor)}" />` : `<div class="pdfSignEmpty">Sin firma</div>`}
            <div class="pdfSignName">${escapeHtml(supervisorNombre || "-")}</div>
          </div>
          <div class="pdfSignBox">
            <div class="pdfLabel">Firma promotor</div>
            ${isImageDataUrl(firmaEncargado) ? `<img class="pdfSignImg" src="${escapeAttr(firmaEncargado)}" />` : `<div class="pdfSignEmpty">Sin firma</div>`}
            <div class="pdfSignName">${escapeHtml(encargadoNombre || "-")}</div>
          </div>
        </div>
      </div>`;

    return buildPdfShell({
      title: "CHECK LIST",
      subtitle: "Reporte compacto en una sola hoja",
      metaHtml,
      summaryHtml,
      bodyHtml,
      footerHtml,
    });
  };

  const descargarChecklistPdf = async () => {
    if (!defs.length) return alert("Primero carga las definiciones del checklist.");

    try {
      const estacionNombre = estacionesMap.get(String(estacionId || ""))?.Nombre || "estacion";
      await downloadOnePagePdf({
        html: buildChecklistPdfHtml(),
        filename: `${sanitizeFilename(`checklist_${estacionNombre}_${fecha || todayLocalYMD()}`)}.pdf`,
      });
    } catch (e) {
      console.error(e);
      alert(`No se pudo generar el PDF.\n${e?.message || e}`);
    }
  };

  const buildDetallePdfHtml = () => {
    if (!detail?.header) return "";

    const h = detail.header;
    const total = detail.items.length;
    const cumple = detail.items.reduce((acc, item) => acc + (item.ok ? 1 : 0), 0);
    const noCumple = total - cumple;

    const metaHtml = `
      <div class="pdfMeta">
        <div class="pdfMetaBox"><div class="pdfLabel">Estación</div><div class="pdfValue">${escapeHtml(h.estacionNombre || "Sin estación")}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Fecha</div><div class="pdfValue">${escapeHtml(h.dt ? h.dt.toLocaleDateString("es-MX") : ymdToDMY(h.fecha))}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Turno</div><div class="pdfValue">${escapeHtml(h.turno || "-")}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Colaborador</div><div class="pdfValue">${escapeHtml(h.colaborador || "Sin colaborador")}</div></div>
        <div class="pdfMetaBox"><div class="pdfLabel">Calificación</div><div class="pdfValue">${h.calificacion ?? Math.round((cumple / Math.max(total, 1)) * 100)}%</div></div>
      </div>`;

    const summaryHtml = `
      <div class="pdfSummary">
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${cumple}</div><div class="pdfSummaryTxt">Cumple</div></div>
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${noCumple}</div><div class="pdfSummaryTxt">No cumple</div></div>
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${detail.failCount}</div><div class="pdfSummaryTxt">Fallas</div></div>
        <div class="pdfSummaryBox"><div class="pdfSummaryNum">${total}</div><div class="pdfSummaryTxt">Total</div></div>
      </div>`;

    const bodyHtml = `
      <table class="pdfDetailTable">
        <thead>
          <tr>
            <th style="width:22%">Sección</th>
            <th>Ítem</th>
            <th style="width:14%">Estado</th>
            <th style="width:28%">Observaciones</th>
          </tr>
        </thead>
        <tbody>
          ${detail.items
            .map(
              (r) => `
                <tr>
                  <td>${escapeHtml(cleanDisplayFieldName(r.categoria))}</td>
                  <td><strong>${escapeHtml(cleanDisplayFieldName(r.itemNombre))}</strong></td>
                  <td><span class="pdfState ${r.ok ? "ok" : "fail"}">${r.ok ? "CUMPLE" : "NO"}</span></td>
                  <td>${r.obs ? htmlLines(r.obs) : "-"}</td>
                </tr>`
            )
            .join("")}
        </tbody>
      </table>`;

    const footerHtml = `
      <div class="pdfFooterGrid">
        <div class="pdfFooterBox">
          <div class="pdfLabel">Observaciones generales</div>
          <div class="pdfFooterText">${h.obsGen ? htmlLines(h.obsGen) : "Sin observaciones"}</div>
        </div>
        <div class="pdfSignGrid">
          <div class="pdfSignBox">
            <div class="pdfLabel">Firma supervisor/encargado</div>
            ${isImageDataUrl(h.supervisorFirmaDataUrl) ? `<img class="pdfSignImg" src="${escapeAttr(h.supervisorFirmaDataUrl)}" />` : `<div class="pdfSignEmpty">Sin firma</div>`}
            <div class="pdfSignName">${escapeHtml(h.supervisor || "-")}</div>
          </div>
          <div class="pdfSignBox">
            <div class="pdfLabel">Firma promotor</div>
            ${isImageDataUrl(h.encargadoFirmaDataUrl) ? `<img class="pdfSignImg" src="${escapeAttr(h.encargadoFirmaDataUrl)}" />` : `<div class="pdfSignEmpty">Sin firma</div>`}
            <div class="pdfSignName">${escapeHtml(h.encargado || "-")}</div>
          </div>
        </div>
      </div>`;

    return buildPdfShell({
      title: `BITÁCORA #${h.id || selectedId || ""}`,
      subtitle: "Detalle compacto de checklist en una sola hoja",
      metaHtml,
      summaryHtml,
      bodyHtml,
      footerHtml,
    });
  };

  const descargarDetallePdf = async () => {
    if (!detail?.header) return alert("Selecciona un registro de la bitácora primero.");

    try {
      await downloadOnePagePdf({
        html: buildDetallePdfHtml(),
        filename: `${sanitizeFilename(`bitacora_${detail.header.id || selectedId || "detalle"}_${detail.header.estacionNombre || "estacion"}`)}.pdf`,
      });
    } catch (e) {
      console.error(e);
      alert(`No se pudo generar el PDF.\n${e?.message || e}`);
    }
  };

  const guardar = async () => {
    if (guardando) return;

    if (!estacionId) return alert("Selecciona estación");
    if (!fecha) return alert("Selecciona fecha");
    if (!colaboradorNombre.trim()) return alert("Escribe el nombre del colaborador");
    if (!supervisorNombre.trim()) return alert("Escribe el nombre del supervisor/encargado");
    if (!encargadoNombre.trim()) return alert("Escribe el nombre del promotor");

    const firmaSupervisorFinal =
      supervisorPadRef.current?.getDataUrl?.() || supervisorFirmaDataUrl || null;

    const firmaEncargadoFinal =
      encargadoPadRef.current?.getDataUrl?.() || encargadoFirmaDataUrl || null;

    if (!isImageDataUrl(firmaSupervisorFinal)) {
      return alert("Falta la firma del supervisor/encargado");
    }

    if (!isImageDataUrl(firmaEncargadoFinal)) {
      return alert("Falta la firma del promotor");
    }

    const payloadItems = defs.map((def) => {
      const id = String(def.DefinicionId);
      return {
        definicionId: def.DefinicionId,
        cumple: !!items[id]?.cumple,
        observaciones: items[id]?.observaciones || null,
      };
    });

    const body = {
      estacionId: Number(estacionId),
      turno,
      fecha,
      colaboradorNombre: colaboradorNombre.trim(),
      observacionesGenerales: obsGenerales || null,
      calificacion,
      supervisorNombre: supervisorNombre.trim() || null,
      encargadoNombre: encargadoNombre.trim() || null,
      supervisorFirmaDataUrl: firmaSupervisorFinal,
      encargadoFirmaDataUrl: firmaEncargadoFinal,
      items: payloadItems,
    };

    try {
      setGuardando(true);

      console.log("ANTES DE GUARDAR:", {
        fecha,
        supervisorFirma: firmaSupervisorFinal ? firmaSupervisorFinal.length : 0,
        encargadoFirma: firmaEncargadoFinal ? firmaEncargadoFinal.length : 0,
      });

      const r = await fetch(`${api}/api/checklists`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const raw = await r.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {}

      if (!r.ok) {
        console.error("SAVE FAIL:", r.status, raw);
        return alert(data?.error || `Error al guardar (${r.status})`);
      }

      const savedId = data.checklistId ?? data.ChecklistId ?? data.id ?? "";

        let msg = `Guardado ✅ ID: ${savedId}`;

       if (data.emailSent) {
          msg += "\nCorreo enviado ✅";
        }

        if (data.emailError) {
          msg += `\nNo se pudo enviar el correo ⚠️\n${data.emailError}`;
        }
        alert(msg);

      limpiarFormularioDespuesDeGuardar();
      setView("bitacora");
      // El useEffect de view carga la bitácora una sola vez.
    } catch (e) {
      console.error(e);
      alert("Error de conexión al guardar");
    } finally {
      setGuardando(false);
    }
  };

  useEffect(() => {
    if (view === "bitacora") setTimeout(() => loadLog(true), 50);
    // eslint-disable-next-line
  }, [view]);

  return (
    <>
      <style>{`
/* =========================
   ✅ FIX ANDROID + CENTRADO
   ========================= */
html, body{ width: 100%; overflow-x: hidden; min-height: 100%; }
#root{
  min-height: 100%;
  width: 100% !important;
  max-width: 100% !important;
  margin: 0 auto !important;
  padding: 0 !important;
  text-align: initial !important;
}
.paper{
  width: 100%;
  max-width: 980px;
  margin: 12px auto 24px auto;
  padding: 16px;
  padding-bottom: calc(16px + env(safe-area-inset-bottom) + 90px);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}

body{
  margin:0;
  color: #0f172a;
  font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial;
  background:
    radial-gradient(900px 500px at 15% 10%, rgba(100,108,255,0.18), transparent 55%),
    radial-gradient(800px 520px at 85% 25%, rgba(97,218,251,0.14), transparent 55%),
    linear-gradient(180deg, #eef2ff, #f8fafc);
}

:root{
  --ink:#0f172a;
  --muted:#475569;
  --line: rgba(15,23,42,.22);
  --surface: rgba(255,255,255,.86);
  --shadow: 0 18px 60px rgba(15,23,42,.18);
  --shadow-soft: 0 10px 30px rgba(15,23,42,.12);
  --radius: 18px;
  --radius-sm: 12px;
  --brand:#646cff;
  --brand2:#61dafb;
}
*{ box-sizing:border-box; }

/* =========================
   TOP BAR
   ========================= */
.topBar{
  position: sticky;
  top: 0;
  z-index: 20;
  display:flex;
  gap:10px;
  justify-content:center;
  padding: calc(10px + env(safe-area-inset-top)) 12px 10px;
  background: linear-gradient(180deg, rgba(248,250,252,.92), rgba(248,250,252,.70));
  border-bottom: 1px solid rgba(15,23,42,.08);
  flex-wrap: wrap;
}

.btn, .btn2, .btnTab{
  padding:10px 14px;
  border-radius: 12px;
  cursor:pointer;
  font-weight: 900;
  letter-spacing: .2px;
  transition: transform .12s ease, box-shadow .18s ease, background .18s ease, border-color .18s ease;
  user-select: none;
}

.btn{
  border: 1px solid rgba(0,0,0,.08);
  color: white;
  background: linear-gradient(135deg, var(--brand), var(--brand2));
  box-shadow: 0 10px 22px rgba(100,108,255,.22);
}
.btn:hover{ transform: translateY(-1px); box-shadow: 0 14px 26px rgba(100,108,255,.26); }
.btn:disabled{ opacity:.6; cursor:not-allowed; transform:none; box-shadow:none; }

.btn2{
  border: 1px solid rgba(15,23,42,.18);
  background: rgba(255,255,255,.90);
  color: var(--ink);
  box-shadow: var(--shadow-soft);
}
.btn2:hover{ transform: translateY(-1px); border-color: rgba(15,23,42,.28); }
.btn2:disabled{ opacity:.6; cursor:not-allowed; transform:none; }

.btnTab{
  border: 1px solid rgba(15,23,42,.14);
  background: rgba(255,255,255,.88);
  color: rgba(15,23,42,.72);
  box-shadow: var(--shadow-soft);
}
.btnTab.active{
  color: var(--ink);
  border-color: rgba(100,108,255,.40);
  background: rgba(255,255,255,.98);
}
.btnTab:hover{ transform: translateY(-1px); }

/* =========================
   PAPER (CENTRADO REAL)
   ========================= */
.paper{
  width: 100%;
  max-width: 980px;
  margin: 12px auto 24px auto;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}

/* =========================
   TITLE
   ========================= */
.title{
  text-align:center;
  font-size: clamp(28px, 3.3vw, 38px);
  font-weight: 1000;
  letter-spacing: 3px;
  border-radius: 14px;
  background: linear-gradient(135deg, rgba(100,108,255,.14), rgba(97,218,251,.10));
  border: 1px solid rgba(100,108,255,.25);
  padding: 10px 12px;
  margin-bottom: 12px;
}

.hint{
  margin-top: 10px;
  font-size: 12px;
  color: rgba(15,23,42,.65);
  white-space: pre-wrap;
}

/* =========================
   META GRID
   ========================= */
.meta{
  display:grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap:10px;
  margin-bottom: 12px;
  font-size:14px;
  color: var(--ink);
}
.field{ display:flex; gap:8px; align-items:baseline; min-width: 0; }
.label{ font-weight: 1000; white-space:nowrap; color: var(--ink); }

.inputLine{
  flex:1;
  min-width: 0;
  width: 100%;
  border:none;
  border-bottom: 2px solid rgba(15,23,42,.30);
  outline:none;
  padding: 4px 6px;
  font-size:14px;
  background: transparent;
  color: var(--ink);
}
.inputLine:focus{
  border-bottom-color: rgba(100,108,255,.65);
  box-shadow: 0 6px 0 -4px rgba(100,108,255,.35);
}
.selectLine{
  flex:1;
  min-width: 0;
  width: 100%;
  border: 1px solid rgba(15,23,42,.18);
  border-radius: 12px;
  padding: 8px 10px;
  font-size:14px;
  background: rgba(255,255,255,.9);
  color: var(--ink);
  outline:none;
}
.selectLine:focus{
  border-color: rgba(100,108,255,.55);
  box-shadow: 0 0 0 3px rgba(100,108,255,.18);
}
.grid2{ display:grid; grid-template-columns: 1fr 1fr; gap: 14px; }

/* =========================
   SECTIONS (CHECKLIST)
   ========================= */
.section{
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  overflow: hidden;
  margin-bottom: 12px;
  background: rgba(255,255,255,.55);
}
.sectionTitle{
  background: linear-gradient(135deg, rgba(15,23,42,.92), rgba(15,23,42,.82));
  color:#fff;
  font-weight: 1000;
  padding: 10px 12px;
  letter-spacing: .8px;
  text-transform: uppercase;
  font-size: 13px;
}
.sectionBody{ padding: 10px 12px 12px 12px; }
.chkGridHeader, .chkRow{
  display:grid;
  grid-template-columns: minmax(0, 1fr) 72px 92px;
  align-items:center;
  column-gap: 10px;
}
.chkGridHeader{
  font-size: 12px;
  font-weight: 1000;
  color: rgba(15,23,42,.85);
  padding-bottom: 6px;
}
.chkRow{
  border-top: 1px solid rgba(15,23,42,.12);
  padding: 10px 0;
  font-size: 13px;
}
.chkRow:nth-child(even){ background: rgba(15,23,42,.03); }
.colC, .colN{ display:flex; justify-content:center; }
.colItem{
  padding-right: 10px;
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.n{ font-weight: 1000; }
input[type="radio"]{ transform: scale(1.12); accent-color: var(--brand); cursor: pointer; }

/* Observaciones inline */
.obsInline{
  margin-top: 8px;
  display:flex;
  gap: 8px;
  align-items:center;
  font-size: 12px;
  color: var(--muted);
  min-width: 0;
  flex-wrap: wrap;
}
.obsInline span{ white-space: nowrap; }
.obsInline input{
  flex:1;
  min-width: 0;
  width: 100%;
  border: 1px solid rgba(15,23,42,.18);
  border-radius: 12px;
  padding: 7px 10px;
  background: rgba(255,255,255,.92);
  color: var(--ink);
  outline:none;
}
.obsInline input:focus{
  border-color: rgba(100,108,255,.55);
  box-shadow: 0 0 0 3px rgba(100,108,255,.16);
}
.obsInline input:disabled{
  opacity: .65;
  background: rgba(15,23,42,.04);
  cursor: not-allowed;
}

/* =========================
   FOOTER / CALIFICACIÓN
   ========================= */
.footerGrid{
  display:grid;
  grid-template-columns: minmax(0, 1fr) 260px;
  gap: 14px;
  align-items:start;
  margin-top: 10px;
}
.obsBox, .calBox{
  border: 1px solid rgba(15,23,42,.18);
  border-radius: var(--radius-sm);
  background: rgba(255,255,255,.75);
  box-shadow: var(--shadow-soft);
  padding: 10px 12px;
  min-width: 0;
}
.obsBox .h, .calBox .h{ font-weight: 1000; margin-bottom: 8px; color: var(--ink); }
.obsBox textarea{
  width:100%;
  min-height: 70px;
  border: 1px solid rgba(15,23,42,.18);
  border-radius: 12px;
  padding: 10px 12px;
  resize: vertical;
  font-family: inherit;
  background: rgba(255,255,255,.92);
  color: var(--ink);
  outline:none;
}
.obsBox textarea:focus{
  border-color: rgba(100,108,255,.55);
  box-shadow: 0 0 0 3px rgba(100,108,255,.16);
}
.calLine{
  height: 40px;
  display:flex;
  align-items:center;
  justify-content:flex-end;
  font-weight: 1000;
  letter-spacing: .5px;
  border-radius: 12px;
  padding: 0 10px;
  background: linear-gradient(135deg, rgba(100,108,255,.14), rgba(97,218,251,.10));
  border: 1px solid rgba(100,108,255,.25);
}

/* =========================
   FIRMAS
   ========================= */
.sigWrap{
  display:grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 14px;
}
.sigBox{
  border: 1px solid rgba(15,23,42,.18);
  border-radius: var(--radius-sm);
  background: rgba(255,255,255,.75);
  box-shadow: var(--shadow-soft);
  padding: 10px 12px;
  min-width: 0;
}
.sigHead{
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:10px;
  margin-bottom: 8px;
}
.sigLabel{ font-weight: 1000; font-size: 13px; color: var(--ink); }
.btnSmall{
  padding: 7px 10px;
  border-radius: 12px;
  border: 1px solid rgba(15,23,42,.18);
  background: rgba(255,255,255,.9);
  cursor: pointer;
  font-weight: 1000;
  transition: transform .12s ease, box-shadow .18s ease, border-color .18s ease;
}
.btnSmall:hover{ transform: translateY(-1px); border-color: rgba(15,23,42,.30); box-shadow: var(--shadow-soft); }
.sigCanvas{
  display:block;
  width:100%;
  height:150px;
  border:1px dashed rgba(15,23,42,.28);
  border-radius:12px;
  touch-action:none;
  overscroll-behavior:contain;
  background:#ffffff;
  opacity:1;
  filter:none;
  mix-blend-mode:normal;
  transform:none !important;
  -webkit-transform:none !important;
  will-change:auto !important;
  -webkit-tap-highlight-color: transparent !important;
  -webkit-touch-callout: none !important;
  -webkit-user-select: none !important;
  user-select: none !important;
  outline: none !important;
}
.sigName{
  margin-top: 10px;
  display:flex;
  gap: 8px;
  align-items:baseline;
  font-size: 13px;
  min-width: 0;
}
.sigName input{
  flex:1;
  min-width: 0;
  width: 100%;
  border:none;
  border-bottom: 2px solid rgba(15,23,42,.30);
  outline:none;
  padding: 4px 6px;
  background: transparent;
  color: var(--ink);
}
.sigName input:focus{
  border-bottom-color: rgba(100,108,255,.65);
  box-shadow: 0 6px 0 -4px rgba(100,108,255,.35);
}

/* =========================
   ✅ BITÁCORA
   ========================= */
.bitWrap{
  width: 100%;
  max-width: 1200px;
  margin: 12px auto 24px auto;
  padding: 0 12px;
}
.bitCard{
  background: rgba(255,255,255,.86);
  border: 1px solid rgba(15,23,42,.12);
  border-radius: 16px;
  box-shadow: var(--shadow);
  overflow: hidden;
}
.bitHeader{
  padding: 14px 16px;
  border-bottom: 1px solid rgba(15,23,42,.10);
  background: rgba(248,250,252,.80);
}
.bitHeaderTitle{
  display:flex;
  align-items:center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.bitHeaderTitle h2{
  margin:0;
  font-size: 18px;
  letter-spacing: .3px;
}
.bitFilters{
  display:flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 12px;
  align-items: end;
}
.fCol{ display:flex; flex-direction:column; gap:6px; }
.fLab{
  font-size: 11px;
  font-weight: 1000;
  text-transform: uppercase;
  color: rgba(15,23,42,.62);
  letter-spacing: .5px;
}
.fIn{
  border: 1px solid rgba(15,23,42,.16);
  border-radius: 12px;
  padding: 9px 10px;
  background: rgba(255,255,255,.92);
  outline: none;
  min-width: 200px;
}
.fIn:focus{
  border-color: rgba(100,108,255,.55);
  box-shadow: 0 0 0 3px rgba(100,108,255,.16);
}
.fRow{ display:flex; gap:10px; align-items:end; flex-wrap: wrap; }

.splitView{
  display:grid;
  grid-template-columns: clamp(280px, 33vw, 420px) minmax(0, 1fr);
  gap: 14px;
  padding: 14px;
}
.logCol{
  background: rgba(255,255,255,.92);
  border: 1px solid rgba(15,23,42,.10);
  border-radius: 14px;
  padding: 12px;
  min-width: 0;
  display:flex;
  flex-direction:column;
  overflow: hidden;
}
.logTitle{
  margin: 0 0 10px 0;
  font-size: 12px;
  font-weight: 1000;
  text-transform: uppercase;
  letter-spacing: .5px;
  color: rgba(15,23,42,.62);
}
.logScroll{
  overflow-y:auto;
  padding-right: 6px;
  display:flex;
  flex-direction:column;
  gap: 8px;
  min-height: 200px;
}
.logItem{
  border-radius: 12px;
  border: 1px solid rgba(15,23,42,.12);
  background: #fff;
  padding: 12px;
  cursor:pointer;
  transition: transform .12s ease, box-shadow .18s ease, border-color .18s ease;
  position: relative;
  color: var(--ink);
}
.logItem:hover{
  transform: translateY(-1px);
  box-shadow: var(--shadow-soft);
  border-color: rgba(100,108,255,.35);
}
.logItem.active{
  border-color: rgba(100,108,255,.55);
  background: rgba(239,246,255,.65);
}
.logItem.fail{
  border: 2px solid rgba(220,38,38,.80);
  background: rgba(254,226,226,.35);
}
.logTop{
  display:flex;
  justify-content:space-between;
  gap: 10px;
  align-items:flex-start;
}
.logBadges{
  display:flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items:center;
  min-width: 0;
}
.bBadge{
  display:inline-block;
  padding: 4px 8px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 900;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.logId{
  font-size: 11px;
  color: rgba(15,23,42,.55);
}
.logMid{
  display:flex;
  justify-content:space-between;
  gap: 10px;
  align-items:center;
  margin-top: 10px;
}
.logName{
  font-weight: 1000;
  font-size: 14px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bStatus{
  display:inline-flex;
  align-items:center;
  justify-content:center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 1000;
  text-transform: uppercase;
  min-width: 92px;
}
.logDate{
  margin-top: 6px;
  font-size: 12px;
  color: rgba(15,23,42,.62);
}
.activeBar{
  position:absolute;
  left:0;
  top:0;
  bottom:0;
  width:4px;
  border-radius: 12px 0 0 12px;
}

.detailCol{
  background: rgba(255,255,255,.92);
  border: 1px solid rgba(15,23,42,.10);
  border-radius: 14px;
  padding: 14px;
  min-width: 0;
  overflow: hidden;
}
.detailHead{
  display:flex;
  justify-content:space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(15,23,42,.10);
  margin-bottom: 12px;
}
.detailHead h3{ margin:0; font-size: 18px; }
.detailMeta{
  margin-top: 6px;
  display:flex;
  gap: 10px;
  flex-wrap: wrap;
  color: rgba(15,23,42,.62);
  font-size: 13px;
}
.detailObs{
  background: rgba(255,247,237,.90);
  border: 1px solid rgba(255,237,213,1);
  color: rgba(194,65,12,1);
  padding: 8px 10px;
  border-radius: 12px;
  max-width: 360px;
  font-size: 13px;
  font-weight: 700;
}
.tableWrap{
  overflow:auto;
  border-radius: 12px;
  border: 1px solid rgba(15,23,42,.10);
}

/* ✅ FIRMAS EN BITÁCORA */
.sigRowBit{
  display:grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin: 12px 0 14px 0;
}
.sigCardBit{
  border: 1px solid rgba(15,23,42,.10);
  border-radius: 14px;
  background: rgba(255,255,255,.92);
  padding: 12px;
  box-shadow: var(--shadow-soft);
  min-width: 0;
}
.sigCardTitle{
  font-size: 11px;
  font-weight: 1000;
  text-transform: uppercase;
  letter-spacing: .5px;
  color: rgba(15,23,42,.62);
  margin-bottom: 8px;
}
.sigImgBit{
  width: 100%;
  height: 140px;
  object-fit: contain;
  background: #fff;
  border-radius: 12px;
  border: 1px dashed rgba(15,23,42,.22);
}
.sigEmptyBit{
  height: 140px;
  border-radius: 12px;
  border: 2px dashed rgba(15,23,42,.15);
  background: rgba(248,250,252,.75);
  display:flex;
  align-items:center;
  justify-content:center;
  color: rgba(15,23,42,.55);
  font-weight: 1000;
}
.sigNameBit{
  margin-top: 10px;
  font-weight: 1000;
  color: rgba(15,23,42,.80);
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bTable{
  width: 100%;
  border-collapse: collapse;
  min-width: 720px;
  font-size: 14px;
  background: #fff;
}
.bTh{
  text-align:left;
  padding: 12px 10px;
  font-size: 12px;
  font-weight: 1000;
  color: rgba(15,23,42,.60);
  background: rgba(248,250,252,.90);
  border-bottom: 2px solid rgba(15,23,42,.10);
  position: sticky;
  top: 0;
  z-index: 5;
}
.bTd{
  padding: 12px 10px;
  border-bottom: 1px solid rgba(15,23,42,.08);
  vertical-align: top;
}
.secMini{
  font-size: 10px;
  font-weight: 1000;
  text-transform: uppercase;
  letter-spacing: .5px;
  color: rgba(15,23,42,.55);
  margin-bottom: 2px;
}
.emptyState{
  height: 420px;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  color: rgba(15,23,42,.60);
  border: 2px dashed rgba(15,23,42,.12);
  border-radius: 14px;
}
.emptyState .emoji{ font-size: 42px; margin-bottom: 8px; }


.settingsBackdrop{
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(15,23,42,.52);
  display:flex;
  align-items:center;
  justify-content:center;
  padding: 18px;
}
.settingsModal{
  width: min(920px, 100%);
  max-height: min(88vh, 920px);
  overflow:auto;
  background: rgba(255,255,255,.96);
  border: 1px solid rgba(15,23,42,.16);
  border-radius: 18px;
  box-shadow: 0 30px 100px rgba(15,23,42,.35);
  color: var(--ink);
}
.settingsHead{
  position: sticky;
  top: 0;
  z-index: 2;
  display:flex;
  justify-content:space-between;
  align-items:flex-start;
  gap: 14px;
  padding: 16px 18px;
  border-bottom: 1px solid rgba(15,23,42,.10);
  background: rgba(248,250,252,.96);
}
.settingsHead h2{
  margin: 0;
  font-size: 18px;
  letter-spacing: .3px;
}
.settingsBody{
  padding: 16px 18px 18px;
}
.pinRow{
  display:grid;
  grid-template-columns: minmax(0,1fr) auto;
  gap: 10px;
  align-items:end;
  margin-bottom: 14px;
}
.settingsGrid{
  display:grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.settingsField{
  display:flex;
  flex-direction:column;
  gap: 6px;
  min-width: 0;
}
.settingsLabel{
  font-size: 11px;
  font-weight: 1000;
  letter-spacing: .5px;
  text-transform: uppercase;
  color: rgba(15,23,42,.62);
}
.settingsInput{
  width:100%;
  border: 1px solid rgba(15,23,42,.16);
  border-radius: 12px;
  padding: 10px 12px;
  background: rgba(255,255,255,.95);
  color: var(--ink);
  outline:none;
  font-family: inherit;
}
.settingsInput:focus{
  border-color: rgba(100,108,255,.55);
  box-shadow: 0 0 0 3px rgba(100,108,255,.16);
}
.settingsActions{
  display:flex;
  justify-content:flex-end;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 16px;
}
.settingsError{
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(254,226,226,.8);
  color: #b91c1c;
  border: 1px solid rgba(220,38,38,.20);
  font-weight: 800;
  white-space: pre-wrap;
}
.settingsMsg{
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(220,252,231,.8);
  color: #15803d;
  border: 1px solid rgba(22,163,74,.20);
  font-weight: 800;
  white-space: pre-wrap;
}
@media (max-width: 720px){
  .settingsGrid{ grid-template-columns: 1fr; }
  .pinRow{ grid-template-columns: 1fr; }
}

@media (max-width: 900px){
  .meta{ grid-template-columns: repeat(2, minmax(0,1fr)); }
  .grid2{ grid-template-columns: 1fr; }
  .footerGrid{ grid-template-columns: 1fr; }
  .sigWrap{ grid-template-columns: 1fr; }
  .splitView{ grid-template-columns: 1fr; }
  .logCol{ height: 320px; }
  .fIn{ min-width: 160px; }
  .sigRowBit{ grid-template-columns: 1fr; }
}

@media (max-width: 480px){
  .paper{ padding: 12px; margin: 10px auto 20px; }
  .title{ letter-spacing: 2px; }
  .btn, .btn2, .btnTab{ flex: 1 1 150px; }
  .chkGridHeader, .chkRow{
    grid-template-columns: minmax(0, 1fr) 56px 72px;
    column-gap: 8px;
  }
}

/* Android/WebView: evita capas GPU negras al dibujar en el canvas. */
@media (hover: none) and (pointer: coarse) {
  body {
    background: #f8fafc !important;
  }

  .paper,
  .section,
  .obsBox,
  .calBox,
  .sigBox,
  .sigCanvas {
    -webkit-transform: none !important;
    transform: none !important;
    will-change: auto !important;
  }

  /* En Android/WebView evitamos superficies translúcidas detrás del canvas.
     Esto reduce los flashes grises/negros al comenzar un trazo. */
  .paper,
  .section,
  .obsBox,
  .calBox {
    background: #ffffff !important;
    box-shadow: none !important;
  }

  .topBar {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    background: #f8fafc !important;
    box-shadow: none !important;
  }

  .sigBox {
    box-shadow: none !important;
    background: #ffffff !important;
  }

  .sigCanvas {
    background: #ffffff !important;
    box-shadow: none !important;
  }
}

@media print{
  body{ background: #fff; }
  .topBar, .hint, .bitWrap{ display: none !important; }
  .paper{
    box-shadow: none !important;
    background: #fff !important;
    border: 1px solid #111 !important;
  }
}

/* =========================
   ✅ FIX: texto blanco (theme/dark global)
   ========================= */
:root { color-scheme: light; }

.bitWrap, .bitCard, .logCol, .detailCol, .logItem, .bTable {
  color: var(--ink) !important;
}

/* Inputs y selects (lo más común que sale blanco) */
.fIn, .selectLine, .inputLine, textarea {
  color: var(--ink) !important;
  -webkit-text-fill-color: var(--ink) !important;
}

/* Opciones del select */
.fIn option, .selectLine option {
  color: var(--ink) !important;
  background: #fff !important;
}

/* Tabla y celdas */
.bTable, .bTable * {
  color: var(--ink) !important;
}

/* Placeholders visibles */
.fIn::placeholder, .inputLine::placeholder, textarea::placeholder {
  color: rgba(15,23,42,.45) !important;
  -webkit-text-fill-color: rgba(15,23,42,.45) !important;
}
      `}</style>

      <div className="topBar">
        <button
          className={`btnTab ${view === "checklist" ? "active" : ""}`}
          type="button"
          onClick={iniciarNuevoRegistro}
        >
          + Nuevo Registro
        </button>

        <button
          className={`btnTab ${view === "bitacora" ? "active" : ""}`}
          type="button"
          onClick={() => setView("bitacora")}
        >
          📋 Bitácora
        </button>

        <button
          className={`btnTab ${view === "reportes" ? "active" : ""}`}
          type="button"
          onClick={() => setView("reportes")}
        >
          📊 Reportes
        </button>

        {view === "checklist" && (
          <>
            <button className="btn2" type="button" onClick={marcarTodoCumple} disabled={!defs.length}>
              Marcar todo Cumple
            </button>

            <button className="btn" type="button" onClick={guardar} disabled={!puedeGuardar}>
              {guardando ? "Guardando..." : "Guardar"}
            </button>

            <button className="btn2" type="button" onClick={descargarChecklistPdf} disabled={!defs.length}>
              📄 PDF
            </button>
          </>
        )}

        {view === "bitacora" && (
          <>
            <button className="btn" type="button" onClick={() => loadLog(false)} disabled={logLoading}>
              🔍 Buscar
            </button>

            <button
              className="btn2"
              type="button"
              onClick={() => {
                setBFrom("");
                setBTo("");
                setBTurno("");
                setBEstacionId("");
                setBColaborador("");
                setTimeout(() => loadLog(true), 50);
              }}
              disabled={logLoading}
            >
              Ver Todo
            </button>

            <button className="btn2" type="button" onClick={descargarDetallePdf} disabled={!detail?.header || detailLoading}>
              📄 PDF Detalle
            </button>
          </>
        )}
      </div>

      {view === "checklist" && (
        <div className="paper">
          <div className="hint">
            {loading ? "Cargando catálogos…" : apiError ? "No se pudieron cargar los catálogos. Recarga la página e inténtalo de nuevo." : `${estaciones.length} estaciones · ${defs.length} puntos de evaluación`}
          </div>

          <div className="title">CHECK LIST</div>

          <div className="meta">
            <div className="field">
              <span className="label">ESTACIÓN</span>
              <select className="selectLine" value={estacionId} onChange={(e) => setEstacionId(e.target.value)}>
                {estaciones.map((s) => (
                  <option key={s.EstacionId} value={s.EstacionId}>
                    {s.Nombre}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <span className="label">TURNO</span>
              <select className="selectLine" value={turno} onChange={(e) => setTurno(e.target.value)}>
                <option value="MAT">MAT</option>
                <option value="VES">VES</option>
                <option value="NOC">NOC</option>
              </select>
            </div>

            <div className="field" style={{ gridColumn: "span 2" }}>
              <span className="label">COLABORADOR</span>
              <input className="inputLine" value={colaboradorNombre} onChange={(e) => setColaboradorNombre(e.target.value)} />
            </div>

            <div className="field" style={{ gridColumn: "span 2" }}>
              <span className="label">FECHA</span>
              <input className="inputLine" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
          </div>
          {loading && <div className="hint">Cargando definiciones…</div>}

          {!loading && defs.length === 0 && !apiError && (
            <div className="hint">
              No se cargaron definiciones. Revisa que existan estos endpoints:
              {"\n"}- {api}/api/estaciones
              {"\n"}- {api}/api/checklist-definiciones
            </div>
          )}

          <div className="grid2">
            <div>
              <SectionChecklist
                title="SERVICIO AL CLIENTE"
                defs={servicio}
                items={items}
                setCumple={setCumple}
                setObs={setObs}
                baseNumber={1}
              />

              <SectionChecklist
                title="PRESENTACIÓN"
                defs={presentacion}
                items={items}
                setCumple={setCumple}
                setObs={setObs}
                baseNumber={1}
              />
            </div>

            <div>
              <SectionChecklist
                title="ÁREA DE TRABAJO"
                defs={area}
                items={items}
                setCumple={setCumple}
                setObs={setObs}
                baseNumber={10}
              />

              <div className="footerGrid">
                <div className="obsBox">
                  <div className="h">OBSERVACIONES:</div>
                  <textarea value={obsGenerales} onChange={(e) => setObsGenerales(e.target.value)} />
                </div>

                <div className="calBox">
                  <div className="h">CALIFICACIÓN</div>
                  <div className="calLine">{calificacion}%</div>
                  <div className="hint">({cumpleCount}/{totalItems} cumple)</div>
                </div>
              </div>
            </div>
          </div>

          <div className="sigWrap">
            <div>
              <FirmaCanvas
                ref={supervisorPadRef}
                label="FIRMA SUPERVISOR/ENCARGADO"
                value={supervisorFirmaDataUrl}
                onChangeDataUrl={setSupervisorFirmaDataUrl}
                onSignatureChange={setSupervisorFirmada}
              />
              <div className="sigName">
                <span className="label">NOMBRE</span>
                <input value={supervisorNombre} onChange={(e) => setSupervisorNombre(e.target.value)} />
              </div>
            </div>

            <div>
              <FirmaCanvas
                ref={encargadoPadRef}
                label="FIRMA DEL PROMOTOR"
                value={encargadoFirmaDataUrl}
                onChangeDataUrl={setEncargadoFirmaDataUrl}
                onSignatureChange={setEncargadoFirmada}
              />
              <div className="sigName">
                <span className="label">NOMBRE</span>
                <input value={encargadoNombre} onChange={(e) => setEncargadoNombre(e.target.value)} />
              </div>
            </div>
          </div>

          <div className="hint">
            {!safeStr(supervisorNombre) ? "Falta nombre del supervisor/encargado. " : ""}
            {!safeStr(encargadoNombre) ? "Falta nombre del promotor. " : ""}
            {!supervisorFirmaActual ? "Falta firma del supervisor/encargado. " : ""}
            {!encargadoFirmaActual ? "Falta firma del promotor. " : ""}
          </div>

          <div className="hint">Sistema ARY · Evaluación de promotores</div>
        </div>
      )}

      {view === "bitacora" && (
        <div className="bitWrap">
          <div className="bitCard">
            <div className="bitHeader">
              <div className="bitHeaderTitle">
                <h2>📋 Bitácora de Checklists</h2>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: "rgba(15,23,42,.62)", fontWeight: 900 }}>
                    Últimos 20
                  </span>
                </div>
              </div>

              <div className="bitFilters">
                <div className="fCol">
                  <div className="fLab">Estación</div>
                  <select className="fIn" value={bEstacionId} onChange={(e) => setBEstacionId(e.target.value)}>
                    <option value="">-- Todas --</option>
                    {estaciones.map((s) => (
                      <option key={s.EstacionId} value={String(s.EstacionId)}>
                        {s.Nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="fCol">
                  <div className="fLab">Turno</div>
                  <select className="fIn" value={bTurno} onChange={(e) => setBTurno(e.target.value)}>
                    <option value="">-- Todos --</option>
                    <option value="MAT">MAT</option>
                    <option value="VES">VES</option>
                    <option value="NOC">NOC</option>
                  </select>
                </div>

                <div className="fCol">
                  <div className="fLab">Desde</div>
                  <input className="fIn" type="date" value={bFrom} onChange={(e) => setBFrom(e.target.value)} />
                </div>

                <div className="fCol">
                  <div className="fLab">Hasta</div>
                  <input className="fIn" type="date" value={bTo} onChange={(e) => setBTo(e.target.value)} />
                </div>

                <div className="fCol" style={{ minWidth: 240 }}>
                  <div className="fLab">Colaborador (opcional)</div>
                  <input
                    className="fIn"
                    value={bColaborador}
                    onChange={(e) => setBColaborador(e.target.value)}
                    placeholder="Ej. Juan..."
                  />
                </div>

                <div className="fRow">
                  <button className="btn" type="button" onClick={() => loadLog(false)} disabled={logLoading}>
                    🔍 Buscar
                  </button>

                  <button
                    className="btn2"
                    type="button"
                    onClick={() => {
                      setBFrom("");
                      setBTo("");
                      setBTurno("");
                      setBEstacionId("");
                      setBColaborador("");
                      setTimeout(() => loadLog(true), 50);
                    }}
                    disabled={logLoading}
                  >
                    Ver Todo
                  </button>
                </div>
              </div>

              {logError ? <div className="hint">ERROR BITÁCORA:\n{logError}</div> : null}
            </div>

            <div className="splitView">
              <div className="logCol">
                <div className="logTitle">Últimos 20 Registros</div>

                <div className="logScroll">
                  {logLoading ? (
                    <div className="hint">Cargando registros…</div>
                  ) : log.length === 0 ? (
                    <div className="hint">No se encontraron registros.</div>
                  ) : (
                    log.map((m) => {
                      const active = selectedId === m.id;
                      const fail = !m.ok;
                      const dateLabel = m.dt ? `${fmtDateMX(m.dt)} • ${fmtTime(m.dt)}` : m.fecha || "";

                      return (
                        <div
                          key={m.id}
                          className={`logItem ${active ? "active" : ""} ${fail ? "fail" : ""}`}
                          onClick={() => openDetail(m)}
                        >
                          <div className="logTop">
                            <div className="logBadges">
                              <Badge tone="station">⛽ {m.estacionNombre || "Sin estación"}</Badge>
                              {m.turno ? <Badge tone="turno">🕒 {m.turno}</Badge> : null}
                              {m.calificacion != null ? <Badge tone="tag">⭐ {m.calificacion}%</Badge> : null}
                            </div>
                            <span className="logId">#{m.id}</span>
                          </div>

                          <div className="logMid">
                            <div className="logName">{m.colaborador || "Sin colaborador"}</div>
                            <StatusPill ok={m.ok}>{m.ok ? "CUMPLE" : "NO CUMPLE"}</StatusPill>
                          </div>

                          <div className="logDate">{dateLabel}</div>

                          {active && (
                            <div
                              className="activeBar"
                              style={{ background: m.ok ? UI.colors.primary : UI.colors.danger }}
                            />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="detailCol">
                {detailError ? <div className="hint">ERROR DETALLE:\n{detailError}</div> : null}

                {!selectedId ? (
                  <div className="emptyState">
                    <div className="emoji">👈</div>
                    <div style={{ fontSize: 18, fontWeight: 1000 }}>Selecciona un registro de la lista</div>
                    <div style={{ fontSize: 14, marginTop: 6 }}>Se mostrará el detalle completo aquí.</div>
                  </div>
                ) : detailLoading ? (
                  <div className="hint">Cargando detalle #{selectedId}…</div>
                ) : detail?.header ? (
                  <>
                    <div className="detailHead">
                      <div style={{ minWidth: 0 }}>
                        <h3>Detalle #{detail.header.id}</h3>

                        <div className="detailMeta">
                          <span>📅 {detail.header.dt ? detail.header.dt.toLocaleString() : detail.header.fecha}</span>
                          <span>•</span>
                          <span>⛽ {detail.header.estacionNombre || "Sin estación"}</span>

                          {detail.header.turno ? (
                            <>
                              <span>•</span>
                              <span>🕒 {detail.header.turno}</span>
                            </>
                          ) : null}

                          {detail.header.colaborador ? (
                            <>
                              <span>•</span>
                              <span>👤 {detail.header.colaborador}</span>
                            </>
                          ) : null}

                          {detail.header.calificacion != null ? (
                            <>
                              <span>•</span>
                              <span style={{ fontWeight: 1000, color: UI.colors.primary }}>
                                ⭐ {detail.header.calificacion}%
                              </span>
                            </>
                          ) : null}

                          {detail.header.supervisor ? (
                            <>
                              <span>•</span>
                              <span>🧑‍💼 Sup: {detail.header.supervisor}</span>
                            </>
                          ) : null}

                          {detail.header.encargado ? (
                            <>
                              <span>•</span>
                              <span>🧑‍🔧 Enc: {detail.header.encargado}</span>
                            </>
                          ) : null}

                          <span>•</span>
                          <StatusPill ok={detail.header.ok}>
                            {detail.header.ok ? "CUMPLE" : "NO CUMPLE"}
                          </StatusPill>
                        </div>
                      </div>

                      <div style={{ textAlign: "right" }}>
                        {detail.header.obsGen ? <div className="detailObs">“ {detail.header.obsGen} ”</div> : null}
                        {!detail.header.ok ? (
                          <div className="hint" style={{ marginTop: 8 }}>
                            Fallas detectadas: {detail.failCount}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="sigRowBit">
                      <div className="sigCardBit">
                        <div className="sigCardTitle">FIRMA SUPERVISOR/ENCARGADO</div>
                        {detail.header.supervisorFirmaDataUrl ? (
                          <img className="sigImgBit" src={detail.header.supervisorFirmaDataUrl} alt="Firma Supervisor" />
                        ) : (
                          <div className="sigEmptyBit">Sin firma</div>
                        )}
                        <div className="sigNameBit">{detail.header.supervisor || "—"}</div>
                      </div>

                      <div className="sigCardBit">
                        <div className="sigCardTitle">FIRMA PROMOTOR</div>
                        {detail.header.encargadoFirmaDataUrl ? (
                          <img className="sigImgBit" src={detail.header.encargadoFirmaDataUrl} alt="Firma Encargado" />
                        ) : (
                          <div className="sigEmptyBit">Sin firma</div>
                        )}
                        <div className="sigNameBit">{detail.header.encargado || "—"}</div>
                      </div>
                    </div>

                    <div className="tableWrap">
                      <table className="bTable">
                        <thead>
                          <tr>
                            <th className="bTh" style={{ width: "45%" }}>
                              Ítem de Revisión
                            </th>
                            <th className="bTh" style={{ width: "18%" }}>
                              Estado
                            </th>
                            <th className="bTh">Observaciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.items.map((r, i) => (
                            <tr
                              key={`${r.definicionId}-${i}`}
                              style={{ background: i % 2 === 0 ? "#fff" : "#fcfcfc" }}
                            >
                              <td className="bTd">
                                <div className="secMini">{cleanDisplayFieldName(r.categoria)}</div>
                                <div style={{ fontWeight: 800 }}>{cleanDisplayFieldName(r.itemNombre)}</div>
                              </td>
                              <td className="bTd">
                                <span
                                  style={{
                                    fontWeight: 1000,
                                    fontSize: 12,
                                    color: r.ok ? UI.colors.success : UI.colors.danger,
                                  }}
                                >
                                  {r.ok ? "✅ CUMPLE" : "❌ NO CUMPLE"}
                                </span>
                              </td>
                              <td className="bTd" style={{ color: "rgba(15,23,42,.70)" }}>
                                {r.obs ? (
                                  <span style={{ fontStyle: "italic" }}>{r.obs}</span>
                                ) : (
                                  <span style={{ opacity: 0.35 }}>-</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="hint">No se pudo cargar el detalle.</div>
                )}
              </div>
            </div>
          </div>

          <div className="hint" style={{ textAlign: "center" }}>
            Sistema ARY · Evaluación de promotores
          </div>
        </div>
      )}


      {view === "reportes" && (
        <Reportes
          api={api}
          estaciones={estaciones}
          parseArrayPayload={parseArrayPayload}
        />
      )}

    </>
  );
}
