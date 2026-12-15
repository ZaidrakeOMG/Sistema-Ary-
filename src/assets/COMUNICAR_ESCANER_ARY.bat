@echo off
setlocal DisableDelayedExpansion
set "ARY_CANON_BAT=%~f0"
set "ARY_CANON_ARGS=%~1"
title Comunicar escaner - Sistema ARY
powershell.exe -NoLogo -NoProfile -Command "$raw=[IO.File]::ReadAllText($env:ARY_CANON_BAT); $p=[regex]::Split($raw,'(?m)^# ARY_INSTALLER\r?$'); if($p.Length -ne 2){throw 'BAT incompleto'}; $b=[regex]::Split($p[1],'(?m)^# ARY_WORKER\r?$'); if($b.Length -ne 2){throw 'BAT incompleto'}; & ([scriptblock]::Create($b[0]))"
set "ARY_EXIT=%errorlevel%"
if not "%ARY_EXIT%"=="0" echo No se completo la operacion. Revisa el mensaje anterior.
pause
exit /b %ARY_EXIT%
# ARY_INSTALLER
$ErrorActionPreference='Stop'
$mode=$env:ARY_CANON_ARGS
if($mode -and $mode -notin @('/estado','/desinstalar','/instalar')){throw 'Opciones: /estado, /desinstalar, /instalar.'}
$exe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$wscript=Join-Path $env:SystemRoot 'System32\wscript.exe'
$dir=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'SistemaARY-CanonAgent'
$task='Sistema ARY - Agente Canon'
$protocol='HKLM:\Software\Classes\arys-canon'
$origin='https://sistemaary:28080'
$installVersion='0.2.59'
$utf8=New-Object System.Text.UTF8Encoding($false)
$worker=Join-Path $dir 'agente.ps1'
$launcher=Join-Path $dir 'iniciar.vbs'
$originPath=Join-Path $dir 'origin.txt'
$versionPath=Join-Path $dir 'version.txt'
$protocolCommand='"'+$wscript+'" //B //Nologo "'+$launcher+'" "%1"'
function Is-Admin {
 $p=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
 return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function Request-Local([string]$route,[bool]$withOrigin){
 $r=[Net.HttpWebRequest]::Create('http://127.0.0.1:8791'+$route);$r.Proxy=$null;$r.Timeout=7000;$r.ReadWriteTimeout=7000
 if($withOrigin){$r.Headers['Origin']=$origin;$r.Headers['X-ARY-Scanner']='1'}
 $resp=$r.GetResponse();try{$reader=New-Object IO.StreamReader($resp.GetResponseStream());try{return ($reader.ReadToEnd()|ConvertFrom-Json)}finally{$reader.Dispose()}}finally{$resp.Dispose()}
}
function Port-Open {
 $tcp=New-Object Net.Sockets.TcpClient
 try{$a=$tcp.BeginConnect('127.0.0.1',8791,$null,$null);if(-not $a.AsyncWaitHandle.WaitOne(500)){return $false};$tcp.EndConnect($a);return $true}catch{return $false}finally{$tcp.Close()}
}

function Register-CanonProtocol {
 if(Test-Path -LiteralPath $protocol){
  $current=(Get-Item -LiteralPath $protocol).GetValue('')
  if($current -ne 'URL:Sistema ARY Canon'){throw 'El protocolo arys-canon ya pertenece a otra aplicacion.'}
 }
 New-Item -Path $protocol -Force | Out-Null
 Set-Item -LiteralPath $protocol -Value 'URL:Sistema ARY Canon'
 New-ItemProperty -LiteralPath $protocol -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
 $key=Join-Path $protocol 'shell\open\command'
 New-Item -Path $key -Force | Out-Null
 Set-Item -LiteralPath $key -Value $protocolCommand
}
function Has-CanonProtocol {
 try{return ((Get-Item -LiteralPath (Join-Path $protocol 'shell\open\command') -ErrorAction Stop).GetValue('') -eq $protocolCommand)}catch{return $false}
}
function Current-Install {
 try{return ((Test-Path -LiteralPath $launcher) -and (Test-Path -LiteralPath $worker) -and ([IO.File]::ReadAllText($originPath).Trim() -ceq $origin) -and ([IO.File]::ReadAllText($versionPath).Trim() -eq $installVersion) -and (Has-CanonProtocol))}catch{return $false}
}
function Stop-InstalledWorker {
 $existing=Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
 if($existing){Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue}
 Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf(('"'+$worker+'"'),[StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
 for($i=0;$i -lt 10 -and (Port-Open);$i++){Start-Sleep -Milliseconds 300}
}
function Start-InteractiveAgent {
 if(-not (Port-Open)){Start-Process -FilePath $wscript -ArgumentList @('//B','//Nologo',('"'+$launcher+'"'))}
 for($i=0;$i -lt 20 -and -not (Port-Open);$i++){Start-Sleep -Milliseconds 500}
}
function Confirm-Local {
 try{$h=Request-Local '/health' $false;return ($h.ok -eq $true -and $h.agent -eq 'Canon ARY')}catch{return $false}
}

Write-Host '=== COMUNICAR ESCANER | SISTEMA ARY ===' -ForegroundColor Cyan
if($mode -eq '/estado'){
 try{$t=Get-ScheduledTask -TaskName $task -ErrorAction Stop;Write-Host ('Tarea Windows: '+$t.State)}catch{Write-Host 'No se pudo consultar la tarea.'}
 Write-Host ('Archivos instalados: '+(Test-Path -LiteralPath $worker))
 try{$h=Request-Local '/health' $false;Write-Host ('Agente local: '+$h.agent);$d=Request-Local '/status' $true;Write-Host ('Canon conectado: '+$d.name) -ForegroundColor Green}catch{Write-Host ('Conexion no confirmada: '+$_.Exception.Message) -ForegroundColor Yellow}
 Write-Host ('Registro: '+(Join-Path $env:LOCALAPPDATA 'ARY\CanonEquipo\agente.log'));exit 0
}
# Reuse the installed agent without elevation. A working legacy agent is not forcibly stopped.
if($mode -ne '/desinstalar' -and (Current-Install)){
 Write-Host 'El agente ya esta instalado. No se requiere descargar ni instalar otra vez.'
 if(Confirm-Local){try{$d=Request-Local '/status' $true;Write-Host ('Canon conectado: '+$d.name) -ForegroundColor Green;exit 0}catch{Write-Host 'Agente activo. Revisa USB, WIA y que el origen autorizado sea HTTPS.' -ForegroundColor Yellow;exit 0}}
 if(Port-Open){throw 'El puerto 8791 esta ocupado por otro proceso. Solicita a TI revisar el agente anterior.'}
 if(-not (Is-Admin)){
  Start-InteractiveAgent
  if(Confirm-Local){Write-Host 'Agente iniciado en segundo plano. Regresa al portal.' -ForegroundColor Green;exit 0}
  throw 'El agente no inicio. Revisa el registro local o solicita a TI revisar WIA.'
 }
}
if($mode -ne '/desinstalar' -and (Port-Open) -and -not (Test-Path -LiteralPath $worker)){
 if(Confirm-Local){throw 'Cierra la ventana del agente Canon temporal anterior y ejecuta este instalador otra vez para dejarlo en segundo plano con HTTPS.'}
 throw 'El puerto 8791 esta ocupado por otro proceso. Solicita a TI revisar el puerto; no se detendra ningun proceso automaticamente.'
}
if(-not (Is-Admin)){
 Write-Host 'Windows solicitara autorizacion de administrador para registrar el agente en este equipo.'
 # Only elevate installation; the worker runs in the user's interactive session with limited privileges.
 $file64=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($env:ARY_CANON_BAT))
 $action=if($mode -eq '/desinstalar'){'/desinstalar'}else{'/instalar'}
 $cmd='$env:ARY_CANON_BAT=[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('''+$file64+''')); $env:ARY_CANON_ARGS='''+$action+'''; $raw=[IO.File]::ReadAllText($env:ARY_CANON_BAT); $p=[regex]::Split($raw,''(?m)^# ARY_INSTALLER\r?$''); $b=[regex]::Split($p[1],''(?m)^# ARY_WORKER\r?$''); try { & ([scriptblock]::Create($b[0])); exit 0 } catch { Write-Host $_.Exception.Message -ForegroundColor Red; Read-Host ''Presiona Enter''; exit 1 }'
 $encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))
 $process=Start-Process -FilePath $exe -ArgumentList @('-NoLogo','-NoProfile','-EncodedCommand',$encoded) -Verb RunAs -Wait -PassThru
 if($process.ExitCode -ne 0){throw ('Instalacion no completada. Codigo '+$process.ExitCode)}
 if($mode -eq '/desinstalar'){Write-Host 'Agente de equipo desinstalado.';exit 0}
 Write-Host 'Instalacion registrada. Comprobando el agente local...'
 Start-InteractiveAgent
 try{$h=Request-Local '/health' $false;Write-Host ('Agente activo: '+$h.agent);$d=Request-Local '/status' $true;Write-Host ('Canon conectado: '+$d.name) -ForegroundColor Green}catch{Write-Host 'Si el agente no aparece, cierra sesion de Windows y vuelve a entrar. Revisa USB y WIA.' -ForegroundColor Yellow}
 exit 0
}
# Administrative installation only. Do not start the WIA worker with an elevated token.
if($mode -eq '/desinstalar'){
 if(Has-CanonProtocol){Remove-Item -LiteralPath $protocol -Recurse -Force}
 $existing=Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
 if($existing){Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue;Unregister-ScheduledTask -TaskName $task -Confirm:$false}
 # The launcher may have a child process. Stop only the installed worker, not other scanners or applications.
 Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf(('"'+$worker+'"'),[StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
 if(Test-Path -LiteralPath $dir){foreach($name in @('agente.ps1','iniciar.vbs','origin.txt','version.txt')){ $f=Join-Path $dir $name;if(Test-Path -LiteralPath $f){Remove-Item -LiteralPath $f -Force}};if(-not (Get-ChildItem -LiteralPath $dir -Force)){Remove-Item -LiteralPath $dir}}
 Write-Host 'Agente de equipo desinstalado. No se tocaron documentos, SQL, drivers o firewall.' -ForegroundColor Green;exit 0
}
$existing=Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
if($existing -or (Test-Path -LiteralPath $worker)){Stop-InstalledWorker}
if(Port-Open){throw 'El puerto 8791 esta ocupado. Cierra el agente temporal anterior y vuelve a ejecutar este instalador. No se detendran otros procesos.'}
if(Test-Path -LiteralPath $dir){
 $unexpected=Get-ChildItem -LiteralPath $dir -Force | Where-Object {$_.Name -notin @('agente.ps1','iniciar.vbs','origin.txt','version.txt')}
 if($unexpected){throw 'La carpeta contiene archivos no reconocidos. Solicita a TI revisar la instalacion.'}
 Write-Host 'Actualizando la instalacion anterior y corrigiendo el origen HTTPS.'
}
$raw=[IO.File]::ReadAllText($env:ARY_CANON_BAT);$parts=[regex]::Split($raw,'(?m)^# ARY_WORKER\r?$')
if($parts.Length -ne 2){throw 'Instalador incompleto.'}
[void][IO.Directory]::CreateDirectory($dir)
# Program Files inherits administrator-write/user-read ACLs. No credentials are stored.
[IO.File]::WriteAllText($worker,$parts[1],$utf8)
[IO.File]::WriteAllText($originPath,$origin,$utf8)
# WScript runs the worker without a console and waits so Task Scheduler can supervise it.
$vbs=@'
Set shell = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
dir = fs.GetParentFolderName(WScript.ScriptFullName)
exe = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe"
cmd = Chr(34) & exe & Chr(34) & " -NoLogo -NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File " & Chr(34) & dir & "\agente.ps1" & Chr(34)
WScript.Quit shell.Run(cmd, 0, True)
'@
[IO.File]::WriteAllText($launcher,$vbs,[Text.Encoding]::ASCII)
$action=New-ScheduledTaskAction -Execute $wscript -Argument ('//B //Nologo "'+$launcher+'"') -WorkingDirectory $dir
$trigger=New-ScheduledTaskTrigger -AtLogOn
$principal=New-ScheduledTaskPrincipal -GroupId 'S-1-5-32-545' -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Comunicacion USB Canon LiDE 300 con Sistema ARY. Solo loopback. Se ejecuta en sesion de usuario.' -Force | Out-Null
Register-CanonProtocol
[IO.File]::WriteAllText($versionPath,$installVersion,$utf8)
Write-Host ('Portal autorizado: '+$origin)
Write-Host 'Inicio automatico registrado para los usuarios del equipo.' -ForegroundColor Green
try{Start-ScheduledTask -TaskName $task}catch{Write-Host 'La tarea iniciara al cerrar sesion y volver a entrar.' -ForegroundColor Yellow}
for($i=0;$i -lt 20 -and -not (Port-Open);$i++){Start-Sleep -Milliseconds 500}
try{$h=Request-Local '/health' $false;Write-Host ('Agente activo: '+$h.agent) -ForegroundColor Green;$d=Request-Local '/status' $true;Write-Host ('Canon detectado: '+$d.name) -ForegroundColor Green}catch{Write-Host 'La tarea esta instalada; el escaner aun no se confirma. Cierra sesion y vuelve a entrar, o revisa el driver USB.' -ForegroundColor Yellow}
Write-Host 'Puedes cerrar esta ventana. No se requiere abrir el BAT diariamente. Si se detiene, usa Ejecutar agente desde Sistema ARY.'
Write-Host 'Consulta: COMUNICAR_ESCANER_ARY.bat /estado'
Write-Host 'Desinstala: COMUNICAR_ESCANER_ARY.bat /desinstalar'

# ARY_WORKER
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$utf8 = New-Object System.Text.UTF8Encoding($false)
$ascii = [System.Text.Encoding]::ASCII
$homeDir = Join-Path $env:LOCALAPPDATA 'ARY\CanonEquipo'
[void][IO.Directory]::CreateDirectory($homeDir)
$originFile = Join-Path $PSScriptRoot 'origin.txt'
$port = 8791

function Normalize-Origin([string]$value) {
    $u = $null
    if (-not [Uri]::TryCreate($value.Trim(), [UriKind]::Absolute, [ref]$u) -or
        $u.Scheme -notin @('http','https') -or $u.UserInfo -or -not $u.Host) {
        throw 'Escribe una direccion HTTP o HTTPS valida.'
    }
    return $u.GetLeftPart([UriPartial]::Authority)
}
function Get-Canon {
    $manager = New-Object -ComObject WIA.DeviceManager
    $found = @()
    foreach ($info in $manager.DeviceInfos) {
        if ([int]$info.Type -ne 1) { continue }
        $name = ''
        foreach ($p in $info.Properties) {
            if ([int]$p.PropertyID -eq 7) { $name = [string]$p.Value; break }
        }
        if ($name -match '(?i)LiDE\s*300') { $found += [pscustomobject]@{ Info=$info; Name=$name } }
    }
    if ($found.Count -ne 1) {
        throw 'WIA no detecta exactamente un Canon LiDE 300. Revisa USB, driver, servicio WIA y cierra IJ Scan Utility.'
    }
    return $found[0]
}
function Set-WiaValue($item, [int]$id, [int]$value, [bool]$required) {
    foreach ($p in $item.Properties) {
        if ([int]$p.PropertyID -eq $id) {
            try { $p.Value = $value } catch { if ($required) { throw } }
            return
        }
    }
    if ($required) { throw "El driver no permite configurar la propiedad WIA $id." }
}
function Capture-Canon {
    $canon = Get-Canon
    $device = $canon.Info.Connect()
    $item = $device.Items.Item(1)
    Set-WiaValue $item 6146 2 $false
    Set-WiaValue $item 6147 300 $true
    Set-WiaValue $item 6148 300 $true
    Set-WiaValue $item 6149 0 $false
    Set-WiaValue $item 6150 0 $false
    Set-WiaValue $item 6151 2480 $false
    Set-WiaValue $item 6152 3500 $false
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('ary-canon-' + [Guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($dir)
    try {
        $raw = Join-Path $dir 'capture.raw'
        $png = Join-Path $dir 'capture.png'
        try { $image = $item.Transfer('{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}') }
        catch { $image = $item.Transfer('{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}') }
        $image.SaveFile($raw)
        Add-Type -AssemblyName System.Drawing
        $bitmap = [Drawing.Image]::FromFile($raw)
        try { $bitmap.Save($png, [Drawing.Imaging.ImageFormat]::Png) }
        finally { $bitmap.Dispose() }
        if ((Get-Item -LiteralPath $png).Length -gt 25MB) { throw 'La imagen supera 25 MiB.' }
        return ,([IO.File]::ReadAllBytes($png))
    } finally { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
}
function Read-Line($stream) {
    $bytes = New-Object 'System.Collections.Generic.List[byte]'
    while ($bytes.Count -lt 8192) {
        $b = $stream.ReadByte()
        if ($b -eq -1) { throw 'Conexion cerrada.' }
        if ($b -eq 10) { return $ascii.GetString($bytes.ToArray()).TrimEnd([char]13) }
        $bytes.Add([byte]$b)
    }
    throw 'Encabezado demasiado largo.'
}
function Send-Response($stream, [int]$code, [string]$type, [byte[]]$body, [bool]$cors) {
    $reason = switch ($code) { 200 {'OK'} 204 {'No Content'} 400 {'Bad Request'} 403 {'Forbidden'} 404 {'Not Found'} 405 {'Method Not Allowed'} 503 {'Service Unavailable'} default {'Error'} }
    if ($null -eq $body) { $body = [byte[]]@() }
    $head = "HTTP/1.1 $code $reason`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nConnection: close`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`n"
    if ($cors) {
        $head += "Access-Control-Allow-Origin: $origin`r`nVary: Origin`r`nAccess-Control-Allow-Methods: GET, POST, OPTIONS`r`nAccess-Control-Allow-Headers: X-ARY-Scanner`r`nAccess-Control-Allow-Private-Network: true`r`n"
    }
    $head += "`r`n"
    $headBytes = $ascii.GetBytes($head)
    $stream.Write($headBytes,0,$headBytes.Length)
    if ($body.Length) { $stream.Write($body,0,$body.Length) }
    $stream.Flush()
}
function Send-Json($stream,[int]$code,$data,[bool]$cors) {
    $body = $utf8.GetBytes((ConvertTo-Json -InputObject $data -Compress))
    Send-Response $stream $code 'application/json; charset=utf-8' $body $cors
}
function Handle-Request($stream) {
    $line = Read-Line $stream
    if ($line -notmatch '^(GET|POST|OPTIONS) (/status|/scan|/health) HTTP/1\.[01]$') {
        Send-Json $stream 404 @{error='Ruta no disponible.'} $false; return
    }
    $method = $Matches[1]; $route = $Matches[2]
    $headers = @{}; $total = 0
    for ($i=0; $i -lt 80; $i++) {
        $line = Read-Line $stream
        if ($line -eq '') { break }
        $total += $line.Length
        if ($total -gt 16384 -or $line -notmatch '^([A-Za-z0-9-]+):\s*(.*)$') { throw 'Encabezado invalido.' }
        $key = $Matches[1].ToLowerInvariant(); $value = $Matches[2].Trim()
        if ($headers.ContainsKey($key)) { throw 'Encabezado repetido.' }
        $headers[$key] = $value
    }
    if ($line -ne '') { throw 'Demasiados encabezados.' }
    if ($headers['host'] -cne '127.0.0.1:8791') { Send-Json $stream 403 @{error='Host no autorizado.'} $false; return }
    if ($headers['transfer-encoding'] -or ($headers['content-length'] -and $headers['content-length'] -ne '0')) { Send-Json $stream 400 @{error='No se acepta cuerpo de solicitud.'} $false; return }
    if ($route -eq '/health' -and $method -eq 'GET' -and -not $headers['origin']) { Send-Json $stream 200 @{ok=$true;agent='Canon ARY'} $false; return }
    if ($headers['origin'] -cne $origin) {
        Write-Host ('Origen rechazado: ' + $headers['origin']) -ForegroundColor Yellow
        Send-Json $stream 403 @{error='Origen no autorizado. Reconfigura el BAT.'} $false; return
    }
    if ($method -eq 'OPTIONS' -and $route -in @('/status','/scan')) {
        Send-Response $stream 204 'text/plain' ([byte[]]@()) $true; return
    }
    if ($headers['x-ary-scanner'] -ne '1') { Send-Json $stream 403 @{error='Solicitud no autorizada.'} $true; return }
    try {
        if ($route -eq '/status' -and $method -eq 'GET') {
            $d = Get-Canon
            Send-Json $stream 200 @{name=$d.Name;installed=$true} $true; return
        }
        if ($route -eq '/scan' -and $method -eq 'POST') {
            Write-Host 'Escaneando documento...' -ForegroundColor Cyan
            $bytes = Capture-Canon
            Send-Response $stream 200 'image/png' $bytes $true
            Write-Host 'Captura enviada a la vista previa de Sistema ARY.' -ForegroundColor Green
            return
        }
        Send-Json $stream 405 @{error='Metodo no permitido.'} $true
    } catch {
        Write-Host ('Canon: ' + $_.Exception.Message) -ForegroundColor Yellow
        Send-Json $stream 503 @{error='No se pudo acceder al Canon por WIA. Revisa USB, driver WIA y el registro local.';installed=$true} $true
    }
}

try { Start-Transcript -Path (Join-Path $homeDir 'agente.log') -Force | Out-Null } catch {}
Write-Host '=== AGENTE AUTOMATICO CANON LiDE 300 | SISTEMA ARY ===' -ForegroundColor Cyan
Write-Host 'Agente local USB. No solicita credenciales SQL ni cambia el firewall.'
try {
    $origin = Normalize-Origin ([IO.File]::ReadAllText($originFile))
    $listener = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
    $listener.ExclusiveAddressUse=$true
    try { $listener.Start(8) } catch {
        try {
            $r=[Net.HttpWebRequest]::Create('http://127.0.0.1:8791/health');$r.Proxy=$null;$r.Timeout=3000;$r.ReadWriteTimeout=3000
            $resp=$r.GetResponse()
            try{$reader=New-Object IO.StreamReader($resp.GetResponseStream());try{$h=$reader.ReadToEnd()|ConvertFrom-Json}finally{$reader.Dispose()}}finally{$resp.Dispose()}
            if($h.ok -eq $true -and $h.agent -eq 'Canon ARY'){Write-Host 'El agente Canon ARY ya esta activo.';exit 0}
        } catch {}
        throw 'El puerto 8791 esta ocupado. Revisa el agente anterior; no se detendra ningun proceso automaticamente.'
    }
    try {
        Write-Host ('Portal autorizado: ' + $origin)
        Write-Host 'Agente activo: http://127.0.0.1:8791/health' -ForegroundColor Green
        try { $d = Get-Canon; Write-Host ('Canon detectado: ' + $d.Name) -ForegroundColor Green }
        catch { Write-Host $_.Exception.Message -ForegroundColor Yellow; Write-Host 'Puedes conectar el USB ahora y volver a comprobar desde ARY.' }
        Write-Host 'Agente ARY registrado en el Programador de tareas.'
        while ($true) {
            if (-not $listener.Pending()) { Start-Sleep -Milliseconds 250; continue }
            $client = $listener.AcceptTcpClient()
            try {
                $client.ReceiveTimeout = 5000; $client.SendTimeout = 10000
                $stream = $client.GetStream()
                Handle-Request $stream
            } catch { Write-Host ('Conexion local: ' + $_.Exception.Message) -ForegroundColor DarkGray }
            finally { $client.Close() }
        }
    } finally { $listener.Stop() }
} catch { Write-Host ('ERROR: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }

try { Stop-Transcript | Out-Null } catch {}
