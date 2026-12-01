(function () {
  const pin = document.getElementById('pin');
  const btnLoad = document.getElementById('btnLoad');
  const btnSave = document.getElementById('btnSave');
  const msg = document.getElementById('msg');
  const settingsArea = document.getElementById('settingsArea');

  const groups = {
    generalFields: ['APP_NAME', 'NODE_ENV', 'HOST', 'PORT', 'LAN_IP', 'PUBLIC_APP_URL'],
    sqlFields: ['SQL_SERVER', 'SQL_PORT', 'SQL_DATABASE', 'SQL_USER', 'SQL_PASSWORD', 'SQL_ENCRYPT', 'SQL_TRUST_CERT'],
    smtpFields: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'],
    emailFields: ['DEFAULT_NOTIFY_EMAILS', 'PENDIENTES_NOTIFY_EMAILS', 'EVALUACIONES_NOTIFY_EMAILS'],
    sslFields: ['SSL_ENABLED', 'SSL_KEY_PATH', 'SSL_CERT_PATH'],
    adminFields: ['ADMIN_SETTINGS_PIN']
  };

  let loadedSettings = [];

  function esc(s) {
    return String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function show(type, text) {
    msg.innerHTML = `<div class="alert alert-${type}">${esc(text)}</div>`;
  }

  function fieldHtml(item) {
    const key = item.key;
    const value = item.value || '';
    const description = item.description || '';
    const isSecret = ['SQL_PASSWORD', 'SMTP_PASS', 'ADMIN_SETTINGS_PIN'].includes(key);
    const isEmails = key.includes('EMAILS');

    if (isEmails) {
      return `
        <div class="mb-3">
          <label class="form-label fw-bold">${esc(key)}</label>
          <textarea class="form-control control setting-input" rows="2" data-key="${esc(key)}">${esc(value)}</textarea>
          <div class="small muted mt-1">${esc(description)}</div>
        </div>
      `;
    }

    return `
      <div class="mb-3">
        <label class="form-label fw-bold">${esc(key)}</label>
        <input type="${isSecret ? 'password' : 'text'}" class="form-control control setting-input" data-key="${esc(key)}" value="${esc(value)}">
        <div class="small muted mt-1">${esc(description)}</div>
      </div>
    `;
  }

  function render(settings) {
    loadedSettings = settings || [];

    for (const [containerId, keys] of Object.entries(groups)) {
      const container = document.getElementById(containerId);
      container.innerHTML = keys
        .map(key => loadedSettings.find(x => x.key === key))
        .filter(Boolean)
        .map(fieldHtml)
        .join('');
    }

    settingsArea.classList.remove('d-none');
    btnSave.disabled = false;
  }

  async function loadSettings() {
    const adminPin = pin.value.trim();

    if (!adminPin) {
      show('warning', 'Ingrese el PIN de administrador.');
      return;
    }

    btnLoad.disabled = true;

    try {
      const r = await fetch('/api/settings', {
        headers: {
          'x-admin-pin': adminPin
        }
      });

      const data = await r.json();

      if (!r.ok) {
        throw new Error(data.error || 'No se pudieron cargar los ajustes');
      }

      render(data.settings || []);
      show('success', 'Ajustes cargados correctamente.');
    } catch (err) {
      show('danger', err.message || err);
    } finally {
      btnLoad.disabled = false;
    }
  }

  async function saveSettings() {
    const adminPin = pin.value.trim();

    if (!adminPin) {
      show('warning', 'Ingrese el PIN de administrador.');
      return;
    }

    const settings = {};

    document.querySelectorAll('.setting-input').forEach(input => {
      settings[input.dataset.key] = input.value;
    });

    btnSave.disabled = true;

    try {
      const r = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-admin-pin': adminPin
        },
        body: JSON.stringify({ settings })
      });

      const data = await r.json();

      if (!r.ok) {
        throw new Error(data.error || 'No se pudieron guardar los ajustes');
      }

      show('success', `${data.message} ${data.restart_required_note || ''}`);
    } catch (err) {
      show('danger', err.message || err);
    } finally {
      btnSave.disabled = false;
    }
  }

  btnLoad.addEventListener('click', loadSettings);
  btnSave.addEventListener('click', saveSettings);
})();