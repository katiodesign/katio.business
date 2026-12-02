$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'entorno-local.ps1')
function New-KatioRandomHex {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return [System.BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}
$KatioEnvFile = Join-Path $KatioRoot '.env'
if (!(Test-Path -LiteralPath $KatioEnvFile)) {
  if (Test-Path -LiteralPath $KatioPgData) { throw 'Existe una base local sin su archivo .env. No se modificó ningún dato.' }
  $password = New-KatioRandomHex
  $sessionSecret = New-KatioRandomHex
  $masterBytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($masterBytes) } finally { $rng.Dispose() }
  $masterKey = [System.Convert]::ToBase64String($masterBytes)
  @(
    "DATABASE_URL=`"postgresql://katio:$password@127.0.0.1:55432/katio_business?schema=public`"",
    'POSTGRES_USER="katio"',
    "POSTGRES_PASSWORD=`"$password`"",
    'POSTGRES_DB="katio_business"',
    'NEXTAUTH_URL="http://localhost:3000"',
    "NEXTAUTH_SECRET=`"$sessionSecret`"",
    'STORAGE_PATH="../katio-business-storage"',
    "MASTER_KEY=`"$masterKey`""
  ) | Set-Content -LiteralPath $KatioEnvFile -Encoding utf8
} else {
  $line = Get-Content -LiteralPath $KatioEnvFile | Where-Object { $_ -match '^POSTGRES_PASSWORD=' } | Select-Object -First 1
  if (!$line) { throw 'El archivo .env existente no incluye POSTGRES_PASSWORD; no se modificó.' }
  $password = ($line -replace '^POSTGRES_PASSWORD=', '').Trim('"')
}
if (!(Test-Path -LiteralPath $KatioPgData)) {
  $passwordFile = Join-Path $KatioRoot '.local\clave-inicial-temporal.txt'
  try {
    [System.IO.File]::WriteAllText($passwordFile, $password, [System.Text.UTF8Encoding]::new($false))
    & (Join-Path $KatioPgBin 'initdb.exe') -D $KatioPgData -U katio --auth=scram-sha-256 --pwfile=$passwordFile --encoding=UTF8 --no-locale
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo inicializar PostgreSQL.' }
  } finally { if (Test-Path -LiteralPath $passwordFile) { Remove-Item -LiteralPath $passwordFile -Force } }
}
Start-KatioDatabase
try {
  $env:PGPASSWORD = $password
  $exists = & (Join-Path $KatioPgBin 'psql.exe') -h 127.0.0.1 -p 55432 -U katio -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='katio_business'"
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar la base local.' }
  if ("$exists".Trim() -ne '1') {
    & (Join-Path $KatioPgBin 'createdb.exe') -h 127.0.0.1 -p 55432 -U katio katio_business
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la base local.' }
  }
  Invoke-KatioPnpm install --frozen-lockfile
  Invoke-KatioPnpm db:generate
  Invoke-KatioPnpm exec prisma migrate deploy
  Invoke-KatioPnpm db:seed
  Write-Host 'Entorno local preparado correctamente.'
} finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
