-- SQL Server 2008 R2. Exclusivamente lectura.
-- Parámetros de tipo int: @desde y @hasta, codificados AAMM.
-- No ejecutar como sa. Usar conexión autorizada de solo lectura.
-- Las bajas globales se excluyen; los casos ambiguos pasan a revisión.
SELECT
    c.NoCliente, c.NombreCompleto,
    v.NoVehiculo, v.NoTarjeta, v.Modelo, v.Placas,
    v.NumeroEconomico, v.FechaExpiracion,
    CASE WHEN v.TipoTarjeta = 'C' AND v.NoTarjeta > 0
              AND s.Confirmado = 1 THEN 'INCLUIR'
         ELSE 'REVISAR' END AS Resultado,
    CASE WHEN v.TipoTarjeta IS NULL OR v.TipoTarjeta <> 'C'
         THEN 'Tipo de tarjeta sin validar'
         WHEN v.NoTarjeta IS NULL OR v.NoTarjeta <= 0
         THEN 'Numero de tarjeta sin confirmar'
         WHEN s.Confirmado = 0
         THEN 'Sin coincidencia de cliente y vehiculo sin baja por estacion'
         ELSE '' END AS Motivo
FROM [Polaris].[dbo].[Vehiculos] v
INNER JOIN [Polaris].[dbo].[Clientes] c
    ON c.NoCliente = v.NoCliente
CROSS APPLY (
    SELECT CASE WHEN EXISTS (
        SELECT 1
        FROM [Polaris].[dbo].[rClientes] rc
        INNER JOIN [Polaris].[dbo].[rVehiculos] rv
            ON rv.NoCliente = rc.NoCliente
            AND rv.NoEs = rc.NoEs
        WHERE rc.NoCliente = c.NoCliente
          AND rv.NoVehiculo = v.NoVehiculo
          AND rc.Baja = 0 AND rv.Baja = 0
    ) THEN 1 ELSE 0 END AS Confirmado
) s
WHERE c.Autorizado = 1
  AND v.Autorizado = 1
  AND v.FechaExpiracion BETWEEN @desde AND @hasta
  AND v.FechaExpiracion % 100 BETWEEN 1 AND 12
ORDER BY v.FechaExpiracion, c.NoCliente, v.NoVehiculo;
