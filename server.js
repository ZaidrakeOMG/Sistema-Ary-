require('dotenv').config()

const express = require('express')
const cors = require('cors')
const sql = require('mssql')
const path = require('path')
const os = require('os')
const fs = require('fs')
const http = require('http')
const https = require('https')
const app = express()

const PORT = Number.parseInt(process.env.PORT, 10) || 8080
const HTTP_PORT = Number.parseInt(process.env.HTTP_PORT, 10) || 0
const HOST = process.env.HOST || '0.0.0.0'
const PUBLIC_DIR = path.join(__dirname, 'public')
const SSL_ENABLED = ['1', 'true', 'yes', 'si', 'sí'].includes(String(process.env.SSL_ENABLED || '1').toLowerCase())
const SSL_KEY_PATH = process.env.SSL_KEY_PATH || ''
const SSL_CERT_PATH = process.env.SSL_CERT_PATH || ''

let pool
let schemaReady = false

function getLocalIp() {
  const interfaces = os.networkInterfaces()

  for (const name of Object.keys(interfaces)) {
    for (const item of interfaces[name]) {
      if (item.family === 'IPv4' && !item.internal) {
        return item.address
      }
    }
  }

  return 'localhost'
}

const LAN_IP = process.env.LAN_IP || getLocalIp()

const dbConfig = {
  server: process.env.SQL_SERVER,
  port: Number.parseInt(process.env.SQL_PORT, 10) || 1433,
  database: process.env.SQL_DATABASE,
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  options: {
    encrypt: String(process.env.SQL_ENCRYPT || 'false').toLowerCase() === 'true',
    trustServerCertificate: String(process.env.SQL_TRUST_CERT || 'true').toLowerCase() === 'true'
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000
  }
}

function obtenerRutaLogo() {
  const rutas = [
    process.env.LOGO_PATH,
    path.join(PUBLIC_DIR, 'imagenes', 'Ary Logo A (1).png'),
    path.join(PUBLIC_DIR, 'imagenes', 'ary.logo.png'),
    path.resolve('C:/Users/admin/Desktop/inventarios-combustible/ary.logo.png')
  ].filter(Boolean)

  const encontrada = rutas.find(ruta => fs.existsSync(ruta))

  return encontrada || rutas[0]
}

function numberValue(value) {
  if (value === null || value === undefined || value === '') return 0

  let limpio = String(value)
    .trim()
    .replace(/\s+/g, '')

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


function fechaLocal(fechaISOValor) {
  const partes = String(fechaISOValor || '').slice(0, 10).split('-').map(Number)
  if (partes.length !== 3 || partes.some(n => !Number.isFinite(n))) {
    const hoy = new Date()
    return new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  }
  return new Date(partes[0], partes[1] - 1, partes[2])
}

function fechaISO(fecha) {
  const año = fecha.getFullYear()
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${año}-${mes}-${dia}`
}

function proximoLunes(fechaISOValor) {
  const fecha = fechaLocal(fechaISOValor)
  const diaSemanaNumero = fecha.getDay()
  const faltan = diaSemanaNumero === 1 ? 7 : (8 - diaSemanaNumero) % 7
  fecha.setDate(fecha.getDate() + faltan)
  return fechaISO(fecha)
}

async function ensureSchema(p) {
  if (schemaReady) return

  await p.request().query(`
    IF OBJECT_ID('dbo.DetalleCompraInventario', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.DetalleCompraInventario (
        id_detalle_compra INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        id_inventario INT NOT NULL,
        etiqueta NVARCHAR(20) NOT NULL,
        litros DECIMAL(18,3) NOT NULL DEFAULT 0,
        fecha_creacion DATETIME NOT NULL DEFAULT GETDATE(),
        CONSTRAINT FK_DetalleCompraInventario_Inventarios
          FOREIGN KEY (id_inventario)
          REFERENCES dbo.Inventarios(id_inventario)
          ON DELETE CASCADE
      )
    END;

    IF OBJECT_ID('dbo.DetallePrecioInventario', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.DetallePrecioInventario (
        id_detalle_precio INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        id_inventario INT NOT NULL,
        etiqueta NVARCHAR(20) NOT NULL,
        importe DECIMAL(18,4) NOT NULL DEFAULT 0,
        fecha_creacion DATETIME NOT NULL DEFAULT GETDATE(),
        CONSTRAINT FK_DetallePrecioInventario_Inventarios
          FOREIGN KEY (id_inventario)
          REFERENCES dbo.Inventarios(id_inventario)
          ON DELETE CASCADE
      )
    END;

    IF OBJECT_ID('dbo.PipasPromediosVentaManual', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.PipasPromediosVentaManual (
        id_pipas_promedio_manual INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        id_estacion INT NOT NULL,
        id_producto INT NOT NULL,
        fecha_promedio DATE NOT NULL,
        promedio_venta DECIMAL(18,3) NOT NULL DEFAULT 0,
        creado_en DATETIME2(0) NOT NULL DEFAULT SYSDATETIME(),
        actualizado_en DATETIME2(0) NOT NULL DEFAULT SYSDATETIME()
      )
    END;

    IF NOT EXISTS (
      SELECT 1
      FROM sys.indexes
      WHERE name = 'UX_PipasPromediosVentaManual_Fecha_Estacion_Producto'
        AND object_id = OBJECT_ID('dbo.PipasPromediosVentaManual')
    )
    BEGIN
      CREATE UNIQUE INDEX UX_PipasPromediosVentaManual_Fecha_Estacion_Producto
      ON dbo.PipasPromediosVentaManual(fecha_promedio, id_estacion, id_producto)
    END;

    IF OBJECT_ID('dbo.PipasPromediosVentaInicial', 'U') IS NOT NULL
    BEGIN
      INSERT INTO dbo.PipasPromediosVentaManual (
        id_estacion,
        id_producto,
        fecha_promedio,
        promedio_venta
      )
      SELECT
        ini.id_estacion,
        ini.id_producto,
        ini.fecha_inicial,
        ini.promedio_venta_inicial
      FROM dbo.PipasPromediosVentaInicial ini
      WHERE NOT EXISTS (
        SELECT 1
        FROM dbo.PipasPromediosVentaManual m
        WHERE m.fecha_promedio = ini.fecha_inicial
          AND m.id_estacion = ini.id_estacion
          AND m.id_producto = ini.id_producto
      )
    END;

    IF OBJECT_ID('dbo.PipasComprasProgramadas', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.PipasComprasProgramadas (
        id_pipas_compra_programada INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        fecha_compra DATE NOT NULL,
        id_estacion INT NOT NULL,
        id_producto INT NOT NULL,
        litros_compra DECIMAL(18,3) NOT NULL DEFAULT 0,
        observaciones NVARCHAR(300) NULL,
        creado_en DATETIME2(0) NOT NULL DEFAULT SYSDATETIME(),
        actualizado_en DATETIME2(0) NOT NULL DEFAULT SYSDATETIME()
      )
    END;

    IF NOT EXISTS (
      SELECT 1
      FROM sys.indexes
      WHERE name = 'UX_PipasComprasProgramadas_Fecha_Estacion_Producto'
        AND object_id = OBJECT_ID('dbo.PipasComprasProgramadas')
    )
    BEGIN
      CREATE UNIQUE INDEX UX_PipasComprasProgramadas_Fecha_Estacion_Producto
      ON dbo.PipasComprasProgramadas(fecha_compra, id_estacion, id_producto)
    END;
  `)

  schemaReady = true
}
async function getPool() {
  try {
    if (!process.env.SQL_SERVER || !process.env.SQL_DATABASE || !process.env.SQL_USER || !process.env.SQL_PASSWORD) {
      throw new Error('Faltan datos de conexión SQL en el archivo .env')
    }

    if (!pool) {
      pool = await sql.connect(dbConfig)
      console.log('SQL Server conectado correctamente')
    }

    await ensureSchema(pool)

    return pool
  } catch (error) {
    console.log('ERROR CONEXION SQL:', error.message)
    throw error
  }
}

app.use(cors())
app.use(express.json({ limit: '10mb' }))

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR))
} else {
  console.log(`No existe la carpeta public en: ${PUBLIC_DIR}`)
}

app.get('/imagenes/:archivo', (req, res, next) => {
  const archivo = decodeURIComponent(req.params.archivo || '').toLowerCase()

  const nombresLogo = [
    'ary logo a (1).png',
    'ary.logo.png',
    'ary-logo.png',
    'logo.png'
  ]

  if (!nombresLogo.includes(archivo)) {
    return next()
  }

  const logoPath = obtenerRutaLogo()

  res.setHeader('Cache-Control', 'no-store')

  res.sendFile(logoPath, error => {
    if (error && !res.headersSent) {
      res.status(404).send('Logo no encontrado')
    }
  })
})

app.get('/api/health', async (req, res) => {
  try {
    await getPool()

    res.json({
      ok: true,
      message: 'Servidor y SQL funcionando correctamente',
      port: PORT,
      host: HOST,
      ip: LAN_IP,
      public: PUBLIC_DIR,
      logo: obtenerRutaLogo()
    })
  } catch (error) {
    console.log('ERROR HEALTH:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.get('/api/estaciones', async (req, res) => {
  try {
    const p = await getPool()

    const result = await p.request().query(`
      SELECT
        id_estacion,
        nombre_estacion
      FROM Estaciones
      WHERE activa = 1
      ORDER BY id_estacion
    `)

    res.json(result.recordset)
  } catch (error) {
    console.log('ERROR ESTACIONES:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.get('/api/productos', async (req, res) => {
  try {
    const p = await getPool()

    const result = await p.request().query(`
      SELECT
        id_producto,
        nombre_producto
      FROM Productos
      WHERE activo = 1
      ORDER BY
        CASE
          WHEN nombre_producto = 'MAGNA' THEN 1
          WHEN nombre_producto = 'PREMIUM' THEN 2
          WHEN nombre_producto = 'DIESEL' THEN 3
          ELSE 4
        END
    `)

    res.json(result.recordset)
  } catch (error) {
    console.log('ERROR PRODUCTOS:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.get('/api/inventarios', async (req, res) => {
  try {
    const fecha = req.query.fecha || new Date().toISOString().slice(0, 10)
    const p = await getPool()

    console.log('Consultando inventarios fecha:', fecha)

    const result = await p.request()
      .input('fecha', sql.Date, fecha)
      .query(`
        SELECT
          e.id_estacion,
          e.nombre_estacion,
          p.id_producto,
          p.nombre_producto,
          i.id_inventario,
          CASE
            WHEN ia.id_inventario IS NOT NULL AND ISNULL(ia.inventario_final, 0) > 0 THEN ia.inventario_final
            ELSE ISNULL(i.inventario_inicial, 0)
          END AS inventario_inicial,
          CASE
            WHEN ia.id_inventario IS NOT NULL AND ISNULL(ia.inventario_final, 0) > 0 THEN 1
            ELSE 0
          END AS inventario_inicial_bloqueado,
          ISNULL(i.litros_compra, 0) AS litros_compra,
          ISNULL(i.precio_por_litro, 0) AS precio_por_litro,
          ISNULL(i.inventario_final, 0) AS inventario_final,
          ISNULL(i.venta, 0) AS venta,
          ISNULL(i.litros_liquidacion, 0) AS litros_liquidacion,
          ISNULL(i.diferencias, 0) AS diferencias
        FROM Estaciones e
        CROSS JOIN Productos p
        LEFT JOIN Inventarios i
          ON i.id_estacion = e.id_estacion
          AND i.id_producto = p.id_producto
          AND CONVERT(date, i.fecha) = @fecha
        LEFT JOIN Inventarios ia
          ON ia.id_estacion = e.id_estacion
          AND ia.id_producto = p.id_producto
          AND CONVERT(date, ia.fecha) = DATEADD(DAY, -1, @fecha)
        WHERE e.activa = 1
          AND p.activo = 1
        ORDER BY
          e.id_estacion,
          CASE
            WHEN p.nombre_producto = 'MAGNA' THEN 1
            WHEN p.nombre_producto = 'PREMIUM' THEN 2
            WHEN p.nombre_producto = 'DIESEL' THEN 3
            ELSE 4
          END
      `)

    const ids = result.recordset
      .map(x => Number(x.id_inventario))
      .filter(x => Number.isInteger(x) && x > 0)

    let compras = []
    let precios = []

    if (ids.length > 0) {
      const idsText = ids.join(',')

      const comprasResult = await p.request().query(`
        SELECT
          id_inventario,
          id_detalle_compra,
          etiqueta,
          litros
        FROM DetalleCompraInventario
        WHERE id_inventario IN (${idsText})
        ORDER BY
          id_inventario,
          id_detalle_compra
      `)

      const preciosResult = await p.request().query(`
        SELECT
          id_inventario,
          id_detalle_precio,
          etiqueta,
          importe
        FROM DetallePrecioInventario
        WHERE id_inventario IN (${idsText})
        ORDER BY
          id_inventario,
          id_detalle_precio
      `)

      compras = comprasResult.recordset
      precios = preciosResult.recordset
    }

    const data = result.recordset.map(row => {
      const rowCompras = compras
        .filter(x => Number(x.id_inventario) === Number(row.id_inventario))
        .map(x => ({
          etiqueta: x.etiqueta,
          litros: numberValue(x.litros)
        }))

      const rowPrecios = precios
        .filter(x => Number(x.id_inventario) === Number(row.id_inventario))
        .map(x => ({
          etiqueta: x.etiqueta,
          importe: numberValue(x.importe)
        }))

      if (!rowCompras.length && numberValue(row.litros_compra) > 0) {
        rowCompras.push({
          etiqueta: 'F1',
          litros: numberValue(row.litros_compra)
        })
      }

      if (!rowPrecios.length && numberValue(row.precio_por_litro) > 0 && numberValue(row.litros_compra) > 0) {
        rowPrecios.push({
          etiqueta: 'F1',
          importe: numberValue(row.precio_por_litro) * numberValue(row.litros_compra)
        })
      }

      return {
        ...row,
        inventario_inicial_bloqueado: Boolean(row.inventario_inicial_bloqueado),
        compras: rowCompras,
        precios: rowPrecios
      }
    })

    console.log('Inventarios cargados:', data.length)

    res.json(data)
  } catch (error) {
    console.log('ERROR INVENTARIOS:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.post('/api/inventarios/guardar', async (req, res) => {
  const fecha = req.body.fecha
  const registros = Array.isArray(req.body.registros) ? req.body.registros : []

  let transaction

  try {
    if (!fecha) {
      throw new Error('No se recibió la fecha del inventario')
    }

    const p = await getPool()
    transaction = new sql.Transaction(p)

    await transaction.begin()

    for (const item of registros) {
      const idEstacion = Number(item.id_estacion)
      const idProducto = Number(item.id_producto)

      if (!idEstacion || !idProducto) {
        continue
      }

      let compras = Array.isArray(item.compras) ? item.compras : []
      let precios = Array.isArray(item.precios) ? item.precios : []

      compras = compras
        .map(x => ({
          litros: numberValue(x.litros)
        }))
        .filter(x => x.litros !== 0)

      precios = precios
        .map(x => ({
          importe: numberValue(x.importe)
        }))
        .filter(x => x.importe !== 0)

      if (!compras.length && numberValue(item.litros_compra) > 0) {
        compras.push({
          litros: numberValue(item.litros_compra)
        })
      }

      const litrosCompraTemporal = compras.reduce((total, x) => total + numberValue(x.litros), 0)

      if (!precios.length && numberValue(item.precio_por_litro) > 0 && litrosCompraTemporal > 0) {
        precios.push({
          importe: numberValue(item.precio_por_litro) * litrosCompraTemporal
        })
      }

      const litrosCompra = compras.reduce((total, x) => total + numberValue(x.litros), 0)
      const totalPrecio = precios.reduce((total, x) => total + numberValue(x.importe), 0)
      const precioPorLitro = litrosCompra > 0 ? totalPrecio / litrosCompra : 0

      const inventarioAnterior = await new sql.Request(transaction)
        .input('id_estacion', sql.Int, idEstacion)
        .input('id_producto', sql.Int, idProducto)
        .input('fecha', sql.Date, fecha)
        .query(`
          SELECT TOP 1
            inventario_final
          FROM Inventarios
          WHERE id_estacion = @id_estacion
            AND id_producto = @id_producto
            AND CONVERT(date, fecha) = DATEADD(DAY, -1, @fecha)
            AND ISNULL(inventario_final, 0) > 0
          ORDER BY id_inventario DESC
        `)

      const inventarioInicial = inventarioAnterior.recordset.length > 0
        ? numberValue(inventarioAnterior.recordset[0].inventario_final)
        : numberValue(item.inventario_inicial)

      const inventarioFinal = numberValue(item.inventario_final)
      const venta = inventarioInicial + litrosCompra - inventarioFinal
      const litrosLiquidacion = numberValue(item.litros_liquidacion)
      const diferencias = litrosLiquidacion - venta

      const existing = await new sql.Request(transaction)
        .input('id_estacion', sql.Int, idEstacion)
        .input('id_producto', sql.Int, idProducto)
        .input('fecha', sql.Date, fecha)
        .query(`
          SELECT TOP 1 id_inventario
          FROM Inventarios
          WHERE id_estacion = @id_estacion
            AND id_producto = @id_producto
            AND CONVERT(date, fecha) = @fecha
          ORDER BY id_inventario DESC
        `)

      let idInventario

      if (existing.recordset.length > 0) {
        idInventario = existing.recordset[0].id_inventario

        await new sql.Request(transaction)
          .input('id_inventario', sql.Int, idInventario)
          .input('inventario_inicial', sql.Decimal(18, 3), inventarioInicial)
          .input('litros_compra', sql.Decimal(18, 3), litrosCompra)
          .input('precio_por_litro', sql.Decimal(18, 4), precioPorLitro)
          .input('inventario_final', sql.Decimal(18, 3), inventarioFinal)
          .input('venta', sql.Decimal(18, 3), venta)
          .input('litros_liquidacion', sql.Decimal(18, 3), litrosLiquidacion)
          .input('diferencias', sql.Decimal(18, 3), diferencias)
          .query(`
            UPDATE Inventarios
            SET
              inventario_inicial = @inventario_inicial,
              litros_compra = @litros_compra,
              precio_por_litro = @precio_por_litro,
              inventario_final = @inventario_final,
              venta = @venta,
              litros_liquidacion = @litros_liquidacion,
              diferencias = @diferencias
            WHERE id_inventario = @id_inventario
          `)
      } else {
        const insert = await new sql.Request(transaction)
          .input('id_estacion', sql.Int, idEstacion)
          .input('id_producto', sql.Int, idProducto)
          .input('fecha', sql.Date, fecha)
          .input('inventario_inicial', sql.Decimal(18, 3), inventarioInicial)
          .input('litros_compra', sql.Decimal(18, 3), litrosCompra)
          .input('precio_por_litro', sql.Decimal(18, 4), precioPorLitro)
          .input('inventario_final', sql.Decimal(18, 3), inventarioFinal)
          .input('venta', sql.Decimal(18, 3), venta)
          .input('litros_liquidacion', sql.Decimal(18, 3), litrosLiquidacion)
          .input('diferencias', sql.Decimal(18, 3), diferencias)
          .query(`
            INSERT INTO Inventarios (
              id_estacion,
              id_producto,
              fecha,
              inventario_inicial,
              litros_compra,
              precio_por_litro,
              inventario_final,
              venta,
              litros_liquidacion,
              diferencias
            )
            OUTPUT INSERTED.id_inventario
            VALUES (
              @id_estacion,
              @id_producto,
              @fecha,
              @inventario_inicial,
              @litros_compra,
              @precio_por_litro,
              @inventario_final,
              @venta,
              @litros_liquidacion,
              @diferencias
            )
          `)

        idInventario = insert.recordset[0].id_inventario
      }

      await new sql.Request(transaction)
        .input('id_inventario', sql.Int, idInventario)
        .query(`
          DELETE FROM DetalleCompraInventario
          WHERE id_inventario = @id_inventario;

          DELETE FROM DetallePrecioInventario
          WHERE id_inventario = @id_inventario;
        `)

      for (let i = 0; i < compras.length; i++) {
        await new sql.Request(transaction)
          .input('id_inventario', sql.Int, idInventario)
          .input('etiqueta', sql.NVarChar(20), `F${i + 1}`)
          .input('litros', sql.Decimal(18, 3), numberValue(compras[i].litros))
          .query(`
            INSERT INTO DetalleCompraInventario (
              id_inventario,
              etiqueta,
              litros
            )
            VALUES (
              @id_inventario,
              @etiqueta,
              @litros
            )
          `)
      }

      for (let i = 0; i < precios.length; i++) {
        await new sql.Request(transaction)
          .input('id_inventario', sql.Int, idInventario)
          .input('etiqueta', sql.NVarChar(20), `F${i + 1}`)
          .input('importe', sql.Decimal(18, 4), numberValue(precios[i].importe))
          .query(`
            INSERT INTO DetallePrecioInventario (
              id_inventario,
              etiqueta,
              importe
            )
            VALUES (
              @id_inventario,
              @etiqueta,
              @importe
            )
          `)
      }
    }

    await transaction.commit()

    res.json({
      ok: true,
      message: 'Inventarios guardados correctamente'
    })
  } catch (error) {
    console.log('ERROR GUARDAR:', error.message)

    if (transaction) {
      try {
        await transaction.rollback()
      } catch (_) {}
    }

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.get('/api/pipas/promedios', async (req, res) => {
  try {
    const fecha = req.query.fecha || new Date().toISOString().slice(0, 10)
    const p = await getPool()

    const result = await p.request()
      .input('fecha', sql.Date, fecha)
      .query(`
        SELECT
          e.id_estacion,
          e.nombre_estacion,
          pr.id_producto,
          pr.nombre_producto,
          manual.id_pipas_promedio_manual,
          CONVERT(VARCHAR(10), manual.fecha_promedio, 23) AS fecha_promedio_manual,
          ISNULL(manual.promedio_venta, 0) AS promedio_venta_manual,
          CONVERT(DECIMAL(18,3), ISNULL(manual.promedio_venta, 0)) AS promedio_venta,
          CASE
            WHEN manual.id_pipas_promedio_manual IS NULL THEN 'PENDIENTE_INICIAL'
            WHEN DATEDIFF(DAY, manual.fecha_promedio, @fecha) >= 15 THEN 'REQUIERE_NUEVO_PROMEDIO'
            ELSE 'MANUAL_VIGENTE'
          END AS fuente,
          CASE
            WHEN manual.id_pipas_promedio_manual IS NULL THEN CAST(1 AS BIT)
            WHEN DATEDIFF(DAY, manual.fecha_promedio, @fecha) >= 15 THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
          END AS editable,
          ISNULL(DATEDIFF(DAY, manual.fecha_promedio, @fecha), 0) AS dias_desde_manual,
          CASE
            WHEN manual.id_pipas_promedio_manual IS NULL THEN 0
            WHEN 15 - DATEDIFF(DAY, manual.fecha_promedio, @fecha) > 0 THEN 15 - DATEDIFF(DAY, manual.fecha_promedio, @fecha)
            ELSE 0
          END AS dias_restantes,
          CONVERT(VARCHAR(10), DATEADD(DAY, 15, manual.fecha_promedio), 23) AS fecha_siguiente_promedio
        FROM dbo.Estaciones e
        CROSS JOIN dbo.Productos pr
        OUTER APPLY (
          SELECT TOP 1
            m.id_pipas_promedio_manual,
            m.fecha_promedio,
            m.promedio_venta
          FROM dbo.PipasPromediosVentaManual m
          WHERE m.id_estacion = e.id_estacion
            AND m.id_producto = pr.id_producto
            AND m.fecha_promedio <= @fecha
          ORDER BY
            m.fecha_promedio DESC,
            m.id_pipas_promedio_manual DESC
        ) manual
        WHERE e.activa = 1
          AND pr.activo = 1
        ORDER BY
          e.id_estacion,
          CASE
            WHEN pr.nombre_producto = 'MAGNA' THEN 1
            WHEN pr.nombre_producto = 'PREMIUM' THEN 2
            WHEN pr.nombre_producto = 'DIESEL' THEN 3
            ELSE 4
          END
      `)

    res.json(result.recordset)
  } catch (error) {
    console.log('ERROR PIPAS PROMEDIOS:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.post('/api/pipas/promedios', async (req, res) => {
  const fecha = req.body.fecha
  const registros = Array.isArray(req.body.registros) ? req.body.registros : []

  try {
    if (!fecha) {
      throw new Error('No se recibió la fecha')
    }

    const p = await getPool()
    let guardados = 0
    let bloqueados = 0

    for (const item of registros) {
      const idEstacion = Number(item.id_estacion)
      const idProducto = Number(item.id_producto)
      const promedioVenta = numberValue(item.promedio_venta)

      if (!idEstacion || !idProducto || promedioVenta <= 0) {
        continue
      }

      const actual = await p.request()
        .input('fecha', sql.Date, fecha)
        .input('id_estacion', sql.Int, idEstacion)
        .input('id_producto', sql.Int, idProducto)
        .query(`
          SELECT TOP 1
            id_pipas_promedio_manual,
            fecha_promedio
          FROM dbo.PipasPromediosVentaManual
          WHERE id_estacion = @id_estacion
            AND id_producto = @id_producto
            AND fecha_promedio <= @fecha
          ORDER BY
            fecha_promedio DESC,
            id_pipas_promedio_manual DESC
        `)

      const existenteEnFecha = await p.request()
        .input('fecha', sql.Date, fecha)
        .input('id_estacion', sql.Int, idEstacion)
        .input('id_producto', sql.Int, idProducto)
        .query(`
          SELECT TOP 1 id_pipas_promedio_manual
          FROM dbo.PipasPromediosVentaManual
          WHERE fecha_promedio = @fecha
            AND id_estacion = @id_estacion
            AND id_producto = @id_producto
        `)

      if (existenteEnFecha.recordset.length > 0) {
        await p.request()
          .input('id_pipas_promedio_manual', sql.Int, existenteEnFecha.recordset[0].id_pipas_promedio_manual)
          .input('promedio_venta', sql.Decimal(18, 3), promedioVenta)
          .query(`
            UPDATE dbo.PipasPromediosVentaManual
            SET
              promedio_venta = @promedio_venta,
              actualizado_en = SYSDATETIME()
            WHERE id_pipas_promedio_manual = @id_pipas_promedio_manual
          `)

        guardados++
        continue
      }

      if (actual.recordset.length === 0 || actual.recordset[0].fecha_promedio === null) {
        await p.request()
          .input('fecha', sql.Date, fecha)
          .input('id_estacion', sql.Int, idEstacion)
          .input('id_producto', sql.Int, idProducto)
          .input('promedio_venta', sql.Decimal(18, 3), promedioVenta)
          .query(`
            INSERT INTO dbo.PipasPromediosVentaManual (
              id_estacion,
              id_producto,
              fecha_promedio,
              promedio_venta
            )
            VALUES (
              @id_estacion,
              @id_producto,
              @fecha,
              @promedio_venta
            )
          `)

        guardados++
        continue
      }

      const vencido = await p.request()
        .input('fecha', sql.Date, fecha)
        .input('id_pipas_promedio_manual', sql.Int, actual.recordset[0].id_pipas_promedio_manual)
        .query(`
          SELECT CASE
            WHEN DATEDIFF(DAY, fecha_promedio, @fecha) >= 15 THEN 1
            ELSE 0
          END AS vencido
          FROM dbo.PipasPromediosVentaManual
          WHERE id_pipas_promedio_manual = @id_pipas_promedio_manual
        `)

      if (Number(vencido.recordset[0].vencido) === 1) {
        await p.request()
          .input('fecha', sql.Date, fecha)
          .input('id_estacion', sql.Int, idEstacion)
          .input('id_producto', sql.Int, idProducto)
          .input('promedio_venta', sql.Decimal(18, 3), promedioVenta)
          .query(`
            INSERT INTO dbo.PipasPromediosVentaManual (
              id_estacion,
              id_producto,
              fecha_promedio,
              promedio_venta
            )
            VALUES (
              @id_estacion,
              @id_producto,
              @fecha,
              @promedio_venta
            )
          `)

        guardados++
      } else {
        bloqueados++
      }
    }

    res.json({
      ok: true,
      message: bloqueados > 0 ? 'Promedios guardados. Algunos todavía no cumplen 15 días.' : 'Promedios guardados correctamente',
      guardados,
      bloqueados
    })
  } catch (error) {
    console.log('ERROR GUARDAR PIPAS PROMEDIOS:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})


app.get('/api/pipas/compras', async (req, res) => {
  try {
    const fecha = req.query.fecha || ''
    const fechaInicio = req.query.fecha_inicio || req.query.desde || fecha || new Date().toISOString().slice(0, 10)
    const fechaFin = req.query.fecha_fin || req.query.hasta || (fecha ? proximoLunes(fechaInicio) : fechaInicio)
    const p = await getPool()

    const result = await p.request()
      .input('fecha_inicio', sql.Date, fechaInicio)
      .input('fecha_fin', sql.Date, fechaFin)
      .query(`
        SELECT
          c.id_pipas_compra_programada,
          CONVERT(VARCHAR(10), c.fecha_compra, 23) AS fecha_compra,
          c.id_estacion,
          e.nombre_estacion,
          c.id_producto,
          pr.nombre_producto,
          ISNULL(c.litros_compra, 0) AS litros_compra,
          ISNULL(c.observaciones, '') AS observaciones
        FROM dbo.PipasComprasProgramadas c
        LEFT JOIN dbo.Estaciones e ON e.id_estacion = c.id_estacion
        LEFT JOIN dbo.Productos pr ON pr.id_producto = c.id_producto
        WHERE c.fecha_compra >= @fecha_inicio
          AND c.fecha_compra <= @fecha_fin
        ORDER BY
          c.fecha_compra,
          c.id_estacion,
          CASE
            WHEN pr.nombre_producto = 'MAGNA' THEN 1
            WHEN pr.nombre_producto = 'PREMIUM' THEN 2
            WHEN pr.nombre_producto = 'DIESEL' THEN 3
            ELSE 4
          END
      `)

    res.json(result.recordset)
  } catch (error) {
    console.log('ERROR PIPAS COMPRAS:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.post('/api/pipas/compras', async (req, res) => {
  try {
    const fechaCompra = req.body.fecha_compra || req.body.fecha
    const idEstacion = Number(req.body.id_estacion)
    const idProducto = Number(req.body.id_producto)
    const litrosCompra = numberValue(req.body.litros_compra)
    const observaciones = String(req.body.observaciones || '').trim()

    if (!fechaCompra) {
      throw new Error('No se recibió la fecha de compra')
    }

    if (!idEstacion || !idProducto) {
      throw new Error('No se recibió estación o producto')
    }

    const p = await getPool()

    if (litrosCompra <= 0) {
      await p.request()
        .input('fecha_compra', sql.Date, fechaCompra)
        .input('id_estacion', sql.Int, idEstacion)
        .input('id_producto', sql.Int, idProducto)
        .query(`
          DELETE FROM dbo.PipasComprasProgramadas
          WHERE fecha_compra = @fecha_compra
            AND id_estacion = @id_estacion
            AND id_producto = @id_producto
        `)

      res.json({
        ok: true,
        message: 'Compra eliminada'
      })

      return
    }

    const existe = await p.request()
      .input('fecha_compra', sql.Date, fechaCompra)
      .input('id_estacion', sql.Int, idEstacion)
      .input('id_producto', sql.Int, idProducto)
      .query(`
        SELECT TOP 1 id_pipas_compra_programada
        FROM dbo.PipasComprasProgramadas
        WHERE fecha_compra = @fecha_compra
          AND id_estacion = @id_estacion
          AND id_producto = @id_producto
      `)

    if (existe.recordset.length > 0) {
      await p.request()
        .input('fecha_compra', sql.Date, fechaCompra)
        .input('id_estacion', sql.Int, idEstacion)
        .input('id_producto', sql.Int, idProducto)
        .input('litros_compra', sql.Decimal(18, 3), litrosCompra)
        .input('observaciones', sql.NVarChar(300), observaciones)
        .query(`
          UPDATE dbo.PipasComprasProgramadas
          SET
            litros_compra = @litros_compra,
            observaciones = @observaciones,
            actualizado_en = SYSDATETIME()
          WHERE fecha_compra = @fecha_compra
            AND id_estacion = @id_estacion
            AND id_producto = @id_producto
        `)
    } else {
      await p.request()
        .input('fecha_compra', sql.Date, fechaCompra)
        .input('id_estacion', sql.Int, idEstacion)
        .input('id_producto', sql.Int, idProducto)
        .input('litros_compra', sql.Decimal(18, 3), litrosCompra)
        .input('observaciones', sql.NVarChar(300), observaciones)
        .query(`
          INSERT INTO dbo.PipasComprasProgramadas (
            fecha_compra,
            id_estacion,
            id_producto,
            litros_compra,
            observaciones
          )
          VALUES (
            @fecha_compra,
            @id_estacion,
            @id_producto,
            @litros_compra,
            @observaciones
          )
        `)
    }

    res.json({
      ok: true,
      message: 'Compra guardada'
    })
  } catch (error) {
    console.log('ERROR GUARDAR PIPAS COMPRA:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.get('/api/costos/compras', async (req, res) => {
  try {
    const fecha = req.query.fecha || new Date().toISOString().slice(0, 10)
    const p = await getPool()

    const result = await p.request()
      .input('fecha', sql.Date, fecha)
      .execute('dbo.sp_CalcularCostosComprasDia')

    res.json(result.recordset)
  } catch (error) {
    console.log('ERROR COSTOS COMPRAS:', error.message)

    res.status(500).json({
      ok: false,
      message: error.message
    })
  }
})

app.get('/costos.html', (req, res) => {
  const archivoPath = path.join(PUBLIC_DIR, 'costos.html')

  if (!fs.existsSync(archivoPath)) {
    return res.status(404).send('No se encontró public/costos.html')
  }

  res.sendFile(archivoPath)
})

app.get('/Costos.html', (req, res) => {
  const archivoPath = path.join(PUBLIC_DIR, 'costos.html')

  if (!fs.existsSync(archivoPath)) {
    return res.status(404).send('No se encontró public/costos.html')
  }

  res.sendFile(archivoPath)
})


app.get(/^(?!\/api|\/imagenes).*/, (req, res) => {
  const indexPath = path.join(PUBLIC_DIR, 'index.html')

  if (!fs.existsSync(indexPath)) {
    return res.status(404).send('Frontend no encontrado. Verifica que exista public/index.html.')
  }

  res.sendFile(indexPath)
})

function tieneSSLValido() {
  return Boolean(SSL_KEY_PATH && SSL_CERT_PATH && fs.existsSync(SSL_KEY_PATH) && fs.existsSync(SSL_CERT_PATH))
}

function crearServidorPrincipal() {
  if (SSL_ENABLED && tieneSSLValido()) {
    const sslOptions = {
      key: fs.readFileSync(SSL_KEY_PATH),
      cert: fs.readFileSync(SSL_CERT_PATH)
    }

    return {
      server: https.createServer(sslOptions, app),
      protocol: 'https'
    }
  }

  if (SSL_ENABLED) {
    console.log('SSL_ENABLED está activo, pero no se encontraron los certificados.')
    console.log(`SSL_KEY_PATH: ${SSL_KEY_PATH || 'No configurado'}`)
    console.log(`SSL_CERT_PATH: ${SSL_CERT_PATH || 'No configurado'}`)
    console.log('El servidor iniciará en HTTP. Para copiar imagen desde otra PC necesitas HTTPS con certificado válido o confiable.')
  }

  return {
    server: http.createServer(app),
    protocol: 'http'
  }
}

const principal = crearServidorPrincipal()
const server = principal.server
const PROTOCOL = principal.protocol

server.listen(PORT, HOST, () => {
  console.log('========================================')
  console.log('Servidor activo')
  console.log(`Modo: ${PROTOCOL.toUpperCase()}`)
  console.log(`Local: ${PROTOCOL}://localhost:${PORT}`)
  console.log(`Red: ${PROTOCOL}://${LAN_IP}:${PORT}`)
  console.log(`Health local: ${PROTOCOL}://localhost:${PORT}/api/health`)
  console.log(`Health red: ${PROTOCOL}://${LAN_IP}:${PORT}/api/health`)
  console.log(`Logo principal: ${PROTOCOL}://${LAN_IP}:${PORT}/imagenes/Ary%20Logo%20A%20%281%29.png`)
  console.log(`Logo alterno: ${PROTOCOL}://${LAN_IP}:${PORT}/imagenes/ary.logo.png`)
  console.log(`Pipas promedios: ${PROTOCOL}://${LAN_IP}:${PORT}/api/pipas/promedios`)
  console.log(`Pipas compras: ${PROTOCOL}://${LAN_IP}:${PORT}/api/pipas/compras`)
  console.log(`Costos compras: ${PROTOCOL}://${LAN_IP}:${PORT}/api/costos/compras`)
  console.log(`Costos página: ${PROTOCOL}://${LAN_IP}:${PORT}/costos.html`)
  console.log(`Public: ${PUBLIC_DIR}`)
  if (PROTOCOL === 'https') {
    console.log(`Certificado: ${SSL_CERT_PATH}`)
    console.log(`Llave: ${SSL_KEY_PATH}`)
  }
  console.log('========================================')
})

if (PROTOCOL === 'https' && HTTP_PORT > 0 && HTTP_PORT !== PORT) {
  const redirectApp = express()

  redirectApp.use((req, res) => {
    const host = req.headers.host ? req.headers.host.replace(/:\d+$/, `:${PORT}`) : `${LAN_IP}:${PORT}`
    res.redirect(301, `https://${host}${req.url}`)
  })

  const redirectServer = http.createServer(redirectApp)

  redirectServer.listen(HTTP_PORT, HOST, () => {
    console.log(`Redirección HTTP activa: http://${LAN_IP}:${HTTP_PORT} -> https://${LAN_IP}:${PORT}`)
  })

  redirectServer.on('error', error => {
    console.log('ERROR AL INICIAR REDIRECCIÓN HTTP:', error.message)
  })
}

server.on('error', error => {
  console.log('ERROR AL INICIAR SERVIDOR:', error)

  if (error.code === 'EADDRINUSE') {
    console.log(`El puerto ${PORT} ya está ocupado`)
  }

  if (error.code === 'EACCES') {
    console.log(`No tienes permiso para usar el puerto ${PORT}`)
  }
})

process.on('uncaughtException', error => {
  console.log('ERROR NO CONTROLADO:', error)
})

process.on('unhandledRejection', error => {
  console.log('PROMESA RECHAZADA:', error)
})

setInterval(() => {}, 1000 * 60 * 60)
