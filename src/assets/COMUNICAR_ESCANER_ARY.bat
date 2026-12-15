@echo off
setlocal DisableDelayedExpansion
title Instalacion Canon ARY 0.2.70
set "ARY_CANON_BAT=%~f0"
set "ARY_CANON_ARGS=%~1"
echo === INSTALADOR CANON ARY 0.2.70 ===
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; try { $s=[IO.File]::ReadAllText($env:ARY_CANON_BAT); $a=[regex]::Split($s,'(?m)^# ARY_INSTALLER\r?$'); $b=[regex]::Split($a[1],'(?m)^# ARY_WORKER\r?$'); if($a.Count -ne 2 -or $b.Count -ne 2){throw 'Archivo incompleto'}; & ([scriptblock]::Create($b[0])); exit 0 } catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }"
set "ARY_EXIT=%errorlevel%"
if not "%ARY_EXIT%"=="0" echo ERROR: No se confirmo la operacion. Copia el mensaje de arriba.
pause
exit /b %ARY_EXIT%
# ARY_INSTALLER
$ErrorActionPreference='Stop'
$mode=$env:ARY_CANON_ARGS
if($mode -and $mode -notin @('/instalar','/estado','/desinstalar')){throw 'Opciones: /instalar, /estado, /desinstalar'}
$origin='https://sistemaary:28080'
$installVersion='0.2.70'
$dir=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'SistemaARY-CanonAgent'
$worker=Join-Path $dir 'agente.ps1'
$launcher=Join-Path $dir 'iniciar.vbs'
$originFile=Join-Path $dir 'origin.txt'
$versionFile=Join-Path $dir 'version.txt'
$exe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$wscript=Join-Path $env:SystemRoot 'System32\wscript.exe'
$startup=Join-Path ([Environment]::GetFolderPath('CommonStartup')) 'Sistema ARY - Agente Canon.lnk'
$protocol='HKLM:\Software\Classes\arys-canon'
$task='Sistema ARY - Agente Canon'
$command='"'+$wscript+'" //Nologo "'+$launcher+'"'
$utf8=New-Object System.Text.UTF8Encoding($false)
function Is-Admin {
 $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
 return ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function Local-Request([string]$route,[bool]$withOrigin){
 $r=[Net.HttpWebRequest]::Create('http://127.0.0.1:8791'+$route)
 $r.Proxy=$null;$r.Timeout=3500;$r.ReadWriteTimeout=3500
 if($withOrigin){$r.Headers['Origin']=$origin;$r.Headers['X-ARY-Scanner']='1'}
 $response=$r.GetResponse()
 try{$reader=New-Object IO.StreamReader($response.GetResponseStream());try{return ($reader.ReadToEnd()|ConvertFrom-Json)}finally{$reader.Dispose()}}finally{$response.Dispose()}
}
function Port-Open {
 $tcp=New-Object Net.Sockets.TcpClient
 try{$ar=$tcp.BeginConnect('127.0.0.1',8791,$null,$null);if(-not $ar.AsyncWaitHandle.WaitOne(300)){return $false};$tcp.EndConnect($ar);return $true}catch{return $false}finally{$tcp.Dispose()}
}
function Confirm-Local {
 try{$h=Local-Request '/health' $false;return ($h.ok -eq $true -and $h.agent -eq 'Canon ARY')}catch{return $false}
}
function Current-Install {
 try{return ((Test-Path -LiteralPath $worker) -and (Test-Path -LiteralPath $launcher) -and (Test-Path -LiteralPath $startup) -and ([IO.File]::ReadAllText($versionFile).Trim() -eq $installVersion) -and ([IO.File]::ReadAllText($originFile).Trim() -ceq $origin) -and ((Get-Item -LiteralPath (Join-Path $protocol 'shell\open\command')).GetValue('') -eq $command))}catch{return $false}
}
function Stop-InstalledWorker {
 $old=Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
 if($old){Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue;Unregister-ScheduledTask -TaskName $task -Confirm:$false}
 Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object {$_.CommandLine -and $_.CommandLine.IndexOf(('"'+$worker+'"'),[StringComparison]::OrdinalIgnoreCase) -ge 0} | ForEach-Object {Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue}
}
function Register-CanonProtocol {
 if((Test-Path -LiteralPath $protocol) -and ((Get-Item -LiteralPath $protocol).GetValue('') -ne 'URL:Sistema ARY Canon')){throw 'El protocolo arys-canon pertenece a otra aplicacion.'}
 New-Item -Path $protocol -Force | Out-Null
 Set-Item -LiteralPath $protocol -Value 'URL:Sistema ARY Canon'
 New-ItemProperty -LiteralPath $protocol -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
 New-Item -Path (Join-Path $protocol 'shell\open\command') -Force | Out-Null
 Set-Item -LiteralPath (Join-Path $protocol 'shell\open\command') -Value $command
}
function Start-InteractiveAgent {
 if(-not (Port-Open)){Start-Process -FilePath $wscript -ArgumentList @('//Nologo',('"'+$launcher+'"')) | Out-Null}
 for($i=0;$i -lt 30 -and -not (Port-Open);$i++){Start-Sleep -Milliseconds 300}
 if(-not (Confirm-Local)){throw 'El agente no responde en 8791. Revisa el registro de Windows en %LOCALAPPDATA%\ARY\CanonEquipo\agente.log.'}
 Write-Host 'AGENTE ACTIVO EN SEGUNDO PLANO.' -ForegroundColor Green
 try{$d=Local-Request '/status' $true;Write-Host ('Canon detectado: '+$d.name) -ForegroundColor Green}catch{Write-Host ('Agente activo, Canon no confirmado: '+$_.Exception.Message) -ForegroundColor Yellow}
}
if($mode -eq '/estado'){
 Write-Host ('Instalacion: '+(Current-Install))
 Write-Host ('Carpeta: '+$dir)
 Write-Host ('Inicio automatico: '+(Test-Path -LiteralPath $startup))
 Write-Host ('Agente activo: '+(Confirm-Local))
 try{$d=Local-Request '/status' $true;Write-Host ('Canon: '+$d.name)}catch{Write-Host $_.Exception.Message -ForegroundColor Yellow}
 return
}
if($mode -ne '/desinstalar' -and (Current-Install) -and -not (Is-Admin)){
 Start-InteractiveAgent
 Write-Host 'Ya estaba instalado. No necesitas volver a ejecutar este BAT.' -ForegroundColor Green
 return
}
if(-not (Is-Admin)){
 if($mode -ne '/desinstalar' -and (Port-Open) -and -not (Test-Path -LiteralPath $worker)){throw 'Cierra primero el agente temporal anterior. No se detendran otros procesos.'}
 Write-Host 'Acepta la autorizacion de administrador de Windows para instalar el agente.'
 $path64=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($env:ARY_CANON_BAT))
 $action=if($mode -eq '/desinstalar'){'/desinstalar'}else{'/instalar'}
 $child='$ErrorActionPreference=''Stop''; $env:ARY_CANON_BAT=[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('''+$path64+''')); $env:ARY_CANON_ARGS='''+$action+'''; try { $s=[IO.File]::ReadAllText($env:ARY_CANON_BAT); $a=[regex]::Split($s,''(?m)^# ARY_INSTALLER\r?$''); $b=[regex]::Split($a[1],''(?m)^# ARY_WORKER\r?$''); if($a.Count -ne 2 -or $b.Count -ne 2){throw ''Archivo incompleto''}; & ([scriptblock]::Create($b[0])); exit 0 } catch { Write-Host $_.Exception.Message -ForegroundColor Red; Read-Host ''Presiona Enter''; exit 1 }'
 $encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($child))
 $proc=Start-Process -FilePath $exe -ArgumentList @('-NoLogo','-NoProfile','-EncodedCommand',$encoded) -Verb RunAs -PassThru -Wait
 if($proc.ExitCode -ne 0){throw ('La instalacion administrativa fallo. Codigo '+$proc.ExitCode)}
 if($mode -eq '/desinstalar'){Write-Host 'Desinstalado.';return}
 if(-not (Current-Install)){throw 'Windows no registro todos los archivos o el inicio automatico. No se completo la instalacion.'}
 Start-InteractiveAgent
 Write-Host 'INSTALACION COMPLETA. Puedes cerrar esta ventana.' -ForegroundColor Green
 return
}
# Administrative setup only. The scanner process runs with the signed-in user's permissions.
if($mode -eq '/desinstalar'){
 Stop-InstalledWorker
 if(Test-Path -LiteralPath $startup){Remove-Item -LiteralPath $startup -Force}
 if((Test-Path -LiteralPath $protocol) -and (Get-Item -LiteralPath $protocol).GetValue('') -eq 'URL:Sistema ARY Canon'){Remove-Item -LiteralPath $protocol -Recurse -Force}
 foreach($f in @($worker,$launcher,$originFile,$versionFile)){if(Test-Path -LiteralPath $f){Remove-Item -LiteralPath $f -Force}}
 Write-Host 'Agente desinstalado. No se modificaron controladores, SQL ni firewall.'
 return
}
if(-not (Test-Path -LiteralPath $wscript)){throw 'Windows Script Host no esta disponible. Solicita a TI revisar los componentes de Windows.'}
if((Test-Path -LiteralPath $protocol) -and ((Get-Item -LiteralPath $protocol).GetValue('') -ne 'URL:Sistema ARY Canon')){throw 'Conflicto con el protocolo de otra aplicacion.'}
if(Test-Path -LiteralPath $worker){Stop-InstalledWorker}
if(Port-Open){throw 'Puerto 8791 ocupado. Cierra el agente temporal anterior y vuelve a instalar.'}
if(Test-Path -LiteralPath $dir){
 $unknown=Get-ChildItem -LiteralPath $dir -Force | Where-Object {$_.Name -notin @('agente.ps1','iniciar.vbs','origin.txt','version.txt')}
 if($unknown){throw 'Hay archivos no reconocidos en la carpeta. Solicita a TI revisarla.'}
}
$raw=[IO.File]::ReadAllText($env:ARY_CANON_BAT)
$parts=[regex]::Split($raw,'(?m)^# ARY_WORKER\r?$')
if($parts.Count -ne 2){throw 'Archivo de agente incompleto'}
[void][IO.Directory]::CreateDirectory($dir)
[IO.File]::WriteAllText($worker,$parts[1],$utf8)
[IO.File]::WriteAllText($originFile,$origin,$utf8)
$vbs=@'
Set shell = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
dir = fs.GetParentFolderName(WScript.ScriptFullName)
exe = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe"
cmd = Chr(34) & exe & Chr(34) & " -NoLogo -NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File " & Chr(34) & dir & "\agente.ps1" & Chr(34)
WScript.Quit shell.Run(cmd, 0, True)
'@
[IO.File]::WriteAllText($launcher,$vbs,[Text.Encoding]::ASCII)
$shell=New-Object -ComObject WScript.Shell
$link=$shell.CreateShortcut($startup)
$link.TargetPath=$wscript
$link.Arguments='//Nologo "'+$launcher+'"'
$link.WorkingDirectory=$dir
$link.Description='Agente Canon Sistema ARY (inicio de sesion)'
$link.Save()
Register-CanonProtocol
[IO.File]::WriteAllText($versionFile,$installVersion,$utf8)
if(-not (Current-Install)){throw 'No se pudo verificar la instalacion en Program Files y el inicio de Windows.'}
Write-Host ('Archivos instalados: '+$dir) -ForegroundColor Green
Write-Host ('Inicio automatico: '+$startup) -ForegroundColor Green
Write-Host ('Origen: '+$origin) -ForegroundColor Green
Write-Host 'Se iniciara sin consola en la sesion de Windows. Si abriste el BAT como administrador directamente, cierra sesion y vuelve a entrar para probarlo con permisos normales.'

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
    # High-resolution grayscale, with a driver-compatible fallback.
    Set-WiaValue $item 6149 0 $false
    Set-WiaValue $item 6150 0 $false
    try {
        Set-WiaValue $item 6147 600 $true
        Set-WiaValue $item 6148 600 $true
        Set-WiaValue $item 6151 4960 $true
        Set-WiaValue $item 6152 7000 $true
    } catch {
        Set-WiaValue $item 6147 300 $true
        Set-WiaValue $item 6148 300 $true
        Set-WiaValue $item 6151 2480 $true
        Set-WiaValue $item 6152 3500 $true
    }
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
            Send-Json $stream 200 @{name=$d.Name;installed=$true;version='0.2.70'} $true; return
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
