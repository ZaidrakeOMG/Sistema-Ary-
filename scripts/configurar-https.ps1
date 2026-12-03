# Create a LOCAL server certificate; no keys are ever committed.
param([switch]$Renovar,[string]$Nombre='', [string]$Enlace='', [int]$Puerto=0,[switch]$Automatico)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$dir=Join-Path $root '.ary-local'
$config=Join-Path $dir 'tls.json'
if ((Test-Path $config) -and -not $Renovar) { Write-Host 'HTTPS ya configurado. Usa -Renovar para emitir otro certificado.'; exit 0 }
$nombre=if($Automatico){$Nombre.Trim()}else{(Read-Host 'IP o nombre DNS EXACTO que usaran los usuarios (sin https ni puerto)').Trim()}
$ip=$null
$isIp=[Net.IPAddress]::TryParse($nombre,[ref]$ip)
if (-not $isIp -and $nombre -notmatch '^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$') { throw 'Nombre DNS invalido.' }
if ($isIp -and $ip.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork) { throw 'Usa IPv4 para esta configuracion de Windows.' }
if ($isIp) { $nombre=$ip.ToString() }
$bind=if($Automatico){$Enlace.Trim()}elseif($isIp){$nombre}else{(Read-Host 'IPv4 de esta VM para escuchar HTTPS').Trim()}
$binding=$null
if (-not [Net.IPAddress]::TryParse($bind,[ref]$binding) -or $binding.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or $binding.ToString() -eq '0.0.0.0') {throw 'Indica una IPv4 local concreta.'}
$bind=$binding.ToString()
if ($bind -ne '127.0.0.1' -and -not (Get-NetIPAddress -AddressFamily IPv4 -IPAddress $bind -ErrorAction SilentlyContinue)) {throw 'La IP de enlace no pertenece a esta maquina.'}
$portText=if($Automatico){[string]$Puerto}else{Read-Host 'Puerto HTTPS [8788]'}
$port=8788
if ($portText -and (-not [int]::TryParse($portText,[ref]$port) -or $port -lt 1024 -or $port -gt 65535)) {throw 'Puerto invalido.'}
$origin='https://'+$nombre+':'+$port
Write-Host ('Se configurara '+$origin+'. Certificado local autofirmado, no CA publica.')
if (-not $Automatico -and (Read-Host 'Escribe SI para continuar') -ne 'SI') {throw 'Cancelado. No se modifico el portal.'}
$openssl=Get-Command openssl.exe -ErrorAction SilentlyContinue
$exe=if($openssl){$openssl.Source}else{Join-Path $env:ProgramFiles 'Git\mingw64\bin\openssl.exe'}
if (-not (Test-Path $exe)){throw 'No se encontro OpenSSL. Instala Git for Windows con OpenSSL o utiliza certificados PEM corporativos.'}
$null=New-Item -ItemType Directory -Path $dir -Force
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $dir '/inheritance:r' '/grant:r' ('*'+$sid+':(OI)(CI)F') '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0){throw 'No se pudo proteger la carpeta TLS.'}
$version=[Guid]::NewGuid().ToString('N')
$folder=Join-Path $dir $version
$null=New-Item -ItemType Directory -Path $folder
$key=Join-Path $folder 'server-key.pem'
$cert=Join-Path $folder 'server-cert.pem'
$public=Join-Path $folder 'server-cert.cer'
$san=if($isIp){'IP:'+$nombre}else{'DNS:'+$nombre}
& $exe req -x509 -newkey rsa:3072 -sha256 -nodes -days 365 -keyout $key -out $cert -subj ('/CN='+$nombre) -addext ('subjectAltName='+$san) -addext 'basicConstraints=critical,CA:FALSE' -addext 'keyUsage=critical,digitalSignature,keyEncipherment' -addext 'extendedKeyUsage=serverAuth'
if ($LASTEXITCODE -ne 0){throw 'No se pudo generar el certificado.'}
& $exe x509 -in $cert -outform DER -out $public
if ($LASTEXITCODE -ne 0){throw 'No se pudo exportar el certificado publico.'}
# Validate before activating. No unencrypted fallback on invalid configuration.
Push-Location $root
try {
 & node --input-type=module -e "import{readFileSync}from'node:fs';import{validateTls}from'./scripts/local-tls.mjs';validateTls(process.argv[1],readFileSync(process.argv[2]),readFileSync(process.argv[3]));" $origin $cert $key
 if($LASTEXITCODE -ne 0){throw 'Validacion TLS fallida.'}
} finally { Pop-Location }
$tmp=Join-Path $dir 'tls.new.json'
@{origin=$origin;bind=$bind;cert=($version+'/server-cert.pem');key=($version+'/server-key.pem');localTrust=$true}|ConvertTo-Json|Set-Content -LiteralPath $tmp -Encoding UTF8
Move-Item -LiteralPath $tmp -Destination $config -Force
Write-Host ('HTTPS preparado: '+$origin)
Write-Host ('Certificado PUBLICO para equipos autorizados: '+$public)
& $exe x509 -in $cert -noout -fingerprint -sha256
Write-Host 'TI debe verificar la huella e instalar solo el certificado publico como confiable en los equipos autorizados. Nunca compartir la llave.'
Write-Host 'Reinicia Sistema ARY con INICIAR_TODO.bat. No se modificaron SQL, .env, firewall ni otros servicios.'
