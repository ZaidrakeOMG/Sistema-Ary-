// public/detalle.js
(() => {
  const app = document.getElementById('app');
  if (!app) return;

  function esc(s) {
    return String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  async function api(url) {
    const r = await fetch(url);
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error(data?.error || data || 'Error');
    return data;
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

  let galleryUrls = [];
  let galleryIndex = 0;

  function ensurePhotoModalStyles() {
    if (document.getElementById('detalle-photo-modal-styles')) return;

    const st = document.createElement('style');
    st.id = 'detalle-photo-modal-styles';
    st.textContent = `
      .photo-thumbs{
        display:flex;
        gap:6px;
        flex-wrap:wrap;
        align-items:center;
      }
      .photo-thumb-btn{
        border:0;
        padding:0;
        margin:0;
        background:transparent;
        line-height:0;
        cursor:pointer;
        border-radius:10px;
        position:relative;
      }
      .photo-thumb-btn img{
        height:72px;
        width:72px;
        object-fit:cover;
        border-radius:10px;
        border:1px solid rgba(255,255,255,.22);
        background:rgba(255,255,255,.06);
        transition:transform .12s ease, box-shadow .12s ease;
      }
      .photo-thumb-btn:hover img,
      .photo-thumb-btn:focus img{
        transform:scale(1.04);
        box-shadow:0 0 0 .2rem rgba(13,110,253,.25);
      }
      .photo-modal-overlay{
        position:fixed;
        inset:0;
        z-index:99999;
        background:rgba(0,0,0,.82);
        display:none;
        align-items:center;
        justify-content:center;
        padding:14px;
      }
      .photo-modal-overlay.show{ display:flex; }
      .photo-modal-box{
        width:min(980px,100%);
        max-height:96vh;
        background:#111;
        color:#fff;
        border:1px solid rgba(255,255,255,.18);
        border-radius:16px;
        overflow:hidden;
        box-shadow:0 12px 50px rgba(0,0,0,.6);
      }
      .photo-modal-head{
        display:flex;
        justify-content:space-between;
        align-items:center;
        gap:10px;
        padding:10px 12px;
        border-bottom:1px solid rgba(255,255,255,.14);
      }
      .photo-modal-count{
        font-size:.92rem;
        opacity:.82;
        font-weight:600;
      }
      .photo-modal-close{
        border:1px solid rgba(255,255,255,.22);
        background:rgba(255,255,255,.06);
        color:#fff;
        border-radius:10px;
        padding:.38rem .65rem;
        cursor:pointer;
      }
      .photo-modal-body{
        position:relative;
        min-height:260px;
        display:flex;
        align-items:center;
        justify-content:center;
        background:#050505;
      }
      .photo-modal-img{
        display:block;
        max-width:100%;
        max-height:78vh;
        object-fit:contain;
      }
      .photo-modal-nav{
        position:absolute;
        top:50%;
        transform:translateY(-50%);
        border:1px solid rgba(255,255,255,.22);
        background:rgba(0,0,0,.45);
        color:#fff;
        width:44px;
        height:54px;
        border-radius:12px;
        cursor:pointer;
        display:flex;
        align-items:center;
        justify-content:center;
        font-size:26px;
        line-height:1;
      }
      .photo-modal-nav:hover{ background:rgba(255,255,255,.12); }
      .photo-modal-prev{ left:12px; }
      .photo-modal-next{ right:12px; }
      .photo-modal-nav[disabled]{ display:none; }
      @media (max-width: 640px){
        .photo-thumb-btn img{ height:64px; width:64px; }
        .photo-modal-box{ max-height:94vh; }
        .photo-modal-img{ max-height:74vh; }
        .photo-modal-nav{ width:38px; height:48px; font-size:22px; }
      }
    `;
    document.head.appendChild(st);
  }

  function ensurePhotoModal() {
    ensurePhotoModalStyles();

    let overlay = document.getElementById('detalle_photo_modal');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'detalle_photo_modal';
    overlay.className = 'photo-modal-overlay';
    overlay.innerHTML = `
      <div class="photo-modal-box" role="dialog" aria-modal="true" aria-label="Vista previa de foto">
        <div class="photo-modal-head">
          <div class="photo-modal-count" id="photo_modal_count">Foto</div>
          <button type="button" class="photo-modal-close" data-photo-close>Cerrar</button>
        </div>
        <div class="photo-modal-body">
          <button type="button" class="photo-modal-nav photo-modal-prev" data-photo-prev aria-label="Foto anterior">‹</button>
          <img id="photo_modal_img" class="photo-modal-img" src="" alt="Vista previa">
          <button type="button" class="photo-modal-nav photo-modal-next" data-photo-next aria-label="Foto siguiente">›</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-photo-close]')) closePhotoModal();
      if (e.target.closest('[data-photo-prev]')) showPhoto(galleryIndex - 1);
      if (e.target.closest('[data-photo-next]')) showPhoto(galleryIndex + 1);
    });

    document.addEventListener('keydown', (e) => {
      if (!overlay.classList.contains('show')) return;
      if (e.key === 'Escape') closePhotoModal();
      if (e.key === 'ArrowLeft') showPhoto(galleryIndex - 1);
      if (e.key === 'ArrowRight') showPhoto(galleryIndex + 1);
    });

    return overlay;
  }

  function showPhoto(index) {
    if (!galleryUrls.length) return;

    galleryIndex = Math.max(0, Math.min(Number(index) || 0, galleryUrls.length - 1));

    const img = document.getElementById('photo_modal_img');
    const count = document.getElementById('photo_modal_count');
    const prev = document.querySelector('[data-photo-prev]');
    const next = document.querySelector('[data-photo-next]');

    if (img) img.src = galleryUrls[galleryIndex];
    if (count) count.textContent = `Foto ${galleryIndex + 1} de ${galleryUrls.length}`;
    if (prev) prev.disabled = galleryIndex <= 0;
    if (next) next.disabled = galleryIndex >= galleryUrls.length - 1;
  }

  function openPhotoModal(urls, index = 0) {
    galleryUrls = (Array.isArray(urls) ? urls : [])
      .map(x => String(x || '').trim())
      .filter(Boolean);

    if (!galleryUrls.length) return;

    const overlay = ensurePhotoModal();
    overlay.classList.add('show');
    document.body.style.overflow = 'hidden';
    showPhoto(index);
  }

  function closePhotoModal() {
    const overlay = document.getElementById('detalle_photo_modal');
    if (overlay) overlay.classList.remove('show');
    document.body.style.overflow = '';

    const img = document.getElementById('photo_modal_img');
    if (img) img.src = '';
  }

  function renderPhotoPreviews(it) {
    const urls = getPhotoUrls(it);

    if (!urls.length) {
      return '<span class="muted" style="opacity:.35">-</span>';
    }

    const encoded = esc(encodeURIComponent(JSON.stringify(urls)));

    return `
      <div class="photo-thumbs">
        ${urls.map((u, idx) => `
          <button type="button"
            class="photo-thumb-btn"
            data-photo-preview="1"
            data-photo-urls="${encoded}"
            data-photo-index="${idx}"
            title="Ver foto ${idx + 1} aquí">
            <img src="${esc(u)}" alt="Foto ${idx + 1}" loading="lazy">
          </button>
        `).join('')}
      </div>
    `;
  }

  app.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-photo-preview]');
    if (!btn) return;

    e.preventDefault();

    let urls = [];
    try {
      urls = JSON.parse(decodeURIComponent(btn.getAttribute('data-photo-urls') || '[]'));
    } catch {
      urls = [];
    }

    const index = Number(btn.getAttribute('data-photo-index') || 0);
    openPhotoModal(urls, index);
  });

  const qs = new URLSearchParams(location.search);
  const id = Number(qs.get('id') || 0);

  if (!id) {
    app.innerHTML = `<div class="alert alert-warning">Falta el parámetro <b>id</b> en la URL. Ej: /detalle.html?id=123</div>`;
    return;
  }

  function render(data) {
    const h = data.head;

    app.innerHTML = `
      <div class="card"><div class="card-body">
        <div class="d-flex justify-content-between align-items-start gap-2 flex-wrap">
          <div>
            <h1 class="h4 m-0">Detalle #${esc(h.id)}</h1>
            <div class="small muted mt-1">
              📅 ${esc(String(h.date || '').slice(0,10))} • 🕒 ${esc(h.shift || '')}
              • 🏢 ${esc(h.station_name || '')}
              • 👤 ${esc(h.employee_name || '')}
              • 📋 ${esc(h.checklist_code || '')}
            </div>
          </div>
          <a class="btn btn-sm btn-outline" href="/bitacora.html">Volver</a>
        </div>

        ${h.observations ? `<div class="small muted mt-3"><strong>Obs. general:</strong> ${esc(h.observations)}</div>` : ''}

        <hr class="my-3">

        ${(data.sections || []).length ? (data.sections || []).map(sec => `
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
                    <th>Firma</th>
                  </tr>
                </thead>
                <tbody>
                  ${(sec.items || []).map(it => `
                    <tr>
                      <td>${esc(it.text || '')}</td>
                      <td>
                        ${
                          it.complies === 1 ? '<span class="badge text-bg-success">Cumple</span>' :
                          it.complies === 0 ? '<span class="badge text-bg-danger">No cumple</span>' :
                          '<span class="badge text-bg-secondary">—</span>'
                        }
                      </td>
                      <td class="muted">${it.observation ? esc(it.observation) : '<span style="opacity:.35">-</span>'}</td>
                      <td>${renderPhotoPreviews(it)}</td>
                      <td class="muted">
                        ${
                          it.approved_by || it.approved_signature_url
                            ? `
                              <div class="small">
                                ${it.approved_by ? `✍️ ${esc(it.approved_by)}` : '✍️ (sin nombre)'}
                                ${it.approved_signature_url ? ` • <a target="_blank" rel="noopener" href="${esc(it.approved_signature_url)}">Ver firma</a>` : ''}
                              </div>
                            `
                            : '<span style="opacity:.35">-</span>'
                        }
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `).join('') : `<div class="alert alert-secondary">Sin secciones (¿checklist_id faltante?).</div>`}
      </div></div>
    `;
  }

  (async () => {
    ensurePhotoModalStyles();
    app.innerHTML = `<div class="text-center muted py-5">Cargando...</div>`;
    const data = await api(`/api/checks/${encodeURIComponent(id)}`);
    render(data);
  })().catch(err => {
    console.error(err);
    app.innerHTML = `<div class="alert alert-danger">Error: ${esc(err.message)}</div>`;
  });
})();
