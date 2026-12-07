<#
  Levanta todo PortalFirma Asset en desarrollo con un solo comando, en UNA pestana de Windows Terminal
  con un panel por servicio.

    .\start-dev.ps1              # tunel BD + api + desktop + asset-admin
    .\start-dev.ps1 -SinAdmin    # no abre asset-admin (la web de soporte, http://localhost:3020)
    .\start-dev.ps1 -SinChannels # no abre asset-channels (integraciones con Meta, http://localhost:3010)
    .\start-dev.ps1 -SinNotary   # no abre asset-notary (la pagina de la notaria, http://localhost:3030)
    .\start-dev.ps1 -SinTunel    # no abre el tunel SSH a la base (si ya lo tienes abierto en otra parte)
    .\start-dev.ps1 -SinPublica  # no abre ngrok (la API queda solo en http://localhost:3000)
    .\start-dev.ps1 -Detener     # cierra la api, la app de escritorio, asset-admin y el tunel
    .\start-dev.ps1 -Simular     # solo muestra lo que haria, sin levantar nada

  Orden de arranque (cada panel espera al anterior, asi no hay errores por llegar antes):
    tunel BD (localhost:15432 -> PostgreSQL del servidor)  ->  ngrok (direccion publica de la api, la pone en api\.env)
    ->  api (http://localhost:3000/v1)  ->  desktop (Electron), asset-admin (http://localhost:3020) y asset-notary (http://localhost:3030)
  asset-channels (http://localhost:3010) comparte el ngrok de la api: su panel «publica meta» le agrega un tunel y deja la
  direccion en asset-channels\.env (URL_PUBLICA); Meta la necesita para el retorno del login y el webhook. Dominio fijo: NGROK_DOMINIO.

  ngrok sirve para lo que pide una direccion https publica en desarrollo (Mercado Libre, avisos de wechatia, feeds de portales).
  Requiere: winget install ngrok.ngrok  y  ngrok config add-authtoken <token>. Dominio fijo gratis: NGROK_DOMINIO en api\.env.
  Si ngrok no esta instalado, avisa y sigue sin direccion publica.

  Si Windows no deja ejecutarlo: powershell -ExecutionPolicy Bypass -File .\start-dev.ps1
  Detalle en desktop/RESUMEN-TECNICO.md (seccion 2) y api/README.md.
#>
param(
  [switch]$SinTunel,
  [switch]$SinPublica,
  [switch]$SinAdmin,
  [switch]$SinChannels,
  [switch]$SinNotary,
  [switch]$Detener,
  [switch]$Simular
)
$ErrorActionPreference = 'Stop'
$Raiz = $PSScriptRoot
$PuertoApi = 3000
$PuertoTunel = 15432
$PuertoAdmin = 3020
# asset-admin (la web de soporte) vive dentro de este repositorio, junto a api y desktop
$CarpetaAdmin = Join-Path $Raiz 'asset-admin'
# asset-channels (integraciones con Meta: WhatsApp, Facebook, Instagram) tambien vive aqui; usa el mismo tunel BD
$PuertoChannels = 3010
$CarpetaChannels = Join-Path $Raiz 'asset-channels'
# asset-notary (la pagina que abre la notaria con el link de una revision notarial): reenvia /api-asset/notary a la api de aqui
$PuertoNotary = 3030
$CarpetaNotary = Join-Path $Raiz 'asset-notary'

function Escuchando([int]$puerto) {
  Get-NetTCPConnection -State Listen -LocalPort $puerto -ErrorAction SilentlyContinue | Select-Object -First 1
}

# Procesos de desarrollo de este repositorio (nest, nodemon, vite, electron, tunel) aunque no tengan puerto
function ProcesosDev {
  Get-CimInstance Win32_Process | Where-Object {
    $_.CommandLine -and $_.CommandLine -like "*$Raiz*" -and
    $_.CommandLine -match 'nest(\.js)?["'' ]+start|nodemon|tools[\/](dev|esperar-api)\.js|scripts[\/](dev|tunel|publica)\.js|ngrok|electron'
  }
}

# Un panel de Windows Terminal: carpeta, titulo y comando
function Panel([string]$titulo, [string]$carpeta, [string]$comando) {
  Write-Host ("  {0,-10} {1}" -f $titulo, $comando) -ForegroundColor Gray
  "-d `"$carpeta`" --title `"$titulo`" --suppressApplicationTitle powershell -NoExit -NoProfile -Command $comando"
}

# ---------------------------------------------------------------- detener
if ($Detener) {
  foreach ($p in @($PuertoApi, $PuertoTunel, $PuertoAdmin, $PuertoChannels, $PuertoNotary)) {
    $c = Escuchando $p
    if ($c) {
      if ($Simular) { Write-Host "  (cerraria el proceso del puerto $p)" -ForegroundColor DarkGray }
      else { taskkill /PID $c.OwningProcess /T /F | Out-Null; Write-Host "  cerrado el proceso del puerto $p" }
    }
  }
  ProcesosDev | ForEach-Object {
    if ($Simular) { Write-Host "  (cerraria $($_.Name) $($_.ProcessId))" -ForegroundColor DarkGray }
    else { taskkill /PID $_.ProcessId /T /F 2>$null | Out-Null }
  }
  # asset-admin: su next dev (y el servidor que levanta) aunque no tengan ya el puerto
  # lo mismo con asset-notary
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -like "*$CarpetaAdmin*" -or $_.CommandLine -like "*$CarpetaNotary*") -and $_.CommandLine -match 'next' } | ForEach-Object {
    if ($Simular) { Write-Host "  (cerraria $($_.Name) $($_.ProcessId) de asset-admin o asset-notary)" -ForegroundColor DarkGray }
    else { taskkill /PID $_.ProcessId /T /F 2>$null | Out-Null }
  }
  # si ngrok dejo la direccion publica en api.env, vuelve a la local
  if (-not $Simular -and (Select-String -Path (Join-Path $Raiz 'api\.env') -Pattern '^API_URL_PUBLICA=https://' -Quiet)) {
    Push-Location (Join-Path $Raiz 'api'); node scripts/publica.js --restaurar; Pop-Location
  }
  # lo mismo con la direccion publica de asset-channels (URL_PUBLICA en su .env)
  if (-not $Simular -and (Test-Path (Join-Path $CarpetaChannels '.env')) -and (Select-String -Path (Join-Path $CarpetaChannels '.env') -Pattern '^URL_PUBLICA=https://.*ngrok' -Quiet)) {
    Push-Location $CarpetaChannels; node scripts/publica.js --restaurar; Pop-Location
  }
  Write-Host 'Listo: servicios de desarrollo detenidos.' -ForegroundColor Green
  exit 0
}

# ---------------------------------------------------------------- revisiones previas
if (-not (Get-Command wt -ErrorAction SilentlyContinue)) {
  Write-Host 'No encontre Windows Terminal (wt). Instalalo desde Microsoft Store: winget install Microsoft.WindowsTerminal' -ForegroundColor Red
  exit 1
}
if (-not (Get-Command yarn -ErrorAction SilentlyContinue)) { Write-Host 'No encontre yarn: npm install -g yarn' -ForegroundColor Red; exit 1 }
if (-not (Test-Path (Join-Path $Raiz 'api\.env'))) { Write-Host 'Falta api\.env (credenciales de desarrollo).' -ForegroundColor Red; exit 1 }
foreach ($d in 'api', 'desktop') {
  if (-not (Test-Path (Join-Path $Raiz "$d\node_modules"))) {
    if ($Simular) { Write-Host "  (instalaria dependencias en $d)" -ForegroundColor DarkGray; continue }
    Write-Host "Instalando dependencias en $d ..." -ForegroundColor Cyan
    Push-Location (Join-Path $Raiz $d); yarn install; $ok = $?; Pop-Location
    if (-not $ok) { Write-Host "yarn install fallo en $d" -ForegroundColor Red; exit 1 }
  }
}

# asset-admin es opcional: si no esta la carpeta o sus dependencias, se avisa y se sigue sin el
$conAdmin = -not $SinAdmin
if ($conAdmin -and -not (Test-Path (Join-Path $CarpetaAdmin 'package.json'))) {
  Write-Host "  admin      no encontre ${CarpetaAdmin}: sigo sin asset-admin" -ForegroundColor Yellow
  $conAdmin = $false
}
if ($conAdmin -and -not (Test-Path (Join-Path $CarpetaAdmin 'node_modules'))) {
  if ($Simular) { Write-Host '  (instalaria dependencias en asset-admin)' -ForegroundColor DarkGray }
  else {
    Write-Host 'Instalando dependencias en asset-admin ...' -ForegroundColor Cyan
    Push-Location $CarpetaAdmin; yarn install; $ok = $?; Pop-Location
    if (-not $ok) { Write-Host 'yarn install fallo en asset-admin: sigo sin el' -ForegroundColor Yellow; $conAdmin = $false }
  }
}

# asset-notary es opcional: si no esta la carpeta o sus dependencias, se avisa y se sigue sin el (no usa .env: va contra localhost:3000)
$conNotary = -not $SinNotary
if ($conNotary -and -not (Test-Path (Join-Path $CarpetaNotary 'package.json'))) {
  Write-Host "  notary     no encontre ${CarpetaNotary}: sigo sin asset-notary" -ForegroundColor Yellow
  $conNotary = $false
}
if ($conNotary -and -not (Test-Path (Join-Path $CarpetaNotary 'node_modules'))) {
  if ($Simular) { Write-Host '  (instalaria dependencias en asset-notary)' -ForegroundColor DarkGray }
  else {
    Write-Host 'Instalando dependencias en asset-notary ...' -ForegroundColor Cyan
    Push-Location $CarpetaNotary; yarn install; $ok = $?; Pop-Location
    if (-not $ok) { Write-Host 'yarn install fallo en asset-notary: sigo sin el' -ForegroundColor Yellow; $conNotary = $false }
  }
}

# asset-channels es opcional: necesita su carpeta, su .env y sus dependencias
$conChannels = -not $SinChannels
if ($conChannels -and -not (Test-Path (Join-Path $CarpetaChannels 'package.json'))) { $conChannels = $false }
if ($conChannels -and -not (Test-Path (Join-Path $CarpetaChannels '.env'))) {
  Write-Host '  channels   falta asset-channels\.env (copia .env.example): sigo sin asset-channels' -ForegroundColor Yellow
  $conChannels = $false
}
if ($conChannels -and -not (Test-Path (Join-Path $CarpetaChannels 'node_modules'))) {
  if ($Simular) { Write-Host '  (instalaria dependencias en asset-channels)' -ForegroundColor DarkGray }
  else {
    Write-Host 'Instalando dependencias en asset-channels ...' -ForegroundColor Cyan
    Push-Location $CarpetaChannels; yarn install; $ok = $?; if ($ok) { npx prisma generate | Out-Null }; Pop-Location
    if (-not $ok) { Write-Host 'yarn install fallo en asset-channels: sigo sin el' -ForegroundColor Yellow; $conChannels = $false }
  }
}

# ---------------------------------------------------------------- puertos libres
$ocupado = Escuchando $PuertoApi
$adminOcupado = $conAdmin -and (Escuchando $PuertoAdmin)
$channelsOcupado = $conChannels -and (Escuchando $PuertoChannels)
$notaryOcupado = $conNotary -and (Escuchando $PuertoNotary)
$desktopAbierto = @(ProcesosDev | Where-Object { $_.CommandLine -match 'tools[\/]dev\.js|nodemon' }).Count -gt 0
if ($ocupado -or $desktopAbierto -or $adminOcupado -or $channelsOcupado -or $notaryOcupado) {
  $que = @(); if ($ocupado) { $que += "api ($PuertoApi)" }; if ($desktopAbierto) { $que += 'desktop (yarn dev)' }; if ($adminOcupado) { $que += "asset-admin ($PuertoAdmin)" }; if ($channelsOcupado) { $que += "asset-channels ($PuertoChannels)" }; if ($notaryOcupado) { $que += "asset-notary ($PuertoNotary)" }
  Write-Host "Ya esta corriendo: $($que -join ', ')" -ForegroundColor Yellow
  Write-Host 'Cierralo antes, o corre .\start-dev.ps1 -Detener' -ForegroundColor Yellow
  if (-not $Simular) { exit 1 }
}

# ---------------------------------------------------------------- arranque
# Una sola pestana de Windows Terminal, en tres columnas:
#   +-------------+-------------+--------------+
#   | api         | desktop     | channels     |
#   |             +-------------+--------------+
#   |             | admin       | publica      |  (ngrok, si esta instalado)
#   +-------------+             +--------------+
#   | tunel BD    +-------------+ publica meta |  (el mismo ngrok, para asset-channels)
#   |             | notary      |              |
#   +-------------+-------------+--------------+
Write-Host 'Levantando servicios en una pestana de Windows Terminal:' -ForegroundColor Cyan
$conTunel = -not $SinTunel -and -not (Escuchando $PuertoTunel)
if (-not $SinTunel -and -not $conTunel) { Write-Host "  tunel BD   ya abierto en $PuertoTunel" -ForegroundColor Gray }

# ngrok: la direccion publica de la api (Mercado Libre, wechatia, feeds); si no esta instalado, se sigue sin ella
$conPublica = -not $SinPublica
# sirve el ngrok del PATH o uno que ya este abierto para otra cosa (su panel responde en localhost:4040: se le agrega el tunel de la api)
$agenteNgrok = $false
try { $agenteNgrok = (Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2).StatusCode -eq 200 } catch { }
if ($conPublica -and -not $agenteNgrok -and -not (Get-Command ngrok -ErrorAction SilentlyContinue)) {
  Write-Host '  publica    ngrok no esta instalado: sigo solo con http://localhost:3000 (winget install ngrok.ngrok)' -ForegroundColor Yellow
  $conPublica = $false
}
if ($conPublica -and $agenteNgrok) { Write-Host '  publica    ngrok ya esta abierto (otro proyecto): le agrego el tunel de la api' -ForegroundColor Gray }

# asset-channels tambien necesita una direccion https publica en desarrollo (Meta: retorno del login, webhook, borrado de datos).
# Comparte el ngrok de la api (la cuenta gratis solo deja uno abierto): su panel espera a que la api abra el suyo y le agrega el tunel.
$conPublicaChannels = $conChannels -and $conPublica
$esperarAgente = if (-not $agenteNgrok) { ' --esperar-agente' } else { '' }

# la api espera al tunel (dev:panel) y a ngrok; si el tunel no se abre aqui, lo abre ella misma si hace falta (dev)
$cmdApi = if ($conTunel) { 'yarn dev:panel' } else { 'yarn dev' }
if ($conPublica) { $cmdApi += ' --esperar-publica' }
# Tres columnas con sus paneles apilados en partes iguales (split-pane siempre parte el ULTIMO panel creado: si todo se
# pide con -H, el lado derecho se va achicando). Primero se crean las columnas, luego se rellena cada una de derecha a izquierda.
$cmdChannels = if ($conPublicaChannels) { 'yarn dev --esperar-publica' } else { 'yarn dev' }
$col1 = @(@{ t = 'api'; c = (Join-Path $Raiz 'api'); k = $cmdApi })
if ($conTunel) { $col1 += @{ t = 'tunel BD'; c = (Join-Path $Raiz 'api'); k = 'yarn tunel' } }
$col2 = @(@{ t = 'desktop'; c = (Join-Path $Raiz 'desktop'); k = 'yarn dev:api' })
# asset-admin siempre contra la api de aqui (localhost:3000): next dev -p 3020 (ver package.json de asset-admin)
if ($conAdmin) { $col2 += @{ t = 'admin'; c = $CarpetaAdmin; k = 'yarn dev' } }
# asset-notary tambien contra la api de aqui: next dev -p 3030 (los links de revision notarial en desarrollo son localhost:3030/<token>)
if ($conNotary) { $col2 += @{ t = 'notary'; c = $CarpetaNotary; k = 'yarn dev' } }
# asset-channels espera el tunel BD (y la direccion publica de ngrok, si la hay) por su cuenta (scripts/dev.js)
$col3 = @()
if ($conChannels) { $col3 += @{ t = 'channels'; c = $CarpetaChannels; k = $cmdChannels } }
if ($conPublica) { $col3 += @{ t = 'publica'; c = (Join-Path $Raiz 'api'); k = 'yarn publica' } }
if ($conPublicaChannels) { $col3 += @{ t = 'publica meta'; c = $CarpetaChannels; k = "yarn publica$esperarAgente" } }
$columnas = @($col1, $col2); if ($col3.Count) { $columnas += , $col3 }
function Fmt([double]$x) { $x.ToString('0.###', [Globalization.CultureInfo]::InvariantCulture) }
$P = { param($x) Panel $x.t $x.c $x.k }
$wt = @("-w 0 new-tab $(& $P $col1[0])")
# columnas (la primera, la api, un poco mas ancha): cada split-pane -V deja el foco en la columna nueva
$n = $columnas.Count
for ($i = 1; $i -lt $n; $i++) {
  $tam = if ($i -eq 1) { if ($n -eq 3) { 0.6 } else { 0.5 } } else { 0.5 }
  $wt += "split-pane -V -s $(Fmt $tam) $(& $P $columnas[$i][0])"
}
# se rellena de derecha a izquierda: el foco esta en la ultima columna (un solo panel por columna todavia)
for ($i = $n - 1; $i -ge 0; $i--) {
  $col = $columnas[$i]; $k = $col.Count
  for ($j = 1; $j -lt $k; $j++) {
    # la api ocupa mas alto que el tunel; el resto se reparte parejo
    $tam = if ($i -eq 0 -and $k -eq 2) { 0.25 } else { ($k - $j) / ($k - $j + 1) }
    $wt += "split-pane -H -s $(Fmt $tam) $(& $P $col[$j])"
  }
  if ($i -gt 0) { $wt += 'move-focus left' }
}
$argumentos = $wt -join ' ; '
if ($Simular) { Write-Host "`nwt $argumentos" -ForegroundColor DarkGray; exit 0 }
Start-Process wt -ArgumentList $argumentos

Write-Host ''
Write-Host 'Listo. Cuando terminen de compilar:' -ForegroundColor Green
Write-Host "  api        http://localhost:$PuertoApi/v1/salud"
if ($conPublica) { Write-Host '  publica    la direccion publica queda en api\.env (API_URL_PUBLICA) y se ve en el panel «publica»' }
Write-Host '  desktop    la ventana de Electron se abre sola cuando la api responde'
if ($conAdmin) { Write-Host "  admin      http://localhost:$PuertoAdmin  (soporte de Portalfirma)" }
if ($conNotary) { Write-Host "  notary     http://localhost:$PuertoNotary  (pagina de la notaria: abre el link de una revision notarial)" }
if ($conChannels) { Write-Host "  channels   http://localhost:$PuertoChannels/v1/salud  (integraciones con Meta)" }
if ($conPublicaChannels) { Write-Host '  publica meta  la direccion publica de channels queda en asset-channels\.env (URL_PUBLICA); las URLs para Meta salen en el panel «publica meta»' }
Write-Host 'Para cerrar todo: .\start-dev.ps1 -Detener'
