$KatioRoot = Split-Path -Parent $PSScriptRoot
$KatioNode = Join-Path $KatioRoot '.local\node-v24.22.0-win-x64'
$KatioPnpm = Join-Path $KatioRoot '.local\pnpm\bin\pnpm.cjs'
$KatioPgBin = Join-Path $KatioRoot '.local\postgresql\pgsql\bin'
$KatioPgData = Join-Path $KatioRoot '.local\datos-postgresql'
$KatioPgLog = Join-Path $KatioRoot '.local\postgresql.log'
$env:Path = "$KatioNode;$KatioPgBin;$env:Path"
Set-Location -LiteralPath $KatioRoot
if (!(Test-Path -LiteralPath (Join-Path $KatioNode 'node.exe')) -or !(Test-Path -LiteralPath $KatioPnpm) -or !(Test-Path -LiteralPath (Join-Path $KatioPgBin 'pg_ctl.exe'))) { throw 'Faltan herramientas locales del proyecto.' }
function Invoke-KatioPnpm { & (Join-Path $KatioNode 'node.exe') $KatioPnpm @args; if ($LASTEXITCODE -ne 0) { throw 'Falló un comando del proyecto.' } }
function Start-KatioDatabase {
  & (Join-Path $KatioPgBin 'pg_ctl.exe') -D $KatioPgData status *> $null
  if ($LASTEXITCODE -eq 0) { return }
  & (Join-Path $KatioPgBin 'pg_ctl.exe') -D $KatioPgData -l $KatioPgLog -o '-p 55432 -h 127.0.0.1' -w start
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar la base de datos local. Revisa si el puerto 55432 está ocupado.' }
}
