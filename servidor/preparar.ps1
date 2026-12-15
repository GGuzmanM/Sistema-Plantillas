# Prepara el servidor de usuarios en ESTA PC (se corre una sola vez; Ernesto, 2026-12-15):
#   1. Crea la base de PostgreSQL 18 en %USERPROFILE%\PostgreSQL18\datos (pide la contraseña del usuario "postgres":
#      la elige usted y no se guarda en ningún archivo).
#   2. La arranca y corre instalar.js: base "plantillas", tablas, roles y la cuenta del administrador.
#   3. Deja un acceso en Inicio de Windows para que el servidor arranque solo al prender la PC.
# PostgreSQL está sin instalador (la cuenta de Windows no es administradora) en %USERPROFILE%\PostgreSQL18\pgsql.
$ErrorActionPreference = 'Stop'
$pg    = Join-Path $env:USERPROFILE 'PostgreSQL18\pgsql\bin'
$datos = Join-Path $env:USERPROFILE 'PostgreSQL18\datos'
$aqui  = $PSScriptRoot
if (-not (Test-Path "$pg\postgres.exe")) { throw "No está PostgreSQL en $pg" }

if (-not (Test-Path "$datos\PG_VERSION")) {
  Write-Host "`n== 1. Crear la base de datos ==" -ForegroundColor Cyan
  Write-Host 'Elija la contraseña del usuario "postgres" (dueño de toda la base). Anótela en un lugar seguro: hace falta para pgAdmin.'
  & "$pg\initdb.exe" -D $datos -U postgres -A scram-sha-256 -W -E UTF8 --locale-provider=builtin --builtin-locale=C.UTF-8 --locale=C
  if ($LASTEXITCODE) { throw 'No se pudo crear la base.' }
}

Write-Host "`n== 2. Arrancar PostgreSQL ==" -ForegroundColor Cyan
& "$pg\pg_ctl.exe" -D $datos status *> $null
if ($LASTEXITCODE) { Start-Process -WindowStyle Hidden -FilePath "$pg\pg_ctl.exe" -ArgumentList @('-D', "`"$datos`"", '-l', "`"$datos\registro.log`"", 'start'); Start-Sleep 4 }
& "$pg\pg_ctl.exe" -D $datos status

Write-Host "`n== 3. Tablas, roles y administrador ==" -ForegroundColor Cyan
Push-Location $aqui
try { node instalar.js; if ($LASTEXITCODE) { throw 'instalar.js no terminó bien.' } } finally { Pop-Location }

Write-Host "`n== 4. Arranque automático ==" -ForegroundColor Cyan
$inicio = [Environment]::GetFolderPath('Startup')
$sh = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $inicio 'Servidor de plantillas.lnk'))
$sh.TargetPath = Join-Path $aqui 'Iniciar servidor.cmd'; $sh.WorkingDirectory = $aqui; $sh.WindowStyle = 7; $sh.Save()
Write-Host "Listo: al prender la PC arranca solo (acceso en $inicio)."
Write-Host "Ahora se abre el servidor. Deje esa ventana minimizada." -ForegroundColor Green
Start-Process -FilePath (Join-Path $aqui 'Iniciar servidor.cmd') -WindowStyle Minimized
