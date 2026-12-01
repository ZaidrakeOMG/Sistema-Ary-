const LOGO_SRC = '/imagenes/Ary%20Logo%20A%20%281%29.png'

const PRODUCTOS = ['MAGNA', 'PREMIUM', 'DIESEL']
const PRODUCTO_LABEL = {
  MAGNA: 'MAGNA',
  PREMIUM: 'PREMIUM',
  DIESEL: 'DIESEL'
}
const ORDEN_ESTACIONES = ['ARY III', 'ARY IV', 'ARY VI', '__SEPARADOR_1__', 'ARY I', 'APACHE', '__SEPARADOR_2__', 'ARY II', 'ARY V']
const VARIACION_MINIMA_CU = 0.005
const VARIACION_MINIMA_INV = 1
const VARIACION_CU_GRANDE = 0.05
const VARIACION_CU_MAXIMA_NORMAL = 1
const VARIACION_INV_GRANDE_LITROS = 5000
const VARIACION_INV_GRANDE_PORCENTAJE = 20

const state = {
  fecha: '',
  registros: [],
  registrosAnterior: [],
  registrosDosDiasAntes: [],
  cargando: false,
  mostrarDetalle: false
}

const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector))

function fechaHoyISO() {
  const fecha = new Date()
  const año = fecha.getFullYear()
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${año}-${mes}-${dia}`
}

function fechaLocal(fechaISO) {
  const [a, m, d] = String(fechaISO || '').slice(0, 10).split('-').map(Number)
  if (!a || !m || !d) {
    const hoy = new Date()
    return new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  }
  return new Date(a, m - 1, d)
}

function fechaMasDiasISO(fechaISO, dias) {
  const fecha = fechaLocal(fechaISO)
  fecha.setDate(fecha.getDate() + Number(dias || 0))
  const año = fecha.getFullYear()
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${año}-${mes}-${dia}`
}

function fechaLarga(fechaISO) {
  const fecha = fechaLocal(fechaISO)
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(fecha)
}

function fechaBonita(fechaISO) {
  if (!fechaISO) return ''
  const meses = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ]
  const partes = String(fechaISO).slice(0, 10).split('-')
  if (partes.length !== 3) return fechaISO
  return `${Number(partes[2])}/${meses[Number(partes[1]) - 1]}/${partes[0]}`
}

function escaparHTML(valor) {
  return String(valor ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
}

function productoKey(nombre) {
  const valor = normalizarTexto(nombre)
  if (valor.includes('MAGNA')) return 'MAGNA'
  if (valor.includes('PREMIUM')) return 'PREMIUM'
  if (valor.includes('DIESEL') || valor.includes('DIESELE') || valor.includes('DISEL')) return 'DIESEL'
  return valor
}

function nombreEstacionCorto(nombre, idEstacion) {
  const id = Number(idEstacion)
  const texto = normalizarTexto(nombre)

  if (texto.includes('APACHE')) return 'APACHE'
  if (id >= 1 && id <= 6) return `ARY ${romano(id)}`
  if (texto.includes('VI')) return 'ARY VI'
  if (texto.includes('V')) return 'ARY V'
  if (texto.includes('IV')) return 'ARY IV'
  if (texto.includes('III')) return 'ARY III'
  if (texto.includes('II')) return 'ARY II'
  if (texto.includes('I')) return 'ARY I'

  return String(nombre || '').trim() || `ESTACIÓN ${id || ''}`.trim()
}

function romano(numero) {
  const mapa = {
    1: 'I',
    2: 'II',
    3: 'III',
    4: 'IV',
    5: 'V',
    6: 'VI'
  }
  return mapa[Number(numero)] || String(numero || '')
}

function claseEstacion(nombre, idEstacion) {
  const id = Number(idEstacion)
  if (id === 1) return 'ary-1'
  if (id === 2) return 'ary-2'
  if (id === 3) return 'ary-3'
  if (id === 4) return 'ary-4'
  if (id === 5) return 'ary-5'
  if (id === 6) return 'ary-6'

  const texto = normalizarTexto(nombre)
  if (texto.includes('APACHE')) return 'apache'
  return 'default'
}

function numberValue(value) {
  if (value === null || value === undefined || value === '') return 0

  let limpio = String(value).trim().replace(/\s+/g, '')
  if (!limpio) return 0

  limpio = limpio.replace(/[^0-9.,-]/g, '')

  const negativo = limpio.startsWith('-')
  limpio = limpio.replace(/-/g, '')

  const tieneComa = limpio.includes(',')
  const tienePunto = limpio.includes('.')

  if (tieneComa && tienePunto) {
    const ultimoPunto = limpio.lastIndexOf('.')
    const ultimaComa = limpio.lastIndexOf(',')

    if (ultimoPunto > ultimaComa) {
      limpio = limpio.replace(/,/g, '')
    } else {
      limpio = limpio.replace(/\./g, '').replace(',', '.')
    }
  } else if (tieneComa && !tienePunto) {
    if (/^\d{1,3}(,\d{3})+$/.test(limpio)) {
      limpio = limpio.replace(/,/g, '')
    } else {
      limpio = limpio.replace(',', '.')
    }
  } else if (tienePunto && !tieneComa) {
    if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) {
      limpio = limpio.replace(/\./g, '')
    }
  }

  if (negativo) limpio = `-${limpio}`

  const n = Number(limpio)
  return Number.isFinite(n) ? n : 0
}

function formatoNumero(n, decimales = 0) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
    useGrouping: true
  }).format(numberValue(n))
}

function litros(n) {
  return formatoNumero(numberValue(n), 0)
}

function litros3(n) {
  return formatoNumero(numberValue(n), 3)
}

function dinero(n, decimales = 2) {
  return `$${formatoNumero(numberValue(n), decimales)}`
}

function costo(n, decimales = 2) {
  return `$${formatoNumero(numberValue(n), decimales)}`
}

function costo2(n) {
  return formatoNumero(numberValue(n), 2)
}

function valorCero(valor) {
  return numberValue(valor) === 0
}

function claseCero(valor) {
  return valorCero(valor) ? 'zero-muted' : ''
}

function obtenerToast() {
  let toast = $('#toast')

  if (!toast) {
    toast = document.createElement('div')
    toast.id = 'toast'
    document.body.appendChild(toast)
  }

  return toast
}

function notify(message) {
  const toast = obtenerToast()
  toast.textContent = message
  toast.classList.add('show')
  clearTimeout(window.__toastCostosTimer)
  window.__toastCostosTimer = setTimeout(() => toast.classList.remove('show'), 2600)
}

async function fetchJson(url, options) {
  const response = await fetch(url, { ...options, signal: options?.signal || AbortSignal.timeout(45000) })

  if (!response.ok) {
    let mensaje = 'No se pudo cargar la información'

    try {
      const error = await response.json()
      mensaje = error.message || error.error || mensaje
    } catch (_) {
      const texto = await response.text()
      mensaje = texto || mensaje
    }

    throw new Error(mensaje)
  }

  return response.json()
}

function normalizarRespuestaLista(respuesta) {
  if (Array.isArray(respuesta)) return respuesta
  if (respuesta && Array.isArray(respuesta.data)) return respuesta.data
  if (respuesta && Array.isArray(respuesta.recordset)) return respuesta.recordset
  if (respuesta && Array.isArray(respuesta.rows)) return respuesta.rows
  return []
}

function crearMenuLateral() {
  if ($('#menuLateralInventarios')) return

  const css = document.createElement('style')
  css.textContent = `
    :root {
      --ary-menu-w-cerrado: 78px;
      --ary-menu-w-abierto: 310px;
      --ary-menu-borde: #dbe5f0;
      --ary-menu-texto: #0f172a;
      --ary-menu-muted: #64748b;
      --ary-menu-azul: #2563eb;
      --ary-menu-cielo: #0ea5e9;
    }

    body {
      padding-left: var(--ary-menu-w-cerrado);
      transition: padding-left .25s ease;
      overflow-x: hidden;
    }

    body.ary-menu-fijo {
      padding-left: var(--ary-menu-w-abierto);
    }

    .ary-sidebar {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 9999;
      width: var(--ary-menu-w-cerrado);
      min-width: var(--ary-menu-w-cerrado);
      height: 100vh;
      background: linear-gradient(180deg, #ffffff 0%, #f8fbff 52%, #eef6ff 100%);
      color: var(--ary-menu-texto);
      box-shadow: 18px 0 45px rgba(15, 23, 42, .18);
      overflow-x: hidden;
      overflow-y: auto;
      transition: width .25s ease, box-shadow .25s ease;
      display: flex;
      flex-direction: column;
      border-right: 1px solid var(--ary-menu-borde);
    }

    .ary-sidebar:hover,
    body.ary-menu-fijo .ary-sidebar {
      width: var(--ary-menu-w-abierto);
      min-width: var(--ary-menu-w-abierto);
      box-shadow: 22px 0 55px rgba(15, 23, 42, .20);
    }

    .ary-sidebar-header {
      min-height: 86px;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 16px 12px;
      border-bottom: 1px solid var(--ary-menu-borde);
      background: rgba(255, 255, 255, .92);
    }

    .ary-sidebar-logo {
      width: 46px;
      height: 46px;
      border-radius: 16px;
      background: linear-gradient(135deg, #fff7ed, #eff6ff);
      display: grid;
      place-items: center;
      flex: 0 0 auto;
      overflow: hidden;
      box-shadow: inset 0 0 0 1px #dbe5f0, 0 10px 22px rgba(15, 23, 42, .10);
    }

    .ary-sidebar-logo img {
      width: 38px;
      height: 38px;
      object-fit: contain;
    }

    .ary-sidebar-brand {
      width: 150px;
      min-width: 0;
      opacity: 0;
      transform: translateX(-8px);
      transition: opacity .2s ease, transform .2s ease;
      white-space: nowrap;
    }

    .ary-sidebar:hover .ary-sidebar-brand,
    body.ary-menu-fijo .ary-sidebar-brand {
      opacity: 1;
      transform: translateX(0);
    }

    .ary-sidebar-brand strong {
      display: block;
      font-size: 15px;
      letter-spacing: .12em;
      color: #0f172a;
    }

    .ary-sidebar-brand span {
      display: block;
      margin-top: 3px;
      font-size: 12px;
      color: var(--ary-menu-muted);
    }

    .ary-sidebar-pin {
      width: 38px;
      height: 38px;
      border: 1px solid #dbe5f0;
      border-radius: 14px;
      background: #ffffff;
      color: #1e3a8a;
      cursor: pointer;
      margin-left: 0;
      display: grid;
      place-items: center;
      opacity: 0;
      transform: scale(.9);
      transition: opacity .2s ease, transform .2s ease, background .2s ease, color .2s ease;
      flex: 0 0 auto;
      box-shadow: 0 8px 18px rgba(15, 23, 42, .08);
    }

    .ary-sidebar:hover .ary-sidebar-pin,
    body.ary-menu-fijo .ary-sidebar-pin {
      opacity: 1;
      transform: scale(1);
    }

    body.ary-menu-fijo .ary-sidebar-pin {
      background: linear-gradient(135deg, var(--ary-menu-azul), var(--ary-menu-cielo));
      color: #ffffff;
      border-color: transparent;
    }

    .ary-sidebar-nav {
      padding: 16px 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1;
    }

    .ary-sidebar-link {
      min-height: 54px;
      border-radius: 18px;
      color: #334155;
      text-decoration: none;
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 0 14px;
      position: relative;
      transition: background .18s ease, color .18s ease, transform .18s ease, box-shadow .18s ease;
      outline: none;
      border: 1px solid transparent;
    }

    .ary-sidebar-link:hover {
      background: #f1f7ff;
      color: #0f172a;
      transform: translateX(2px);
      border-color: #dbeafe;
      box-shadow: 0 10px 22px rgba(15, 23, 42, .07);
    }

    .ary-sidebar-link.active {
      background: linear-gradient(135deg, var(--ary-menu-azul), var(--ary-menu-cielo));
      color: #ffffff;
      box-shadow: 0 14px 30px rgba(37, 99, 235, .30);
      border-color: transparent;
    }

    .ary-sidebar-icon {
      width: 32px;
      height: 32px;
      display: grid;
      place-items: center;
      font-size: 20px;
      flex: 0 0 32px;
      border-radius: 12px;
      background: #eef6ff;
      box-shadow: inset 0 0 0 1px #dbeafe;
    }

    .ary-sidebar-text {
      width: 150px;
      min-width: 0;
      opacity: 0;
      transform: translateX(-8px);
      transition: opacity .2s ease, transform .2s ease;
      white-space: nowrap;
      font-weight: 700;
      font-size: 14px;
    }

    .ary-sidebar:hover .ary-sidebar-text,
    body.ary-menu-fijo .ary-sidebar-text {
      opacity: 1;
      transform: translateX(0);
    }

    .ary-sidebar-badge {
      margin-left: auto;
      width: 74px;
      min-width: 74px;
      text-align: center;
      font-size: 10px;
      color: #1d4ed8;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      padding: 5px 6px;
      border-radius: 999px;
      opacity: 0;
      transition: opacity .2s ease;
      white-space: nowrap;
    }

    .ary-sidebar:hover .ary-sidebar-badge,
    body.ary-menu-fijo .ary-sidebar-badge {
      opacity: 1;
    }

    .ary-sidebar-footer {
      padding: 14px;
      border-top: 1px solid var(--ary-menu-borde);
      color: var(--ary-menu-muted);
      font-size: 12px;
      white-space: nowrap;
      opacity: 0;
      transform: translateX(-8px);
      transition: opacity .2s ease, transform .2s ease;
      background: rgba(255, 255, 255, .86);
    }

    .ary-sidebar:hover .ary-sidebar-footer,
    body.ary-menu-fijo .ary-sidebar-footer {
      opacity: 1;
      transform: translateX(0);
    }

    .ary-mobile-menu-btn {
      position: fixed;
      left: 14px;
      bottom: 14px;
      z-index: 10000;
      width: 52px;
      height: 52px;
      border: 0;
      border-radius: 18px;
      color: #ffffff;
      background: linear-gradient(135deg, var(--ary-menu-azul), var(--ary-menu-cielo));
      box-shadow: 0 14px 34px rgba(37, 99, 235, .32);
      cursor: pointer;
      display: none;
      place-items: center;
      font-size: 25px;
    }

    @media (max-width: 760px) {
      body,
      body.ary-menu-fijo {
        padding-left: 0;
      }

      .ary-sidebar {
        width: 72px;
        transform: translateX(-100%);
      }

      body.ary-menu-mobile .ary-sidebar {
        transform: translateX(0);
        width: var(--ary-menu-w-abierto);
      }

      .ary-mobile-menu-btn {
        display: grid !important;
      }
    }
  `

  document.head.appendChild(css)

  const menu = document.createElement('aside')
  menu.id = 'menuLateralInventarios'
  menu.className = 'ary-sidebar'
  menu.innerHTML = `
    <div class="ary-sidebar-header">
      <div class="ary-sidebar-logo">
        <img src="${LOGO_SRC}" alt="ARY">
      </div>
      <div class="ary-sidebar-brand">
        <strong>ARY</strong>
        <span>Panel de control</span>
      </div>
      <button class="ary-sidebar-pin" type="button" data-menu-pin aria-label="Fijar menú">📌</button>
    </div>
    <nav class="ary-sidebar-nav" aria-label="Menú principal">
      <a class="ary-sidebar-link" href="/index.html" data-menu-link="index.html">
        <span class="ary-sidebar-icon">⛽</span>
        <span class="ary-sidebar-text">Inventarios</span>
      </a>
      <a class="ary-sidebar-link" href="/pipas.html" data-menu-link="pipas.html">
        <span class="ary-sidebar-icon">🚛</span>
        <span class="ary-sidebar-text">Programación de Pipas</span>
      </a>
      <a class="ary-sidebar-link" href="/costos.html" data-menu-link="costos.html">
        <span class="ary-sidebar-icon">💲</span>
        <span class="ary-sidebar-text">Costos Promedio</span>
      </a>
      <a class="ary-sidebar-link" href="/reportes.html" data-proximo="1">
        <span class="ary-sidebar-icon">📊</span>
        <span class="ary-sidebar-text">Reportes</span>
        <span class="ary-sidebar-badge">Próximo</span>
      </a>
      <a class="ary-sidebar-link" href="/ayuda.html" data-proximo="1">
        <span class="ary-sidebar-icon">❔</span>
        <span class="ary-sidebar-text">Ayuda</span>
      </a>
    </nav>
    <div class="ary-sidebar-footer">Inventarios de Combustible</div>
  `

  const mobile = document.createElement('button')
  mobile.className = 'ary-mobile-menu-btn'
  mobile.type = 'button'
  mobile.textContent = '☰'

  document.body.prepend(menu)
  document.body.appendChild(mobile)

  if (localStorage.getItem('aryMenuFijo') === '1') {
    document.body.classList.add('ary-menu-fijo')
  }

  const ruta = (location.pathname.split('/').pop() || 'index.html').toLowerCase()

  $$('.ary-sidebar-link', menu).forEach(link => {
    const href = link.getAttribute('href') || ''
    const archivo = (href.split('/').pop() || 'index.html').toLowerCase()

    if (archivo === ruta || (ruta === '' && archivo === 'index.html')) {
      link.classList.add('active')
    }

    link.addEventListener('click', event => {
      if (!link.dataset.proximo) return
      event.preventDefault()
      notify('Módulo próximamente disponible')
    })
  })

  $('[data-menu-pin]', menu).addEventListener('click', () => {
    document.body.classList.toggle('ary-menu-fijo')
    localStorage.setItem('aryMenuFijo', document.body.classList.contains('ary-menu-fijo') ? '1' : '0')
  })

  mobile.addEventListener('click', () => {
    document.body.classList.toggle('ary-menu-mobile')
  })

  document.addEventListener('click', event => {
    if (!document.body.classList.contains('ary-menu-mobile')) return
    if (event.target.closest('.ary-sidebar') || event.target.closest('.ary-mobile-menu-btn')) return
    document.body.classList.remove('ary-menu-mobile')
  })
}

function inyectarEstilos() {
  if ($('#estilosCostosCompras')) return

  const css = document.createElement('style')
  css.id = 'estilosCostosCompras'
  css.textContent = `
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      font-family: Arial, Helvetica, sans-serif;
      background: linear-gradient(135deg, #eef4ff 0%, #f8fafc 45%, #e8f7ef 100%);
      color: #111827;
      font-weight: 400;
    }

    .costos-app {
      width: min(1460px, calc(100% - 28px));
      margin: 0 auto;
      padding: 18px 0 34px;
    }

    .costos-hero {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      align-items: center;
      background: rgba(255, 255, 255, .9);
      border: 1px solid rgba(148, 163, 184, .35);
      box-shadow: 0 18px 50px rgba(15, 23, 42, .11);
      border-radius: 20px;
      padding: 16px;
      margin-bottom: 14px;
      backdrop-filter: blur(12px);
    }

    .costos-brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .costos-logo-mini {
      width: 78px;
      height: 58px;
      object-fit: contain;
      display: block;
    }

    .costos-eyebrow {
      margin: 0 0 6px;
      font-weight: 800;
      letter-spacing: .12em;
      color: #0f766e;
      font-size: 11px;
      text-transform: uppercase;
    }

    .costos-hero h1 {
      margin: 0;
      font-size: clamp(25px, 3vw, 38px);
      line-height: 1;
      color: #0f172a;
      font-weight: 900;
    }

    .costos-subtitle {
      margin: 8px 0 0;
      color: #64748b;
      font-weight: 600;
      font-size: 13px;
    }

    .costos-actions {
      display: grid;
      grid-template-columns: repeat(4, minmax(120px, 1fr));
      gap: 10px;
      align-items: end;
      min-width: min(780px, 100%);
    }

    .costos-actions label {
      display: grid;
      gap: 5px;
      font-size: 11px;
      color: #475569;
      text-transform: uppercase;
      font-weight: 900;
      letter-spacing: .04em;
    }

    .costos-actions input,
    .costos-btn {
      font: inherit;
    }

    .costos-actions input {
      border: 1px solid #cbd5e1;
      background: #fff;
      border-radius: 12px;
      padding: 10px 12px;
      outline: none;
      color: #0f172a;
      width: 100%;
      font-weight: 800;
    }

    .costos-actions input:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 4px rgba(37, 99, 235, .12);
    }

    .costos-btn {
      border: none;
      border-radius: 12px;
      padding: 11px 15px;
      cursor: pointer;
      background: #0f172a;
      color: #fff;
      box-shadow: 0 12px 22px rgba(15, 23, 42, .18);
      font-weight: 900;
      transition: transform .18s ease, box-shadow .18s ease;
      white-space: nowrap;
    }

    .costos-btn:hover {
      transform: translateY(-1px);
      box-shadow: 0 16px 28px rgba(15, 23, 42, .20);
    }

    .costos-btn.azul {
      background: linear-gradient(135deg, #2563eb, #0ea5e9);
    }

    .costos-btn.verde {
      background: linear-gradient(135deg, #16a34a, #22c55e);
    }

    .costos-btn.gris {
      background: linear-gradient(135deg, #64748b, #334155);
    }

    .costos-btn.morado {
      background: linear-gradient(135deg, #7e22ce, #a855f7);
    }

    .reporte-card {
      background: #ffffff;
      border: 1px solid #d7dde7;
      border-radius: 18px;
      box-shadow: 0 18px 50px rgba(15, 23, 42, .10);
      padding: 16px;
      margin-bottom: 18px;
      overflow: hidden;
    }

    .reporte-scroll {
      width: 100%;
      overflow-x: auto;
    }

    .reporte-costo {
      width: 100%;
      min-width: 820px;
      max-width: 980px;
      margin: 0 auto;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
    }

    .reporte-header {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2px solid #000000;
      border-bottom: 0;
      min-height: 78px;
      padding: 0 18px;
    }

    .reporte-logo {
      position: absolute;
      left: 18px;
      top: 50%;
      transform: translateY(-50%);
      display: flex;
      align-items: center;
      justify-content: center;
      width: 228px;
      height: 62px;
    }

    .reporte-logo img {
      width: 228px;
      max-width: 100%;
      height: 62px;
      object-fit: contain;
    }

    .reporte-titulo {
      width: 100%;
      text-align: center;
      font-family: Georgia, 'Times New Roman', serif;
      color: #000000;
      line-height: 1.25;
      padding: 8px 240px 8px 240px;
      box-sizing: border-box;
    }

    .reporte-titulo h2 {
      margin: 0 0 6px;
      font-size: 20px;
      font-weight: 500;
      text-transform: uppercase;
    }

    .reporte-titulo p {
      margin: 0;
      font-size: 19px;
    }

    .captura-tabla {
      position: fixed;
      left: -10000px;
      top: 0;
      width: 1120px;
      padding: 0;
      margin: 0;
      background: #ffffff;
      z-index: -1;
    }

    .captura-tabla .reporte-costo {
      width: 1120px;
      max-width: none;
      min-width: 1120px;
      margin: 0;
      background: #ffffff;
    }

    .captura-tabla .reporte-header {
      min-height: 88px;
      padding: 0 16px;
    }

    .captura-tabla .reporte-logo {
      left: 16px;
      width: 220px;
      height: 64px;
    }

    .captura-tabla .reporte-logo img {
      width: 220px;
      height: 64px;
      object-fit: contain;
    }

    .captura-tabla .reporte-titulo {
      padding: 8px 230px 8px 230px;
    }

    .captura-tabla .reporte-titulo h2 {
      font-size: 24px;
      margin-bottom: 8px;
    }

    .captura-tabla .reporte-titulo p {
      font-size: 21px;
    }

    .captura-tabla .tabla-imagen {
      font-size: 15px;
    }

    .captura-tabla .tabla-imagen th,
    .captura-tabla .tabla-imagen td {
      height: 40px;
      padding: 4px 8px;
    }

    .captura-tabla .tabla-imagen .valor-principal {
      font-size: 15px;
    }

    .captura-tabla .tabla-imagen .mini-variacion {
      font-size: 12px;
      margin-top: 3px;
    }

    .tabla-imagen {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 2px solid #000000;
      font-size: 14px;
      background: #ffffff;
    }

    .tabla-imagen th,
    .tabla-imagen td {
      border: 2px solid #000000;
      padding: 3px 6px;
      height: 34px;
      line-height: 1.12;
      color: #000000;
      text-align: center;
      vertical-align: middle;
      font-weight: 400;
      white-space: nowrap;
    }

    .tabla-imagen thead th {
      font-weight: 700;
      text-transform: uppercase;
    }

    .tabla-imagen .th-estacion {
      width: 90px;
      background: #ffffff;
    }

    .tabla-imagen .th-producto {
      color: #000000;
      font-weight: 800;
    }

    .tabla-imagen .th-magna {
      background: #00e676;
    }

    .tabla-imagen .th-premium {
      background: #ff7f83;
    }

    .tabla-imagen .th-diesel {
      background: #9a9a9a;
      color: #ffffff;
    }

    .tabla-imagen .th-sub {
      background: #ffffff;
      font-size: 13px;
      font-weight: 700;
    }

    .tabla-imagen .td-estacion {
      text-align: center;
      font-size: 13px;
      font-weight: 400;
      width: 90px;
    }

    .tabla-imagen .td-money {
      text-align: right;
      padding-right: 9px;
      font-variant-numeric: tabular-nums;
    }

    .tabla-imagen .td-litros {
      text-align: right;
      padding-right: 10px;
      font-variant-numeric: tabular-nums;
    }

    .tabla-imagen .td-con-mini {
      padding-top: 3px;
      padding-bottom: 3px;
      vertical-align: middle;
    }

    .tabla-imagen .valor-principal {
      display: block;
      font-size: 14px;
      line-height: 1.05;
    }

    .tabla-imagen .mini-variacion {
      display: block;
      margin-top: 2px;
      font-size: 10px;
      line-height: 1.05;
      font-weight: 700;
      color: #3f3f46;
      letter-spacing: -.02em;
      white-space: nowrap;
    }

    .tabla-imagen .mini-variacion.subio {
      color: #14532d;
    }

    .tabla-imagen .mini-variacion.bajo {
      color: #7f1d1d;
    }

    .tabla-imagen .td-empty {
      background: #ffffff;
      color: transparent;
    }

    .tabla-imagen .fila-separador td {
      height: 20px;
      background: #ffffff;
    }

    .tabla-imagen .cambio-grande {
      background: #fff86a !important;
    }

    .tabla-imagen .seccion-gris {
      background: #c9c7c7 !important;
    }

    .tabla-imagen .variacion-label {
      text-align: left;
      padding-left: 10px;
      font-size: 13px;
    }

    .tabla-imagen .variacion-valor {
      text-align: right;
      padding-right: 9px;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }

    .tabla-imagen .sin-borde-top td,
    .tabla-imagen .sin-borde-top th {
      border-top-width: 0;
    }

    .mensaje-reporte {
      padding: 14px;
      text-align: center;
      color: #64748b;
      font-weight: 800;
      border: 1px dashed #cbd5e1;
      border-radius: 12px;
      margin-top: 12px;
    }

    .detalle-panel {
      display: none;
      margin-top: 18px;
    }

    .detalle-panel.visible {
      display: block;
    }


    .station-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 18px;
    }

    .station-card {
      background: rgba(255, 255, 255, .94);
      border: 1px solid rgba(148, 163, 184, .35);
      border-radius: 20px;
      box-shadow: 0 16px 45px rgba(15, 23, 42, .10);
      overflow: hidden;
    }

    .station-title {
      padding: 13px 16px;
      background: linear-gradient(135deg, #0f2a0f, #8a5f1e);
      color: #fff;
      font-size: 17px;
      font-weight: 900;
      letter-spacing: .02em;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .station-title small {
      font-size: 11px;
      opacity: .9;
      font-weight: 800;
      letter-spacing: 0;
      white-space: nowrap;
    }

    .station-title.ary-1 {
      background: linear-gradient(135deg, #159644, #22c55e);
    }

    .station-title.ary-2 {
      background: linear-gradient(135deg, #991b1b, #ef4444);
    }

    .station-title.ary-3 {
      background: linear-gradient(135deg, #7e22ce, #c084fc);
    }

    .station-title.ary-4 {
      background: linear-gradient(135deg, #c2410c, #fb923c);
    }

    .station-title.ary-5 {
      background: linear-gradient(135deg, #1d4ed8, #60a5fa);
    }

    .station-title.ary-6 {
      background: linear-gradient(135deg, #ca8a04, #fde047);
      color: #1f2937;
    }

    .station-title.apache {
      background: linear-gradient(135deg, #701a35, #be123c);
    }

    .station-body {
      padding: 14px;
      display: grid;
      gap: 14px;
    }

    .table-title {
      margin: 0 0 9px;
      color: #0f172a;
      font-size: 16px;
      font-weight: 900;
    }

    .table-wrap {
      width: 100%;
      overflow-x: auto;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    .costos-table {
      min-width: 980px;
    }

    .costos-table th {
      background: #f8fafc;
      color: #475569;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: .04em;
      padding: 10px 7px;
      border-bottom: 1px solid #e2e8f0;
      text-align: center;
      font-weight: 900;
      white-space: nowrap;
    }

    .costos-table td {
      padding: 9px 7px;
      border-bottom: 1px solid #edf2f7;
      vertical-align: middle;
      color: #0f172a;
      font-size: 13px;
      text-align: center;
      font-weight: 800;
      white-space: nowrap;
    }

    .producto-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 999px;
      color: #ffffff;
      min-width: 84px;
      padding: 7px 10px;
      font-size: 12px;
      font-weight: 900;
      background: linear-gradient(135deg, #64748b, #334155);
    }

    .producto-chip.MAGNA {
      background: linear-gradient(135deg, #16a34a, #15803d);
    }

    .producto-chip.PREMIUM {
      background: linear-gradient(135deg, #dc2626, #991b1b);
    }

    .producto-chip.DIESEL {
      background: linear-gradient(135deg, #111827, #475569);
    }

    .valor-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 104px;
      border-radius: 12px;
      padding: 7px 8px;
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
      font-weight: 900;
    }

    .valor-pill.azul {
      background: #eff6ff;
      color: #1d4ed8;
      border-color: #bfdbfe;
    }

    .valor-pill.naranja {
      background: #fff7ed;
      color: #c2410c;
      border-color: #fed7aa;
    }

    .valor-pill.rojo {
      background: #fef2f2;
      color: #b91c1c;
      border-color: #fecaca;
    }

    .valor-pill.gris {
      background: #f1f5f9;
      color: #475569;
      border-color: #cbd5e1;
    }

    .zero-muted {
      background: #e5e7eb !important;
      color: #9ca3af !important;
      border-color: #d1d5db !important;
    }

    .empty-state {
      padding: 24px;
      color: #64748b;
      font-weight: 800;
      text-align: center;
      background: rgba(255, 255, 255, .9);
      border: 1px solid rgba(148, 163, 184, .35);
      border-radius: 20px;
      box-shadow: 0 16px 45px rgba(15, 23, 42, .10);
    }

    #toast {
      position: fixed;
      right: 18px;
      bottom: 18px;
      background: #0f172a;
      color: #fff;
      padding: 14px 16px;
      border-radius: 16px;
      opacity: 0;
      transform: translateY(12px);
      pointer-events: none;
      transition: .25s ease;
      box-shadow: 0 16px 40px rgba(15, 23, 42, .25);
      font-weight: 800;
      z-index: 20000;
    }

    #toast.show {
      opacity: 1;
      transform: translateY(0);
    }

    @media print {
      body {
        background: #ffffff;
        padding-left: 0 !important;
      }

      .ary-sidebar,
      .ary-mobile-menu-btn,
      .costos-hero,
      .detalle-panel,
      #toast {
        display: none !important;
      }

      .costos-app {
        width: 100%;
        padding: 0;
      }

      .reporte-card {
        box-shadow: none;
        border: 0;
        padding: 0;
        margin: 0;
      }

      .reporte-costo {
        max-width: none;
        min-width: 0;
      }
    }

    @media (max-width: 1100px) {
      .costos-resumen {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .costos-actions {
        grid-template-columns: repeat(2, minmax(120px, 1fr));
      }
    }

    @media (max-width: 760px) {
      .costos-app {
        width: min(100% - 20px, 1500px);
        padding: 14px 0 86px;
      }

      .costos-hero {
        align-items: flex-start;
        flex-direction: column;
      }

      .costos-brand {
        align-items: flex-start;
      }

      .costos-logo-mini {
        width: 72px;
        height: 54px;
      }

      .costos-resumen,
      .costos-actions {
        grid-template-columns: 1fr;
      }

      .reporte-card {
        padding: 10px;
      }
    }
  `

  document.head.appendChild(css)
}

function crearLayout() {
  document.title = 'Costos Promedio'

  document.body.innerHTML = `
    <div class="costos-app" id="costosApp">
      <header class="costos-hero">
        <div class="costos-brand">
          <img class="costos-logo-mini" src="${LOGO_SRC}" alt="Logo ARY">
          <div>
            <p class="costos-eyebrow">Grupo ARY Gasolineras</p>
            <h1>Costos Promedio</h1>
            <p class="costos-subtitle">Vista principal con CU e inventario final del día anterior</p>
          </div>
        </div>
        <div class="costos-actions">
          <label>Fecha
            <input type="date" id="fechaCosto">
          </label>
          <button class="costos-btn azul" id="btnCargarCostos" type="button">Cargar fecha</button>
          <button class="costos-btn morado" id="btnToggleDetalle" type="button">Mostrar tablas</button>
          <button class="costos-btn verde" id="btnExportarExcel" type="button">Exportar Excel</button>
          <button class="costos-btn gris" id="btnCopiarImagen" type="button">Copiar imagen WhatsApp</button>
        </div>
      </header>

      <section class="reporte-card">
        <div id="reportePrincipal"></div>
      </section>

      <section class="detalle-panel" id="detallePanel">
        <main class="station-grid" id="contenedorCostos"></main>
      </section>
    </div>
    <div id="toast"></div>
  `

  $('#fechaCosto').value = state.fecha
}

function agruparPorEstacion(registros) {
  const mapa = new Map()

  registros.forEach(row => {
    const key = `${row.id_estacion}|${row.estacion}`

    if (!mapa.has(key)) {
      mapa.set(key, {
        id_estacion: row.id_estacion,
        estacion: row.estacion,
        clase: claseEstacion(row.estacion, row.id_estacion),
        productos: []
      })
    }

    mapa.get(key).productos.push(row)
  })

  return Array.from(mapa.values()).sort((a, b) => Number(a.id_estacion) - Number(b.id_estacion))
}

function crearIndice(registros) {
  const mapa = new Map()

  registros.forEach(row => {
    const estacion = nombreEstacionCorto(row.estacion, row.id_estacion)
    const producto = productoKey(row.producto)
    const key = `${estacion}|${producto}`
    mapa.set(key, row)
  })

  return mapa
}

function obtenerFila(indice, estacion, producto) {
  return indice.get(`${estacion}|${producto}`) || null
}

function estacionesVisibles() {
  const nombres = new Set()

  state.registros.forEach(row => nombres.add(nombreEstacionCorto(row.estacion, row.id_estacion)))
  state.registrosAnterior.forEach(row => nombres.add(nombreEstacionCorto(row.estacion, row.id_estacion)))
  state.registrosDosDiasAntes.forEach(row => nombres.add(nombreEstacionCorto(row.estacion, row.id_estacion)))

  const fijas = ORDEN_ESTACIONES.filter(nombre => nombre.startsWith('ARY') || nombre === 'APACHE')
  const extras = Array.from(nombres).filter(nombre => !fijas.includes(nombre)).sort((a, b) => a.localeCompare(b, 'es'))

  return ORDEN_ESTACIONES.concat(extras)
}

function diferenciaCu(rowActual, rowAnterior) {
  if (!rowActual || !rowAnterior) return 0
  return numberValue(rowActual.precio_unitario) - numberValue(rowAnterior.precio_unitario)
}

function diferenciaInventario(rowAnterior, rowDosDiasAntes) {
  if (!rowAnterior || !rowDosDiasAntes) return 0
  return numberValue(rowAnterior.inventario_final) - numberValue(rowDosDiasAntes.inventario_final)
}

function cambioCuGrande(delta) {
  return Math.abs(numberValue(delta)) >= VARIACION_CU_GRANDE
}

function variacionCuValida(delta) {
  const valor = Math.abs(numberValue(delta))
  return valor >= VARIACION_MINIMA_CU && valor < VARIACION_CU_MAXIMA_NORMAL
}

function cambioInvGrande(delta, base) {
  const diferencia = Math.abs(numberValue(delta))
  const baseAbs = Math.abs(numberValue(base))
  const porcentaje = baseAbs > 0 ? (diferencia / baseAbs) * 100 : 0
  return diferencia >= VARIACION_INV_GRANDE_LITROS || porcentaje >= VARIACION_INV_GRANDE_PORCENTAJE
}

function miniVariacion(tipo, delta, importante) {
  const valor = numberValue(delta)
  const minimo = tipo === 'CU' ? VARIACION_MINIMA_CU : VARIACION_MINIMA_INV

  if (Math.abs(valor) < minimo) return ''
  if (tipo === 'CU' && Math.abs(valor) >= VARIACION_CU_MAXIMA_NORMAL) return ''

  const accion = valor > 0 ? 'aumentó' : 'disminuyó'
  const direccion = valor > 0 ? 'subio' : 'bajo'
  const marca = importante ? ' cambio-mini-grande' : ''

  if (tipo === 'CU') {
    return `<span class="mini-variacion ${direccion}${marca}">${accion} ${valor < 0 ? '-$ ' : '$ '}${formatoNumero(Math.abs(valor), 2)}</span>`
  }

  return `<span class="mini-variacion ${direccion}${marca}">${accion} ${valor < 0 ? '-' : ''}${litros(Math.abs(valor))}</span>`
}

function celdaReporteCU(rowActual, rowAnterior) {
  if (!rowActual || valorCero(rowActual.precio_unitario)) {
    return '<td class="td-empty">&nbsp;</td>'
  }

  const delta = diferenciaCu(rowActual, rowAnterior)
  const mostrarVariacion = rowAnterior && variacionCuValida(delta)
  const grande = mostrarVariacion && cambioCuGrande(delta)
  const clase = grande ? ' cambio-grande' : ''
  const variacion = mostrarVariacion ? miniVariacion('CU', delta, grande) : ''

  return `<td class="td-money td-con-mini${clase}"><span class="valor-principal">${costo(rowActual.precio_unitario, 2).replace('$', '$ ')}</span>${variacion}</td>`
}

function celdaReporteInventario(rowAnterior, rowDosDiasAntes) {
  if (!rowAnterior || valorCero(rowAnterior.inventario_final)) {
    return '<td class="td-empty">&nbsp;</td>'
  }

  const delta = diferenciaInventario(rowAnterior, rowDosDiasAntes)
  const grande = cambioInvGrande(delta, rowDosDiasAntes ? rowDosDiasAntes.inventario_final : 0)
  const clase = grande ? ' cambio-grande' : ''
  const variacion = rowDosDiasAntes ? miniVariacion('INV', delta, grande) : ''

  return `<td class="td-litros td-con-mini${clase}"><span class="valor-principal">${litros(rowAnterior.inventario_final)}</span>${variacion}</td>`
}

function hayCambioProducto(estacion, producto, actual, anterior, dosAntes) {
  const rowActual = obtenerFila(actual, estacion, producto)
  const rowAnterior = obtenerFila(anterior, estacion, producto)
  const rowDosAntes = obtenerFila(dosAntes, estacion, producto)
  const deltaCu = diferenciaCu(rowActual, rowAnterior)
  const deltaInv = diferenciaInventario(rowAnterior, rowDosAntes)
  return variacionCuValida(deltaCu) || Math.abs(deltaInv) >= VARIACION_MINIMA_INV
}

function textoCambio(tipo, delta, importante) {
  const valor = numberValue(delta)
  const accion = valor > 0 ? 'aumentó' : 'disminuyó'
  const clase = importante ? ' cambio-grande' : ''

  if (tipo === 'CU') {
    return {
      label: `CU ${accion}`,
      value: `${valor < 0 ? '-' : ''}$ ${formatoNumero(Math.abs(valor), 2)}`,
      clase
    }
  }

  return {
    label: `INV ${accion}`,
    value: `${valor < 0 ? '-' : ''}${litros(Math.abs(valor))}`,
    clase
  }
}

function celdaVariacion(estacion, producto, actual, anterior, dosAntes) {
  const rowActual = obtenerFila(actual, estacion, producto)
  const rowAnterior = obtenerFila(anterior, estacion, producto)
  const rowDosAntes = obtenerFila(dosAntes, estacion, producto)
  const deltaCu = diferenciaCu(rowActual, rowAnterior)
  const deltaInv = diferenciaInventario(rowAnterior, rowDosAntes)
  const cambios = []

  if (variacionCuValida(deltaCu)) {
    cambios.push(textoCambio('CU', deltaCu, cambioCuGrande(deltaCu)))
  }

  if (Math.abs(deltaInv) >= VARIACION_MINIMA_INV) {
    cambios.push(textoCambio('INV', deltaInv, cambioInvGrande(deltaInv, rowDosAntes ? rowDosAntes.inventario_final : 0)))
  }

  if (!cambios.length) {
    return '<td class="seccion-gris">&nbsp;</td><td class="seccion-gris">&nbsp;</td>'
  }

  const importante = cambios.some(cambio => cambio.clase)
  const clase = importante ? ' cambio-grande' : ''
  const label = cambios.map(cambio => cambio.label).join('<br>')
  const value = cambios.map(cambio => cambio.value).join('<br>')

  return `<td class="variacion-label${clase}">${label}</td><td class="variacion-valor${clase}">${value}</td>`
}

function renderReportePrincipal() {
  const actual = crearIndice(state.registros)
  const anterior = crearIndice(state.registrosAnterior)
  const dosAntes = crearIndice(state.registrosDosDiasAntes)
  const estaciones = estacionesVisibles()
  const tieneDatos = state.registros.length || state.registrosAnterior.length

  if (!tieneDatos) {
    $('#reportePrincipal').innerHTML = `
      <div class="mensaje-reporte">
        No hay datos para ${fechaBonita(state.fecha)} ni para el día anterior. Revisa que exista inventario guardado.
      </div>
    `
    return
  }

  const filas = estaciones.map(estacion => {
    if (estacion.startsWith('__SEPARADOR')) {
      return '<tr class="fila-separador"><td colspan="7">&nbsp;</td></tr>'
    }

    const celdas = PRODUCTOS.map(producto => {
      const rowActual = obtenerFila(actual, estacion, producto)
      const rowAnterior = obtenerFila(anterior, estacion, producto)
      const rowDosAntes = obtenerFila(dosAntes, estacion, producto)
      return `${celdaReporteCU(rowActual, rowAnterior)}${celdaReporteInventario(rowAnterior, rowDosAntes)}`
    }).join('')

    return `<tr><td class="td-estacion">${escaparHTML(estacion)}</td>${celdas}</tr>`
  }).join('')

  $('#reportePrincipal').innerHTML = `
    <div class="reporte-scroll">
      <div class="reporte-costo">
        <div class="reporte-header">
          <div class="reporte-logo"><img src="${LOGO_SRC}" alt="ARY Gasolineras"></div>
          <div class="reporte-titulo">
            <h2>Costo Promedio</h2>
            <p>${escaparHTML(fechaLarga(state.fecha))}</p>
          </div>
        </div>
        <table class="tabla-imagen">
          <thead>
            <tr>
              <th class="th-estacion" rowspan="2">Estación</th>
              <th class="th-producto th-magna" colspan="2">Magna</th>
              <th class="th-producto th-premium" colspan="2">Premium</th>
              <th class="th-producto th-diesel" colspan="2">Diesel</th>
            </tr>
            <tr>
              <th class="th-sub">CU</th>
              <th class="th-sub">Inventario</th>
              <th class="th-sub">CU</th>
              <th class="th-sub">Inventario</th>
              <th class="th-sub">CU</th>
              <th class="th-sub">Inventario</th>
            </tr>
          </thead>
          <tbody>${filas}</tbody>
        </table>
      </div>
    </div>
  `
}

function renderResumen() {
  return
}

function celda(valor, tipo = 'numero', clase = '') {
  let texto = valor

  if (tipo === 'litros') texto = litros(valor)
  if (tipo === 'litros3') texto = litros3(valor)
  if (tipo === 'dinero') texto = dinero(valor, 2)
  if (tipo === 'costo') texto = costo2(valor)

  return `<span class="valor-pill ${clase} ${claseCero(valor)}">${texto}</span>`
}

function renderStation(grupo) {
  const rows = grupo.productos.map(row => {
    const key = productoKey(row.producto)

    return `
      <tr>
        <td><span class="producto-chip ${key}">${escaparHTML(row.producto)}</span></td>
        <td>${celda(row.litros_compra, 'litros', 'azul')}</td>
        <td>${celda(row.venta, 'litros', 'naranja')}</td>
        <td>${celda(row.inventario_final, 'litros', 'gris')}</td>
        <td>${celda(row.entrada, 'dinero', 'azul')}</td>
        <td>${celda(row.salida, 'dinero', 'rojo')}</td>
        <td>${celda(row.existencia, 'dinero', 'naranja')}</td>
        <td>${celda(row.precio_unitario, 'costo', 'azul')}</td>
        <td>${celda(row.costo_promedio, 'costo', '')}</td>
      </tr>
    `
  }).join('')

  return `
    <section class="station-card">
      <div class="station-title ${grupo.clase}">
        <span>${escaparHTML(grupo.estacion)}</span>
        <small>${grupo.productos.length} productos</small>
      </div>
      <div class="station-body">
        <div>
          <h3 class="table-title">Costos del día ${fechaBonita(state.fecha)}</h3>
          <div class="table-wrap">
            <table class="costos-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Lts compra</th>
                  <th>Ventas</th>
                  <th>Inv final</th>
                  <th>Entrada $</th>
                  <th>Salida $</th>
                  <th>Existencia $</th>
                  <th>Precio<br>unitario</th>
                  <th>Costo<br>promedio</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  `
}

function renderDetalle() {
  const contenedor = $('#contenedorCostos')
  if (!contenedor) return

  if (!state.registros.length) {
    contenedor.innerHTML = `
      <div class="empty-state">
        No hay datos de costos para ${fechaBonita(state.fecha)}. Primero revisa que exista inventario guardado para esa fecha.
      </div>
    `
    return
  }

  contenedor.innerHTML = agruparPorEstacion(state.registros).map(renderStation).join('')
}

function render() {
  renderReportePrincipal()
  renderDetalle()

  const detalle = $('#detallePanel')
  const boton = $('#btnToggleDetalle')

  if (detalle) {
    detalle.classList.toggle('visible', state.mostrarDetalle)
  }

  if (boton) {
    boton.textContent = state.mostrarDetalle ? 'Ocultar tablas' : 'Mostrar tablas'
  }
}

let cargaCostosVersion=0
function mostrarEstadoCostos(texto, error=false){
  let el=document.getElementById('ary-costos-estado');if(!el){el=document.createElement('p');el.id='ary-costos-estado';el.setAttribute('role','status');el.style.cssText='margin:12px 0;padding:12px;border-radius:10px;font-weight:600';$('#reportePrincipal').before(el)}
  el.textContent=texto;el.hidden=!texto;el.style.background=error?'#fff1f2':'#eef2ff';el.style.color=error?'#9f1239':'#334155';
}
async function cargarCostos() {
  const version=++cargaCostosVersion;mostrarEstadoCostos('Consultando costos en la base original...');
  const fecha = $('#fechaCosto').value || fechaHoyISO()
  const fechaAnterior = fechaMasDiasISO(fecha, -1)
  const fechaDosDiasAntes = fechaMasDiasISO(fecha, -2)

  state.fecha = fecha
  state.cargando = true
  $('#reportePrincipal').innerHTML = '<div class="mensaje-reporte">Cargando costos...</div>'

  if ($('#contenedorCostos')) {
    $('#contenedorCostos').innerHTML = '<div class="empty-state">Cargando costos...</div>'
  }

  try {
    const [respuestaActual, respuestaAnterior, respuestaDosDiasAntes] = await Promise.all([
      fetchJson(`/api/costos/compras?fecha=${encodeURIComponent(fecha)}`),
      fetchJson(`/api/costos/compras?fecha=${encodeURIComponent(fechaAnterior)}`),
      fetchJson(`/api/costos/compras?fecha=${encodeURIComponent(fechaDosDiasAntes)}`)
    ])

    if(version!==cargaCostosVersion)return;
    for(const respuesta of [respuestaActual,respuestaAnterior,respuestaDosDiasAntes]){if(!Array.isArray(respuesta)&&!['data','recordset','rows'].some(k=>Array.isArray(respuesta?.[k])))throw new Error('La API de costos no devolvió una lista válida');}
    state.registros = normalizarRespuestaLista(respuestaActual)
    state.registrosAnterior = normalizarRespuestaLista(respuestaAnterior)
    state.registrosDosDiasAntes = normalizarRespuestaLista(respuestaDosDiasAntes)

    render()
    const rows=[...state.registros,...state.registrosAnterior];
    const conImportes=state.registros.some(r=>numberValue(r.precio_unitario)!==0)||state.registrosAnterior.some(r=>numberValue(r.inventario_final)!==0);
    const formatoValido=rows.length===0||rows.every(r=>Object.hasOwn(r,'estacion')&&Object.hasOwn(r,'producto')&&Object.hasOwn(r,'precio_unitario')&&Object.hasOwn(r,'inventario_final'));
    mostrarEstadoCostos(!formatoValido?'La API devolvió columnas distintas de las esperadas; revisa el procedimiento sp_CalcularCostosComprasDia.':conImportes?'Datos consultados correctamente.':rows.length?'La consulta respondió, pero no hay CU del día ni inventario final del día anterior distintos de cero. Selecciona una fecha con capturas.':'No hay registros de costos para la fecha elegida ni para el día anterior.',!formatoValido);
    notify(conImportes?'Costos cargados':'Consulta terminada sin importes visibles')
  } catch (error) {
    if(version!==cargaCostosVersion)return;
    console.error('ERROR COSTOS:', error)
    state.registros = []
    state.registrosAnterior = []
    state.registrosDosDiasAntes = []
    render()
    mostrarEstadoCostos('Error de consulta: '+(error.message||'No se pudieron cargar los costos'),true);
    notify(error.message || 'No se pudieron cargar los costos')
  } finally {
    if(version===cargaCostosVersion)state.cargando = false
  }
}

function rutasAbsolutasExcel(html) {
  const origen = window.location.origin

  return String(html || '')
    .replaceAll('src="/', `src="${origen}/`)
    .replaceAll("src='/", `src='${origen}/`)
}

function estilosExcel() {
  return `
    body {
      margin: 0;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
    }

    .excel-contenedor {
      width: 1180px;
      margin: 0 auto;
      background: #ffffff;
    }

    .excel-bloque {
      margin-bottom: 28px;
      page-break-after: always;
    }

    .excel-bloque:last-child {
      page-break-after: auto;
    }

    .excel-titulo-detalle {
      margin: 18px 0 12px;
      padding: 10px 12px;
      background: #0f172a;
      color: #ffffff;
      font-size: 18px;
      font-weight: 900;
      text-align: center;
      text-transform: uppercase;
    }

    .reporte-scroll,
    .table-wrap {
      width: 100%;
      overflow: visible;
    }

    .reporte-costo {
      width: 980px;
      margin: 0 auto;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
    }

    .reporte-header {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2px solid #000000;
      border-bottom: 0;
      min-height: 78px;
      padding: 0 18px;
    }

    .reporte-logo {
      position: absolute;
      left: 18px;
      top: 50%;
      transform: translateY(-50%);
      display: flex;
      align-items: center;
      justify-content: center;
      width: 228px;
      height: 62px;
    }

    .reporte-logo img {
      width: 228px;
      max-width: 100%;
      height: 62px;
      object-fit: contain;
    }

    .reporte-titulo {
      width: 100%;
      text-align: center;
      font-family: Georgia, 'Times New Roman', serif;
      color: #000000;
      line-height: 1.25;
      padding: 8px 240px 8px 240px;
      box-sizing: border-box;
    }

    .reporte-titulo h2 {
      margin: 0 0 6px;
      font-size: 20px;
      font-weight: 500;
      text-transform: uppercase;
    }

    .reporte-titulo p {
      margin: 0;
      font-size: 19px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    .tabla-imagen {
      width: 100%;
      table-layout: fixed;
      border: 2px solid #000000;
      font-size: 14px;
      background: #ffffff;
    }

    .tabla-imagen th,
    .tabla-imagen td {
      border: 2px solid #000000;
      padding: 3px 6px;
      height: 34px;
      line-height: 1.12;
      color: #000000;
      text-align: center;
      vertical-align: middle;
      font-weight: 400;
      white-space: nowrap;
    }

    .tabla-imagen thead th {
      font-weight: 700;
      text-transform: uppercase;
    }

    .tabla-imagen .th-estacion {
      width: 90px;
      background: #ffffff;
    }

    .tabla-imagen .th-producto {
      color: #000000;
      font-weight: 800;
    }

    .tabla-imagen .th-magna {
      background: #00e676;
    }

    .tabla-imagen .th-premium {
      background: #ff7f83;
    }

    .tabla-imagen .th-diesel {
      background: #9a9a9a;
      color: #ffffff;
    }

    .tabla-imagen .th-sub {
      background: #ffffff;
      font-size: 13px;
      font-weight: 700;
    }

    .tabla-imagen .td-estacion {
      text-align: center;
      font-size: 13px;
      font-weight: 400;
      width: 90px;
    }

    .tabla-imagen .td-money,
    .tabla-imagen .td-litros,
    .tabla-imagen .variacion-valor {
      text-align: right;
      padding-right: 9px;
      font-variant-numeric: tabular-nums;
    }

    .tabla-imagen .td-con-mini {
      padding-top: 3px;
      padding-bottom: 3px;
      vertical-align: middle;
    }

    .tabla-imagen .valor-principal {
      display: block;
      font-size: 14px;
      line-height: 1.05;
    }

    .tabla-imagen .mini-variacion {
      display: block;
      margin-top: 2px;
      font-size: 10px;
      line-height: 1.05;
      font-weight: 700;
      color: #3f3f46;
      letter-spacing: -.02em;
      white-space: nowrap;
    }

    .tabla-imagen .mini-variacion.subio {
      color: #14532d;
    }

    .tabla-imagen .mini-variacion.bajo {
      color: #7f1d1d;
    }

    .tabla-imagen .td-empty {
      background: #ffffff;
      color: transparent;
    }

    .tabla-imagen .fila-separador td {
      height: 20px;
      background: #ffffff;
    }

    .tabla-imagen .cambio-grande {
      background: #fff86a;
    }

    .tabla-imagen .seccion-gris {
      background: #c9c7c7;
    }

    .tabla-imagen .variacion-label {
      text-align: left;
      padding-left: 10px;
      font-size: 13px;
    }

    .station-grid {
      display: block;
      width: 100%;
    }

    .station-card {
      width: 100%;
      margin: 0 0 18px;
      background: #ffffff;
      border: 1px solid #94a3b8;
      page-break-inside: avoid;
    }

    .station-title {
      padding: 13px 16px;
      background: #334155;
      color: #ffffff;
      font-size: 17px;
      font-weight: 900;
      letter-spacing: .02em;
    }

    .station-title small {
      float: right;
      font-size: 11px;
      opacity: .9;
      font-weight: 800;
      letter-spacing: 0;
      white-space: nowrap;
    }

    .station-title.ary-1 {
      background: #22c55e;
      color: #ffffff;
    }

    .station-title.ary-2 {
      background: #ef4444;
      color: #ffffff;
    }

    .station-title.ary-3 {
      background: #a855f7;
      color: #ffffff;
    }

    .station-title.ary-4 {
      background: #fb923c;
      color: #ffffff;
    }

    .station-title.ary-5 {
      background: #60a5fa;
      color: #ffffff;
    }

    .station-title.ary-6 {
      background: #fde047;
      color: #1f2937;
    }

    .station-title.apache {
      background: #be123c;
      color: #ffffff;
    }

    .station-body {
      padding: 14px;
      background: #ffffff;
    }

    .table-title {
      margin: 0 0 9px;
      color: #0f172a;
      font-size: 16px;
      font-weight: 900;
    }

    .costos-table {
      width: 100%;
      min-width: 980px;
      border: 1px solid #e2e8f0;
    }

    .costos-table th {
      background: #f8fafc;
      color: #475569;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: .04em;
      padding: 10px 7px;
      border: 1px solid #e2e8f0;
      text-align: center;
      font-weight: 900;
      white-space: nowrap;
    }

    .costos-table td {
      padding: 9px 7px;
      border: 1px solid #edf2f7;
      vertical-align: middle;
      color: #0f172a;
      font-size: 13px;
      text-align: center;
      font-weight: 800;
      white-space: nowrap;
    }

    .producto-chip {
      display: inline-block;
      min-width: 84px;
      padding: 7px 10px;
      color: #ffffff;
      font-size: 12px;
      font-weight: 900;
      background: #334155;
      text-align: center;
    }

    .producto-chip.MAGNA {
      background: #16a34a;
    }

    .producto-chip.PREMIUM {
      background: #dc2626;
    }

    .producto-chip.DIESEL {
      background: #111827;
    }

    .valor-pill {
      display: inline-block;
      min-width: 104px;
      padding: 7px 8px;
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
      font-weight: 900;
      text-align: center;
    }

    .valor-pill.azul {
      background: #eff6ff;
      color: #1d4ed8;
      border-color: #bfdbfe;
    }

    .valor-pill.naranja {
      background: #fff7ed;
      color: #c2410c;
      border-color: #fed7aa;
    }

    .valor-pill.rojo {
      background: #fef2f2;
      color: #b91c1c;
      border-color: #fecaca;
    }

    .valor-pill.gris {
      background: #f1f5f9;
      color: #475569;
      border-color: #cbd5e1;
    }

    .zero-muted {
      background: #e5e7eb;
      color: #9ca3af;
      border-color: #d1d5db;
    }

    .empty-state,
    .mensaje-reporte {
      padding: 16px;
      color: #64748b;
      font-weight: 800;
      text-align: center;
      background: #ffffff;
      border: 1px dashed #cbd5e1;
    }
  `
}

function construirHTMLExcel() {
  const principal = rutasAbsolutasExcel($('#reportePrincipal') ? $('#reportePrincipal').innerHTML : '')
  const detalle = rutasAbsolutasExcel($('#contenedorCostos') ? $('#contenedorCostos').innerHTML : '')

  return `
    <html>
      <head>
        <meta charset="UTF-8">
        <style>${estilosExcel()}</style>
      </head>
      <body>
        <div class="excel-contenedor">
          <div class="excel-bloque">
            ${principal}
          </div>
          <div class="excel-bloque">
            <div class="excel-titulo-detalle">Tablas detalladas</div>
            <div class="station-grid">${detalle}</div>
          </div>
        </div>
      </body>
    </html>
  `
}

function descargarExcel(html) {
  const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = `costo_promedio_${state.fecha}.xls`
  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function descargarArchivo(blob, nombre) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = nombre
  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function exportarExcel() {
  if (!state.registros.length && !state.registrosAnterior.length) {
    notify('No hay datos para exportar')
    return
  }

  descargarExcel(construirHTMLExcel())
  notify('Excel generado con tabla principal y tablas ocultas')
}


function cargarHtmlToImage() {
  if (window.htmlToImage) return Promise.resolve(window.htmlToImage)
  if (window.__costosHtmlToImagePromise) return window.__costosHtmlToImagePromise

  window.__costosHtmlToImagePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js'
    script.async = true
    script.onload = () => resolve(window.htmlToImage)
    script.onerror = () => reject(new Error('No se pudo cargar el generador de imagen'))
    document.head.appendChild(script)
  })

  return window.__costosHtmlToImagePromise
}

function blobDesdeDataUrl(dataUrl) {
  const partes = String(dataUrl).split(',')
  const mime = (partes[0].match(/:(.*?);/) || [])[1] || 'image/png'
  const binario = atob(partes[1] || '')
  const bytes = new Uint8Array(binario.length)

  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i)
  }

  return new Blob([bytes], { type: mime })
}

function esperar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function esperarImagenes(root) {
  const imagenes = $$('img', root).filter(img => !img.complete)
  if (!imagenes.length) return

  await Promise.all(imagenes.map(img => new Promise(resolve => {
    const listo = () => resolve()
    img.addEventListener('load', listo, { once: true })
    img.addEventListener('error', listo, { once: true })
  })))
}

function crearNodoCaptura() {
  const origen = $('#reportePrincipal .reporte-costo') || $('#reportePrincipal')

  if (!origen) {
    throw new Error('No se encontró la tabla principal')
  }

  const wrapper = document.createElement('div')
  wrapper.className = 'captura-tabla'

  const clon = origen.cloneNode(true)
  wrapper.appendChild(clon)
  document.body.appendChild(wrapper)

  return { wrapper, clon }
}

async function generarImagenTablaPrincipal() {
  const htmlToImage = await cargarHtmlToImage()
  const { wrapper, clon } = crearNodoCaptura()

  try {
    await esperarImagenes(clon)
    await esperar(120)

    const dataUrl = await htmlToImage.toPng(clon, {
      backgroundColor: '#ffffff',
      cacheBust: true,
      pixelRatio: 2,
      canvasWidth: 1120,
      width: 1120,
      skipAutoScale: true
    })

    return blobDesdeDataUrl(dataUrl)
  } finally {
    wrapper.remove()
  }
}

async function copiarImagen() {
  if (!state.registros.length && !state.registrosAnterior.length) {
    notify('No hay datos para copiar')
    return
  }

  const boton = $('#btnCopiarImagen')
  const original = boton ? boton.textContent : 'Copiar imagen WhatsApp'

  try {
    if (boton) {
      boton.disabled = true
      boton.textContent = 'Copiando...'
    }

    const blobPng = await generarImagenTablaPrincipal()

    if (!blobPng) {
      throw new Error('No se pudo generar la imagen')
    }

    if (navigator.clipboard && window.ClipboardItem && window.isSecureContext) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': blobPng
        })
      ])
      notify('Imagen copiada. Ya la puedes pegar en WhatsApp')
      return
    }

    descargarArchivo(blobPng, `costo_promedio_${state.fecha}.png`)
    notify('Tu navegador no permite copiar directo. Se descargó la imagen')
  } catch (error) {
    console.error('ERROR COPIAR IMAGEN:', error)
    notify(error.message || 'No se pudo copiar la imagen')
  } finally {
    if (boton) {
      boton.disabled = false
      boton.textContent = original
    }
  }
}

function enlazarEventos() {
  $('#btnCargarCostos').addEventListener('click', cargarCostos)
  $('#btnExportarExcel').addEventListener('click', exportarExcel)
  $('#btnCopiarImagen').addEventListener('click', copiarImagen)
  $('#btnToggleDetalle').addEventListener('click', () => {
    state.mostrarDetalle = !state.mostrarDetalle
    render()
  })

  $('#fechaCosto').addEventListener('keydown', event => {
    if (event.key === 'Enter') cargarCostos()
  })
}

async function iniciarCostos() {
  state.fecha = fechaHoyISO()
  inyectarEstilos()
  crearLayout()
  crearMenuLateral()
  enlazarEventos()
  render()
  await cargarCostos()
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', iniciarCostos)
} else {
  iniciarCostos()
}
