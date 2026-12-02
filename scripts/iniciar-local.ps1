$ErrorActionPreference = 'Stop'
try {
  . (Join-Path $PSScriptRoot 'entorno-local.ps1')
  if (!(Test-Path -LiteralPath (Join-Path $KatioRoot '.env')) -or !(Test-Path -LiteralPath $KatioPgData)) { throw 'El entorno todavía no está preparado. Ejecuta primero scripts/preparar-local.ps1.' }
  Start-KatioDatabase
  $line = Get-Content -LiteralPath (Join-Path $KatioRoot '.env') | Where-Object { $_ -match '^POSTGRES_PASSWORD=' } | Select-Object -First 1
  $env:PGPASSWORD = ($line -replace '^POSTGRES_PASSWORD=', '').Trim('"')
  Invoke-KatioPnpm exec prisma migrate deploy
  Invoke-KatioPnpm db:seed
  $superCount = & (Join-Path $KatioNode 'node.exe') --import tsx (Join-Path $KatioRoot 'scripts\check-bootstrap.ts')
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar la cuenta inicial.' }
  if ([int]$superCount.Trim() -eq 0) {
    Write-Host 'Primera ejecución: crea la cuenta de superadministrador.'
    $env:BOOTSTRAP_NAME = Read-Host 'Nombre'
    $env:BOOTSTRAP_EMAIL = Read-Host 'Correo electrónico'
    $securePassword = Read-Host 'Contraseña (mínimo 14 caracteres)' -AsSecureString
    $env:BOOTSTRAP_PASSWORD = [System.Net.NetworkCredential]::new('', $securePassword).Password
    try { Invoke-KatioPnpm bootstrap } finally { Remove-Item Env:BOOTSTRAP_NAME, Env:BOOTSTRAP_EMAIL, Env:BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue; Remove-Variable securePassword -ErrorAction SilentlyContinue }
  }
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  $env:KATIO_CALENDAR_REMINDERS = '1'
  Write-Host 'Abre http://localhost:3000 en tu navegador. Para cerrar, pulsa Ctrl+C.'
  Invoke-KatioPnpm dev --hostname 127.0.0.1
} catch { Write-Host "No fue posible iniciar Katio Business: $($_.Exception.Message)" -ForegroundColor Red; Read-Host 'Pulsa Enter para cerrar' } finally { Remove-Item Env:PGPASSWORD, Env:KATIO_CALENDAR_REMINDERS -ErrorAction SilentlyContinue }
