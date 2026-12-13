<#
.SYNOPSIS
  Starts the DisasterFund Midnight Protocol B v2 local stack:
    1. Docker proof server bound exclusively to 127.0.0.1:6300
    2. Midnight v2 Node backend on 127.0.0.1:8788
    3. Cloudflare Quick Tunnel exposing only 127.0.0.1:8788

.PARAMETER AllowedOrigins
  Optional comma-separated CORS origins (e.g. "https://disasterfund.vercel.app").
  If omitted, uses ALLOWED_ORIGINS from midnight/.env.preview or server-v2.ts defaults.

.PARAMETER NoTunnel
  Skip starting Cloudflare Quick Tunnel (local-only mode).
#>
param(
  [string]$AllowedOrigins = "",
  [switch]$NoTunnel
)

$ErrorActionPreference = "Stop"
$midnightDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$logDir = Join-Path $midnightDir ".runtime-logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

Write-Host "[1/3] Ensuring Midnight proof server is running on 127.0.0.1:6300..." -ForegroundColor Cyan
$existing = docker ps -a --filter "name=^disasterfund-midnight-proof-server$" --format "{{.Names}}"
if (-not $existing) {
  docker run -d `
    --name disasterfund-midnight-proof-server `
    --restart unless-stopped `
    -p 127.0.0.1:6300:6300 `
    midnightntwrk/proof-server:9.0.2 | Out-Null
} else {
  $running = docker ps --filter "name=^disasterfund-midnight-proof-server$" --format "{{.Names}}"
  if (-not $running) {
    docker start disasterfund-midnight-proof-server | Out-Null
  }
}

$proofHealthy = $false
for ($i = 0; $i -lt 15; $i++) {
  try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:6300/health" -TimeoutSec 2
    if ($res.status -eq "ok") {
      $proofHealthy = $true
      break
    }
  } catch {}
  Start-Sleep -Seconds 1
}
if (-not $proofHealthy) {
  throw "Proof server did not become healthy on http://127.0.0.1:6300/health"
}
Write-Host "  Proof server healthy on 127.0.0.1:6300" -ForegroundColor Green

Write-Host "[2/3] Ensuring Midnight v2 backend is running on 127.0.0.1:8788..." -ForegroundColor Cyan
$backendHealthy = $false
try {
  $res = Invoke-RestMethod -Uri "http://127.0.0.1:8788/health" -TimeoutSec 2
  if ($res.ok -eq $true) { $backendHealthy = $true }
} catch {}

$existingServer = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'server-v2\.ts' }
if (-not $backendHealthy -and -not $existingServer) {
  $backendOut = Join-Path $logDir "backend.out.log"
  $backendErr = Join-Path $logDir "backend.err.log"
  $envPrefix = "`$env:MIDNIGHT_NETWORK='preview';"
  if ($AllowedOrigins) {
    $envPrefix += "`$env:ALLOWED_ORIGINS='$AllowedOrigins';"
  }
  $cmd = "$envPrefix Set-Location '$midnightDir'; npx vite-node src/service/server-v2.ts"
  $proc = Start-Process powershell -ArgumentList "-NoProfile", "-Command", $cmd `
    -RedirectStandardOutput $backendOut -RedirectStandardError $backendErr -PassThru -WindowStyle Hidden
  $proc.Id | Out-File -FilePath (Join-Path $logDir "backend.pid") -Encoding ascii

  for ($i = 0; $i -lt 25; $i++) {
    try {
      $res = Invoke-RestMethod -Uri "http://127.0.0.1:8788/health" -TimeoutSec 2
      if ($res.ok -eq $true) {
        $backendHealthy = $true
        break
      }
    } catch {}
    Start-Sleep -Seconds 1
  }
  $existingServer = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'server-v2\.ts' }
if (-not $backendHealthy -and -not $existingServer) {
    throw "Midnight v2 backend failed to start. Check $backendErr"
  }
}
Write-Host "  Midnight v2 backend healthy on 127.0.0.1:8788" -ForegroundColor Green

if ($NoTunnel) {
  Write-Host "[3/3] Skipping Cloudflare Quick Tunnel (-NoTunnel set)." -ForegroundColor Yellow
  exit 0
}

Write-Host "[3/3] Starting Cloudflare Quick Tunnel for http://127.0.0.1:8788..." -ForegroundColor Cyan
$cf = @(
  "C:\Program Files (x86)\cloudflared\cloudflared.exe",
  "C:\Program Files\cloudflared\cloudflared.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $cf) { $cf = "cloudflared" }

$tunnelOut = Join-Path $logDir "tunnel.out.log"
$tunnelErr = Join-Path $logDir "tunnel.err.log"
Remove-Item -Force -ErrorAction SilentlyContinue $tunnelOut, $tunnelErr

$tProc = Start-Process $cf -ArgumentList "tunnel", "--url", "http://127.0.0.1:8788" `
  -RedirectStandardOutput $tunnelOut -RedirectStandardError $tunnelErr -PassThru -WindowStyle Hidden
$tProc.Id | Out-File -FilePath (Join-Path $logDir "tunnel.pid") -Encoding ascii

$tunnelUrl = $null
for ($i = 0; $i -lt 20; $i++) {
  if (Test-Path $tunnelErr) {
    $content = Get-Content $tunnelErr -Raw -ErrorAction SilentlyContinue
    if ($content -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
      $tunnelUrl = $matches[0]
      break
    }
  }
  Start-Sleep -Seconds 1
}

if ($tunnelUrl) {
  Write-Host "  Public HTTPS Tunnel URL: $tunnelUrl" -ForegroundColor Green
  Write-Host "  Update Vercel VITE_MIDNIGHT_API_URL to this URL if it changed." -ForegroundColor Yellow
} else {
  Write-Host "  Tunnel started (PID $($tProc.Id)), check $tunnelErr for URL." -ForegroundColor Yellow
}
