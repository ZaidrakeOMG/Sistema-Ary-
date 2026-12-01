// public/firma.js
(() => {
  /**
   * createSignaturePad(canvas, options)
   *
   * Requisitos:
   * - El canvas debe tener CSS con: touch-action: none;
   * - Para móviles: listeners con passive:false (ya viene aquí)
   *
   * Devuelve:
   * { clear(), undo(), isBlank(), toDataURL() }
   */
  function createSignaturePad(canvas, {
    minWidth = 1.4,
    maxWidth = 4.2,
    color = '#fff',
    maxUndo = 25
  } = {}) {
    if (!canvas) throw new Error('createSignaturePad: falta canvas');

    const ctx = canvas.getContext('2d', { alpha: true });

    let drawing = false;
    let last = null;
    let lastTime = 0;
    let lastWidth = (minWidth + maxWidth) / 2;

    const undoStack = [];

    // -------- utils
    const lerp = (a, b, t) => a + (b - a) * t;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

    function pointFromEvent(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    function pushUndo() {
      try {
        undoStack.push(canvas.toDataURL('image/png'));
        if (undoStack.length > maxUndo) undoStack.shift();
      } catch {
        // si el canvas está "tainted" por algo externo, ignoramos
      }
    }

    // Rápido check de canvas vacío (alpha == 0 en todo)
    function isBlank() {
      const w = canvas.width, h = canvas.height;
      if (!w || !h) return true;
      const data = ctx.getImageData(0, 0, w, h).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] !== 0) return false;
      }
      return true;
    }

    // Velocidad (px/ms) => ancho: rápido delgado, lento grueso
    function widthByVelocity(v) {
      const vClamped = Math.max(0, Math.min(v, 2.5));
      const t = 1 - (vClamped / 2.5);
      return minWidth + (maxWidth - minWidth) * t;
    }

    // Dibuja un segmento con interpolación para suavizar
    function drawSegment(p0, p1, w0, w1) {
      const d = dist(p0, p1);
      const steps = Math.max(1, Math.floor(d / 2)); // más steps = más suave

      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = lerp(p0.x, p1.x, t);
        const y = lerp(p0.y, p1.y, t);
        const w = lerp(w0, w1, t);

        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(lerp(p0.x, p1.x, (i - 1) / steps), lerp(p0.y, p1.y, (i - 1) / steps));
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }

    // -------- HiDPI: evita “rayas feas” y offset táctil
    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;

      // guardamos lo dibujado (si existe)
      const prev = (canvas.width && canvas.height) ? canvas.toDataURL('image/png') : null;

      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));

      // dibujar en unidades CSS
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = color;

      if (prev) {
        const img = new Image();
        img.onload = () => {
          ctx.clearRect(0, 0, rect.width, rect.height);
          ctx.drawImage(img, 0, 0, rect.width, rect.height);
        };
        img.src = prev;
      }
    }

    // -------- events
    function onDown(e) {
      e.preventDefault();
      drawing = true;

      canvas.setPointerCapture?.(e.pointerId);

      pushUndo();

      last = pointFromEvent(e);
      lastTime = performance.now();
      lastWidth = (minWidth + maxWidth) / 2;

      // “punto” inicial para que pinte desde el primer toque
      ctx.lineWidth = lastWidth;
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(last.x + 0.01, last.y + 0.01);
      ctx.stroke();
    }

    function onMove(e) {
      if (!drawing) return;
      e.preventDefault();

      const now = performance.now();
      const p = pointFromEvent(e);

      const dt = Math.max(1, now - lastTime);
      const d = dist(last, p);
      const v = d / dt; // px/ms

      const targetW = widthByVelocity(v);
      const w = lerp(lastWidth, targetW, 0.25); // suaviza cambios

      drawSegment(last, p, lastWidth, w);

      last = p;
      lastTime = now;
      lastWidth = w;
    }

    function onUp(e) {
      if (!drawing) return;
      e.preventDefault();
      drawing = false;
    }

    // -------- public API
    function clear() {
      pushUndo();
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);
    }

    function undo() {
      const prev = undoStack.pop();
      if (!prev) return;

      const img = new Image();
      img.onload = () => {
        const rect = canvas.getBoundingClientRect();
        ctx.clearRect(0, 0, rect.width, rect.height);
        ctx.drawImage(img, 0, 0, rect.width, rect.height);
      };
      img.src = prev;
    }

    function toDataURL() {
      return canvas.toDataURL('image/png');
    }

    // listeners NO pasivos: evita scroll/zoom al dibujar en móvil
    canvas.addEventListener('pointerdown', onDown, { passive: false });
    canvas.addEventListener('pointermove', onMove, { passive: false });
    canvas.addEventListener('pointerup', onUp, { passive: false });
    canvas.addEventListener('pointercancel', onUp, { passive: false });

    // init + responsive
    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);

    return { clear, undo, isBlank, toDataURL };
  }

  // lo exponemos global
  window.createSignaturePad = createSignaturePad;
})();
