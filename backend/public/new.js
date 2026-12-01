(function () {
  const app = document.getElementById('app');
  if (!app) return;
  const url = new URL(window.location.href);
  const checklist_code = url.searchParams.get('checklist') || '';


  // Mejoras para Android / móviles: viewport correcto, controles táctiles, fotos responsivas y layout sin desbordes.
  function injectAndroidEnhancements() {
    let meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      document.head.appendChild(meta);
    }
    meta.content = 'width=device-width, initial-scale=1, viewport-fit=cover';

    document.documentElement.classList.add('android-ready');

    if (document.getElementById('android-nueva-revision-css')) return;

    const style = document.createElement('style');
    style.id = 'android-nueva-revision-css';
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
      .form-select,
      .control {
        font-size: 16px !important; /* evita zoom automático de Chrome/Android */
      }

      .btn,
      .form-control,
      .form-select,
      .control {
        min-height: 44px;
      }

      button,
      .btn,
      input[type="radio"] + label,
      input[type="file"] {
        touch-action: manipulation;
        -webkit-tap-highlight-color: rgba(13, 110, 253, .18);
      }

      .card,
      .card-body,
      .list-group,
      .list-group-item,
      .row,
      .multi-photo-box {
        max-width: 100%;
      }

      .card-body,
      .list-group-item,
      .section-title,
      .alert,
      .badge,
      label,
      strong {
        overflow-wrap: anywhere;
        word-break: break-word;
      }

      .section-title {
        display: flex;
        align-items: center;
        gap: .65rem;
        flex-wrap: wrap;
      }

      #arrInfo {
        line-height: 1.35;
      }

      .kpi-strip {
        display: grid !important;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: .65rem !important;
      }

      .kpi-strip > div {
        padding: .7rem .75rem;
        border: 1px solid rgba(148, 163, 184, .24);
        border-radius: .85rem;
        min-width: 0;
      }

      .android-item-head {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        flex-wrap: wrap;
        gap: .75rem;
      }

      .android-item-text {
        min-width: 0 !important;
        flex: 1 1 260px;
      }

      .pill-group {
        display: flex;
        flex-wrap: wrap;
        gap: .5rem;
      }

      .pill-group .btn {
        min-width: 106px;
        min-height: 44px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        white-space: normal;
      }

      .multi-photo-box .btn {
        min-height: 40px;
      }

      .photo-preview-grid {
        display: grid !important;
        grid-template-columns: repeat(auto-fill, minmax(82px, 1fr));
        gap: .65rem !important;
      }

      .photo-preview-item {
        position: relative;
        width: 100% !important;
        aspect-ratio: 1 / 1;
      }

      .photo-preview-item img {
        width: 100% !important;
        height: 100% !important;
        object-fit: cover;
        border-radius: 12px;
      }


      .photo-preview-open {
        width: 100%;
        height: 100%;
        padding: 0;
        border: 0;
        background: transparent;
        display: block;
        cursor: zoom-in;
        touch-action: manipulation;
      }

      .photo-preview-open:focus-visible {
        outline: 3px solid rgba(13, 110, 253, .7);
        outline-offset: 3px;
        border-radius: 12px;
      }

      .photo-viewer-overlay {
        position: fixed;
        inset: 0;
        z-index: 2147483000;
        display: none;
        align-items: center;
        justify-content: center;
        padding: max(14px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left));
        background: rgba(2, 6, 23, .92);
      }

      .photo-viewer-overlay.is-open {
        display: flex;
      }

      .photo-viewer-dialog {
        width: min(100%, 960px);
        max-height: 100%;
        display: flex;
        flex-direction: column;
        gap: .75rem;
      }

      .photo-viewer-toolbar {
        display: flex;
        justify-content: flex-end;
      }

      .photo-viewer-close {
        min-height: 44px;
        border-radius: 999px;
        padding: .45rem .95rem;
      }

      .photo-viewer-img {
        width: 100%;
        max-height: calc(100vh - 96px);
        object-fit: contain;
        border-radius: 14px;
        background: rgba(255,255,255,.08);
      }

      body.photo-viewer-locked {
        overflow: hidden !important;
      }

      @media (max-width: 768px) {
        .container,
        .container-fluid {
          padding-left: 10px !important;
          padding-right: 10px !important;
        }

        .card-body {
          padding: 1rem !important;
        }

        .section-title h1 {
          font-size: 1.15rem !important;
          line-height: 1.25;
        }

        .kpi-strip {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        #btnMarcarTodosCumple,
        #btnSubmitRevision {
          width: 100%;
          min-height: 48px;
        }

        .android-actions-right {
          width: 100%;
        }

        .android-item-head {
          display: block;
        }

        .android-item-text {
          margin-right: 0 !important;
          margin-bottom: .75rem;
        }

        .pill-group {
          display: grid !important;
          grid-template-columns: 1fr 1fr;
          width: 100%;
        }

        .pill-group .btn {
          width: 100%;
        }

        .multi-photo-box > .d-flex {
          display: grid !important;
          grid-template-columns: 1fr 1fr;
          align-items: stretch !important;
        }

        .multi-photo-box > .d-flex .btn,
        .multi-photo-box > .d-flex [data-photo-count] {
          width: 100%;
        }

        .multi-photo-box > .d-flex [data-photo-count] {
          grid-column: 1 / -1;
          display: block;
          padding-top: .15rem;
        }

        .list-group-item {
          padding: .9rem .75rem;
        }

        .form-control-sm,
        .form-select-sm,
        .btn-sm {
          font-size: 16px !important;
        }

        .android-submit-row {
          display: grid !important;
          grid-template-columns: 1fr;
          gap: .75rem;
          text-align: center;
        }
      }

      *,
      *::before,
      *::after {
        box-sizing: border-box;
      }

      html,
      body {
        width: 100%;
        max-width: 100%;
        margin: 0;
      }

      img,
      video,
      canvas,
      svg {
        max-width: 100%;
      }

      #app .row {
        max-width: 100%;
      }

      #app [class*="col-"] {
        min-width: 0;
      }

      .android-mobile-page {
        width: 100%;
        max-width: 1080px;
        margin: 0 auto;
        padding: clamp(8px, 2vw, 16px);
      }

      .android-mobile-page .card {
        width: 100%;
        max-width: 100%;
        overflow: hidden;
      }

      .android-item-head {
        width: 100%;
      }

      .android-item-text {
        overflow-wrap: anywhere;
      }

      .photo-preview-item {
        min-width: 0;
        height: auto !important;
      }

      .photo-preview-item img {
        border: 1px solid rgba(255,255,255,.22);
      }

      @media (hover: none) and (pointer: coarse) {
        button,
        .btn,
        input,
        select,
        textarea {
          touch-action: manipulation;
        }

        .btn:active,
        button:active {
          transform: translateY(1px);
        }
      }

      @media (max-width: 768px) {
        body {
          min-width: 0 !important;
        }

        #app {
          padding-left: max(8px, env(safe-area-inset-left));
          padding-right: max(8px, env(safe-area-inset-right));
        }

        .android-mobile-page {
          padding: 8px 0 16px;
        }

        #app > .android-mobile-page > .row,
        #app .row.g-2,
        #app .row.g-3,
        #app .row.g-4 {
          margin-left: 0 !important;
          margin-right: 0 !important;
        }

        #app > .android-mobile-page > .row > [class*="col-"],
        #app .row.g-2 > [class*="col-"],
        #app .row.g-3 > [class*="col-"],
        #app .row.g-4 > [class*="col-"] {
          padding-left: 0 !important;
          padding-right: 0 !important;
        }

        .android-mobile-page .card {
          border-radius: 16px !important;
        }

        .section-title {
          align-items: flex-start;
        }

        .section-title h1 {
          font-size: 1.2rem !important;
          line-height: 1.25;
        }

        .list-group {
          display: flex !important;
          flex-direction: column;
          gap: .75rem;
        }

        .list-group-item {
          border-radius: 14px !important;
          border: 1px solid rgba(148, 163, 184, .24) !important;
          margin: 0 !important;
          box-shadow: 0 8px 22px rgba(15, 23, 42, .06);
        }

        .android-item-head {
          display: flex !important;
          flex-direction: column;
          align-items: stretch !important;
        }

        .android-item-text {
          flex-basis: auto !important;
          width: 100% !important;
          min-width: 0 !important;
        }

        .pill-group {
          display: grid !important;
          grid-template-columns: 1fr 1fr;
          gap: .55rem;
          width: 100%;
        }

        .pill-group .btn {
          min-height: 48px;
          width: 100%;
          border-radius: 12px;
          padding: .65rem .5rem;
        }

        .list-group-item .row.g-2.mt-2 {
          display: flex !important;
          flex-direction: column;
          gap: .65rem;
          margin-left: 0 !important;
          margin-right: 0 !important;
        }

        .list-group-item .row.g-2.mt-2 > [class*="col-"] {
          width: 100% !important;
          padding-left: 0 !important;
          padding-right: 0 !important;
        }

        .form-label {
          margin-bottom: .35rem;
        }

        textarea.control {
          min-height: 88px;
        }

        .multi-photo-box {
          width: 100%;
          padding: .55rem;
          border: 1px dashed rgba(148, 163, 184, .45);
          border-radius: 14px;
        }

        .multi-photo-box > .d-flex {
          display: grid !important;
          grid-template-columns: 1fr 1fr;
          gap: .55rem !important;
        }

        .multi-photo-box > .d-flex .btn {
          min-height: 46px;
          white-space: normal;
        }

        .photo-preview-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          gap: .55rem !important;
        }

        .photo-viewer-dialog {
          width: 100%;
        }

        .photo-viewer-toolbar {
          justify-content: stretch;
        }

        .photo-viewer-close {
          width: 100%;
        }
      }

      @media (max-width: 420px) {
        .kpi-strip,
        .pill-group,
        .multi-photo-box > .d-flex {
          grid-template-columns: 1fr !important;
        }

        .photo-preview-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
      }

      @media (max-width: 380px) {
        .pill-group,
        .multi-photo-box > .d-flex,
        .kpi-strip {
          grid-template-columns: 1fr;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function canProgrammaticallySetFiles() {
    try {
      return typeof DataTransfer !== 'undefined' && new DataTransfer().items;
    } catch (_) {
      return false;
    }
  }

  function ensurePhotoViewer() {
    let viewer = document.getElementById('inlinePhotoViewer');
    if (viewer) return viewer;

    viewer = document.createElement('div');
    viewer.id = 'inlinePhotoViewer';
    viewer.className = 'photo-viewer-overlay';
    viewer.setAttribute('role', 'dialog');
    viewer.setAttribute('aria-modal', 'true');
    viewer.setAttribute('aria-label', 'Vista previa de foto');
    viewer.innerHTML = `
      <div class="photo-viewer-dialog" data-photo-viewer-dialog>
        <div class="photo-viewer-toolbar">
          <button type="button" class="btn btn-light photo-viewer-close" data-photo-viewer-close>
            Cerrar
          </button>
        </div>
        <img class="photo-viewer-img" alt="Vista previa de foto" data-photo-viewer-img>
      </div>
    `;
    document.body.appendChild(viewer);

    const close = () => {
      viewer.classList.remove('is-open');
      document.body.classList.remove('photo-viewer-locked');
      const img = viewer.querySelector('[data-photo-viewer-img]');
      if (img) img.removeAttribute('src');
    };

    const closeButton = viewer.querySelector('[data-photo-viewer-close]');
    if (closeButton) closeButton.addEventListener('click', close);
    viewer.addEventListener('click', (e) => {
      if (e.target === viewer) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && viewer.classList.contains('is-open')) close();
    });

    viewer.closePhotoViewer = close;
    return viewer;
  }

  function openPhotoPreview(src, alt = 'Vista previa de foto') {
    if (!src) return;
    const viewer = ensurePhotoViewer();
    const img = viewer.querySelector('[data-photo-viewer-img]');
    if (!img) return;
    img.src = src;
    img.alt = alt;
    viewer.classList.add('is-open');
    document.body.classList.add('photo-viewer-locked');
    const closeButton = viewer.querySelector('[data-photo-viewer-close]');
    if (closeButton) closeButton.focus({ preventScroll: true });
  }

  injectAndroidEnhancements();

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');

  async function apiJson(u, opts = {}) {
    const controller = new AbortController();
    const timeoutMs = Number(opts.timeoutMs || 30000);
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const r = await fetch(u, { ...opts, signal: opts.signal || controller.signal });
      const ct = r.headers.get('content-type') || '';
      const data = ct.includes('application/json') ? await r.json() : await r.text();
      if (!r.ok) throw new Error((data && data.error) || data || 'Error');
      return data;
    } catch (err) {
      if (err?.name === 'AbortError') throw new Error('El servidor tardó demasiado en responder');
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  const PHOTO_MAX_DIMENSION = 1600;
  const PHOTO_JPEG_QUALITY = 0.78;
  const PHOTO_COMPRESS_FROM_BYTES = 700 * 1024;

  function imageFromFile(file) {
    return new Promise((resolve, reject) => {
      const src = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(src);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(src);
        reject(new Error('No se pudo leer la imagen'));
      };
      img.src = src;
    });
  }

  async function optimizePhotoFile(file) {
    if (!file || !/^image\//i.test(file.type || '')) return file;
    if (/image\/(gif|svg\+xml)/i.test(file.type || '')) return file;
    if (Number(file.size || 0) < PHOTO_COMPRESS_FROM_BYTES) return file;

    try {
      const img = await imageFromFile(file);
      const sourceWidth = Number(img.naturalWidth || img.width || 0);
      const sourceHeight = Number(img.naturalHeight || img.height || 0);
      if (!sourceWidth || !sourceHeight) return file;

      const scale = Math.min(1, PHOTO_MAX_DIMENSION / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return file;

      ctx.drawImage(img, 0, 0, width, height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', PHOTO_JPEG_QUALITY));
      if (!blob || blob.size >= file.size) return file;

      const baseName = String(file.name || 'foto').replace(/\.[^.]+$/, '');
      return new File([blob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: file.lastModified || Date.now()
      });
    } catch (err) {
      console.warn('No se pudo optimizar una foto; se usará la original:', err);
      return file;
    }
  }

  function pill(name, value, label, extraClass = '') {
    const id = `${name}_${String(value).replace(/\s+/g, '_')}`;
    return `
      <input class="btn-check" type="radio" name="${name}" id="${id}" value="${value}" required>
      <label class="btn ${extraClass}" for="${id}">${label}</label>
    `;
  }

  // ✅ Manejo de varias fotos por pregunta:
  // - elegir varias fotos
  // - tomar foto
  // - vista previa
  // - eliminar una foto
  // - cambiar todas las fotos antes de guardar
  function enhancePhotoInputs(form) {
    const fileInputs = form.querySelectorAll('input[type="file"][accept*="image"]');
    const syncers = [];
    form.dataset.photoProcessing = '0';

    fileInputs.forEach((fileInput) => {
      if (fileInput.dataset.photoEnhanced === '1') return;
      fileInput.dataset.photoEnhanced = '1';
      fileInput.multiple = true;
      fileInput.accept = 'image/*';

      let selectedFiles = [];
      let objectUrls = [];

      const originalName = fileInput.name;
      const canSetFiles = canProgrammaticallySetFiles();
      const parent = fileInput.parentNode;

      const box = document.createElement('div');
      box.className = 'multi-photo-box';
      box.innerHTML = `
        <div class="d-flex gap-2 flex-wrap align-items-center mb-2">
          <button type="button" class="btn btn-sm btn-outline-primary" data-photo-pick>
            <i class="bi bi-images"></i> Elegir fotos
          </button>
          <button type="button" class="btn btn-sm btn-outline-primary" data-photo-camera>
            <i class="bi bi-camera"></i> Tomar foto
          </button>
          <button type="button" class="btn btn-sm btn-outline-warning d-none" data-photo-change>
            <i class="bi bi-arrow-repeat"></i> Cambiar
          </button>
          <span class="small muted" data-photo-count>Sin fotos</span>
        </div>
        <div data-photo-preview class="d-flex gap-2 flex-wrap photo-preview-grid"></div>
        <div class="small muted mt-1 ${canSetFiles ? 'd-none' : ''}">
          Nota: este Android permite subir fotos, pero puede conservar solo la última selección si el WebView es antiguo.
        </div>
      `;

      const cameraInput = document.createElement('input');
      cameraInput.type = 'file';
      cameraInput.accept = 'image/*';
      cameraInput.setAttribute('capture', 'environment');
      cameraInput.hidden = true;
      if (!canSetFiles) cameraInput.name = originalName;

      fileInput.classList.add('d-none');
      parent.insertBefore(box, fileInput);
      parent.appendChild(cameraInput);

      const btnPick = box.querySelector('[data-photo-pick]');
      const btnCamera = box.querySelector('[data-photo-camera]');
      const btnChange = box.querySelector('[data-photo-change]');
      const preview = box.querySelector('[data-photo-preview]');
      const count = box.querySelector('[data-photo-count]');

      function syncInput() {
        // Chrome/Android moderno permite DataTransfer; si un WebView viejo no lo soporta,
        // conservamos la selección nativa para no perder fotos al enviar.
        if (!canSetFiles) return false;
        const dt = new DataTransfer();
        selectedFiles.forEach(f => dt.items.add(f));
        fileInput.files = dt.files;
        return true;
      }

      function clearObjectUrls() {
        objectUrls.forEach(u => URL.revokeObjectURL(u));
        objectUrls = [];
      }

      function render() {
        clearObjectUrls();
        preview.innerHTML = '';

        if (!selectedFiles.length) {
          count.textContent = 'Sin fotos';
          btnChange.classList.add('d-none');
          syncInput();
          return;
        }

        count.textContent = `${selectedFiles.length} foto${selectedFiles.length === 1 ? '' : 's'}`;
        btnChange.classList.remove('d-none');

        selectedFiles.forEach((file, idx) => {
          const url = URL.createObjectURL(file);
          objectUrls.push(url);

          const item = document.createElement('div');
          item.className = 'position-relative photo-preview-item';
          item.innerHTML = `
            <button type="button" class="photo-preview-open"
              data-photo-view="${idx}" data-photo-src="${url}" aria-label="Ver foto ${idx + 1}">
              <img src="${url}" alt="Foto ${idx + 1}">
            </button>
            <button type="button" aria-label="Eliminar foto"
              class="btn btn-sm btn-danger position-absolute top-0 end-0"
              style="padding:0;width:24px;height:24px;line-height:20px;border-radius:999px;transform:translate(35%,-35%);"
              data-photo-remove="${idx}">×</button>
          `;
          preview.appendChild(item);
        });

        syncInput();
      }

      async function appendFiles(fileList) {
        const incoming = Array.from(fileList || []).filter(f => /^image\//i.test(f.type || ''));
        if (!incoming.length) return;

        form.dataset.photoProcessing = String(Number(form.dataset.photoProcessing || 0) + 1);
        btnPick.disabled = true;
        btnCamera.disabled = true;
        count.textContent = 'Optimizando fotos...';

        try {
          // DataTransfer permite sustituir las fotos por versiones más ligeras.
          // En WebViews antiguos se conserva el archivo original.
          const prepared = canSetFiles
            ? await Promise.all(incoming.map(optimizePhotoFile))
            : incoming;

          // Evita duplicados accidentales por nombre/tamaño/fecha.
          const seen = new Set(selectedFiles.map(f => `${f.name}|${f.size}|${f.lastModified}`));
          for (const f of prepared) {
            const key = `${f.name}|${f.size}|${f.lastModified}`;
            if (!seen.has(key)) {
              selectedFiles.push(f);
              seen.add(key);
            }
          }
        } finally {
          form.dataset.photoProcessing = String(
            Math.max(0, Number(form.dataset.photoProcessing || 1) - 1)
          );
          btnPick.disabled = false;
          btnCamera.disabled = false;
          render();
        }
      }

      function clearAll() {
        selectedFiles = [];
        fileInput.value = '';
        cameraInput.value = '';
        render();
      }

      btnPick.addEventListener('click', () => fileInput.click());
      btnCamera.addEventListener('click', () => cameraInput.click());
      btnChange.addEventListener('click', () => {
        clearAll();
        fileInput.click();
      });

      fileInput.addEventListener('change', async () => {
        const files = Array.from(fileInput.files || []);
        if (canSetFiles) fileInput.value = ''; // permite elegir nuevamente la misma foto
        await appendFiles(files);
      });

      cameraInput.addEventListener('change', async () => {
        const files = Array.from(cameraInput.files || []);
        if (canSetFiles) cameraInput.value = '';
        await appendFiles(files);
      });

      preview.addEventListener('click', (e) => {
        const removeBtn = e.target.closest('[data-photo-remove]');
        if (removeBtn) {
          const idx = Number(removeBtn.getAttribute('data-photo-remove'));
          if (!Number.isInteger(idx)) return;
          selectedFiles.splice(idx, 1);
          render();
          return;
        }

        const viewBtn = e.target.closest('[data-photo-view]');
        if (viewBtn) {
          e.preventDefault();
          const src = viewBtn.getAttribute('data-photo-src');
          const idx = Number(viewBtn.getAttribute('data-photo-view'));
          openPhotoPreview(src, `Foto ${Number.isInteger(idx) ? idx + 1 : ''}`.trim());
        }
      });

      render();

      // Se sincronizan todos los campos en un solo listener al enviar.
      syncers.push(() => {
        fileInput.name = originalName;
        syncInput();
      });
    });

    form.addEventListener('submit', () => {
      syncers.forEach(sync => sync());
    }, { capture: true });
  }

  // -------- ARRRASTRADOS --------
  function resetArrastradosUI(form) {
    // quitar badges
    form.querySelectorAll('[data-arr-badge]').forEach(b => b.classList.add('d-none'));
    // re-habilitar radios "cumple"
    form.querySelectorAll('[data-arr-item]').forEach(row => {
      const itemId = Number(row.getAttribute('data-arr-item'));
      const yes = form.querySelector(`input[name="ans_${itemId}"][value="1"]`);
      if (yes) yes.disabled = false;
      row.classList.remove('border', 'border-warning');
    });

    const info = document.getElementById('arrInfo');
    if (info) info.classList.add('d-none');
  }

  function applyArrastrados(form, arrRows) {
    resetArrastradosUI(form);

    const info = document.getElementById('arrInfo');
    if (info) {
      if (!arrRows.length) {
        info.classList.add('d-none');
      } else {
        info.classList.remove('d-none');
        info.innerHTML = `<b>Pendientes arrastrados:</b> ${arrRows.length}. (Se marcan y no se permite “Cumple” en esos items.)`;
      }
    }

    for (const r of arrRows) {
      const itemId = Number(r.item_id);
      if (!itemId) continue;

      // badge
      const badge = form.querySelector(`[data-arr-badge="${itemId}"]`);
      if (badge) badge.classList.remove('d-none');

      // bloquear "Cumple" y forzar "No cumple"
      const yes = form.querySelector(`input[name="ans_${itemId}"][value="1"]`);
      const no = form.querySelector(`input[name="ans_${itemId}"][value="0"]`);
      if (no) no.checked = true;
      if (yes) yes.disabled = true;

      // opcional: poner nota si existe
      const obs = form.querySelector(`input[name="obs_${itemId}"]`);
      if (obs && r.note && !obs.value) obs.value = r.note;

      // resaltar fila
      const row = form.querySelector(`[data-arr-item="${itemId}"]`);
      if (row) row.classList.add('border', 'border-warning');
    }
  }

  async function loadArrastrados({ stationId, checklistId, form, recalc }) {
    if (!stationId || !checklistId) return;
    const arr = await apiJson(`/api/pendientes-open?station_id=${encodeURIComponent(stationId)}&checklist_id=${encodeURIComponent(checklistId)}`);
    applyArrastrados(form, Array.isArray(arr) ? arr : []);
    recalc(); // actualizar KPIs
  }

  async function load() {
    const data = await apiJson('/api/new-data?checklist_code=' + encodeURIComponent(checklist_code));
    if (!data.selected) {
      app.innerHTML = `<div class="alert alert-warning">${esc(data.warn || 'No hay checklists')}</div>`;
      return;
    }

    const checklists = data.checklists || [];
    const stations = data.stations || [];
    const employees = data.employees || [];
    const cats = data.cats || [];
    const hoy = data.today || new Date().toISOString().slice(0, 10);

    const codeToId = new Map(checklists.map(cl => [String(cl.code), Number(cl.id)]));

    app.innerHTML = `
      <div class="android-mobile-page">
        <div class="row g-3">
          <div class="col-12 col-xxl-10 mx-auto">
          <div class="card">
            <div class="card-body">
              <div class="section-title">
                <span class="section-dot"></span>
                <h1 class="h4 m-0">Nueva revisión</h1>
              </div>

              <div id="arrInfo" class="alert alert-warning d-none"></div>

              <form method="POST" action="/submit" autocomplete="off" id="formEval" enctype="multipart/form-data">
                <div class="row g-3">

                  <div class="col-md-6">
                    <label class="form-label">Checklist</label>
                    <select name="checklist_code" class="form-select control" id="selChecklist" required>
                      ${checklists.map(cl => `
                        <option value="${esc(cl.code)}" ${cl.code === data.selected.code ? 'selected' : ''}>
                          ${esc(cl.name)} (${esc(cl.code)})
                        </option>
                      `).join('')}
                    </select>
                  </div>

                  <div class="col-md-6">
                    <label class="form-label">Estación</label>
                    <select name="station_id" class="form-select control" id="selStation" required>
                      <option value="">Seleccione...</option>
                      ${stations.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
                    </select>
                  </div>

                  <div class="col-md-6">
                    <label class="form-label">Empleado</label>
                    <input name="employee_name" class="form-control control" placeholder="Ej. Juan Pérez" list="dlEmployees" required>
                    <datalist id="dlEmployees">
                      ${employees.map(e => `<option value="${esc(e.full_name)}"></option>`).join('')}
                    </datalist>
                    <div class="small muted mt-1">Si no existe, se crea automáticamente.</div>
                  </div>

                  <div class="col-md-3">
                    <label class="form-label">Turno</label>
                    <select name="shift" class="form-select control" required>
                      <option value="">Seleccione...</option>
                      <option value="matutino">Matutino</option>
                      <option value="vespertino">Vespertino</option>
                      <option value="nocturno">Nocturno</option>
                      <option value="jg">JG</option>
                    </select>
                  </div>

                  <div class="col-md-3">
                    <label class="form-label">Fecha</label>
                    <input type="date" name="date" class="form-control control" required value="${esc(hoy)}">
                  </div>

                  <div class="col-md-12">
                    <label class="form-label">Observaciones generales (opcional)</label>
                    <textarea name="check_observations" class="form-control control" rows="2"
                      placeholder="Observaciones generales..."></textarea>
                  </div>

                </div>

                <hr class="my-4">

                <div class="d-flex gap-3 flex-wrap mb-3 kpi-strip">
                  <div><div class="muted small">Preguntas</div><div class="fw-bold" id="kpiTotal">—</div></div>
                  <div><div class="muted small">Respondidas</div><div class="fw-bold" id="kpiResp">0</div></div>
                  <div><div class="muted small">Cumple</div><div class="fw-bold" id="kpiOk">0</div></div>
                  <div><div class="muted small">No cumple</div><div class="fw-bold" id="kpiBad">0</div></div>
                </div>

                <div class="d-flex justify-content-end mb-3 android-actions-right">
                  <button type="button" class="btn btn-sm btn-outline-success" id="btnMarcarTodosCumple">
                    <i class="bi bi-check2-all"></i> Marcar todos cumple
                  </button>
                </div>

                ${cats.length === 0 ? `<div class="alert alert-warning">Este checklist no tiene categorías/items.</div>` : ''}

                ${cats.map(cat => `
                  <div class="mb-4">
                    <span class="badge badge-cat">${esc(cat.name)}</span>

                    <div class="list-group mt-2">
                      ${cat.items.map((it, idx) => {
                        const name = `ans_${it.id}`;
                        const obsName = `obs_${it.id}`;
                        const photoName = `photo_${it.id}`;

                        return `
                          <div class="list-group-item" data-arr-item="${esc(it.id)}">
                            <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 android-item-head">
                              <div class="me-3 android-item-text" style="min-width:260px">
                                <div>
                                  <strong>${idx + 1}.</strong> ${esc(it.text)}
                                  <span class="badge text-bg-warning ms-2 d-none" data-arr-badge="${esc(it.id)}">ARRASTRADO</span>
                                </div>
                                
                              </div>

                              <div class="pill-group">
                                ${pill(name, '1', 'Cumple')}
                                ${pill(name, '0', 'No cumple', 'pill-bad')}
                              </div>
                            </div>

                            <div class="row g-2 mt-2">
                              <div class="col-lg-8">
                                <input type="text" class="form-control form-control-sm control"
                                  name="${obsName}" placeholder="Observación (opcional)">
                              </div>
                              <div class="col-lg-4">
                                <input type="file" class="form-control form-control-sm control"
                                  name="${photoName}" accept="image/*">
                              </div>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                `).join('')}

                <div class="d-flex justify-content-between align-items-center mt-4 android-submit-row">
                  <div class="small muted">Verifica que todas las preguntas tengan respuesta.</div>
                  <button class="btn btn-brand px-4" id="btnSubmitRevision" type="submit">Guardar revisión</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
    `;

    const form = document.getElementById('formEval');
    enhancePhotoInputs(form);

    const radios = form.querySelectorAll('input[type="radio"]');
    const totalQuestions = new Set(Array.from(radios).map(r => r.name)).size;
    document.getElementById('kpiTotal').innerText = totalQuestions;

    function recalc() {
      const names = Array.from(new Set(Array.from(radios).map(r => r.name)));
      let answered = 0, ok = 0, bad = 0;
      for (const n of names) {
        const checked = form.querySelector(`input[name="${n}"]:checked`);
        if (checked) {
          answered++;
          if (checked.value === '1') ok++; else bad++;
        }
      }
      document.getElementById('kpiResp').innerText = answered;
      document.getElementById('kpiOk').innerText = ok;
      document.getElementById('kpiBad').innerText = bad;
    }
    radios.forEach(r => r.addEventListener('change', recalc));
    recalc();

    const btnMarcarTodosCumple = document.getElementById('btnMarcarTodosCumple');
    if (btnMarcarTodosCumple) btnMarcarTodosCumple.addEventListener('click', () => {
      const names = Array.from(new Set(Array.from(radios).map(r => r.name)));

      for (const n of names) {
        const yes = form.querySelector(`input[name="${n}"][value="1"]`);
        if (yes && !yes.disabled) {
          yes.checked = true;
        }
      }

      recalc();
    });

    // cambio de checklist => recarga
    document.getElementById('selChecklist').addEventListener('change', (e) => {
      const v = e.target.value;
      const u = new URL(window.location.href);
      u.searchParams.set('checklist', v);
      window.location.href = u.toString();
    });

    // ✅ al seleccionar estación -> cargar arrastrados
    const selStation = document.getElementById('selStation');
    const selChecklist = document.getElementById('selChecklist');

    selStation.addEventListener('change', async () => {
      const stationId = Number(selStation.value || 0);
      const checklistId = codeToId.get(String(selChecklist.value)) || 0;
      if (!stationId || !checklistId) return;

      try {
        await loadArrastrados({ stationId, checklistId, form, recalc });
      } catch (err) {
        // si no existe endpoint, te enteras aquí
        if (window.showToast) showToast('No pude cargar arrastrados: ' + (err.message || err));
      }
    });

    // validar antes de submit y evitar dobles envíos por doble toque en Android
    form.addEventListener('submit', (e) => {
      const names = Array.from(new Set(Array.from(radios).map(r => r.name)));
      const missing = names.filter(n => !form.querySelector(`input[name="${n}"]:checked`));
      const btnSubmit = document.getElementById('btnSubmitRevision');

      if (Number(form.dataset.photoProcessing || 0) > 0) {
        e.preventDefault();
        if (window.showToast) showToast('Espera un momento: todavía se están optimizando las fotos.');
        return;
      }

      if (missing.length) {
        e.preventDefault();
        if (window.showToast) showToast(`Te faltan respuestas (${missing.length}).`);
        const first = form.querySelector(`input[name="${missing[0]}"]`);
        if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.setAttribute('aria-busy', 'true');
        btnSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Guardando revisión...';
      }
    });
  }

  load().catch(err => {
    app.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message || err)}</div>`;
  });
})();
