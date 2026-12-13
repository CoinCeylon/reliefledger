<#
.SYNOPSIS
  Stops the DisasterFund Midnight Protocol B v2 local stack (tunnel, backend, and optionally proof server).

.PARAMETER KeepProofServer
  Keep the Docker proof server running on 127.0.0.1:6300.
#>
param(
  [switch]$KeepProofServer
)

$midnightDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$logDir = Join-Path $midnightDir ".runtime-logs"

foreach ($name in @("tunnel", "backend")) {
  $pidFile = Join-Path $logDir "$name.pid"
  if (Test-Path $pidFile) {
    $pidVal = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
    if ($pidVal -match '^\d+$') {
      Stop-Process -Id ([int]$pidVal) -Force -ErrorAction SilentlyContinue
      Write-Host "Stopped $name (PID $pidVal)." -ForegroundColor Cyan
    }
    Remove-Item -Force -ErrorAction SilentlyContinue $pidFile
  }
}

if (-not $KeepProofServer) {
  docker stop disasterfund-midnight-proof-server 2>$null | Out-Null
  Write-Host "Stopped disasterfund-midnight-proof-server container." -ForegroundColor Cyan
}
