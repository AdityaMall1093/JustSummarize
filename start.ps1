# JustSummarizer - one-command startup for backend + frontend (PowerShell).
#   ./start.ps1        # backend (8000) + frontend (3000) together
#   ./start.ps1 back   # backend only
#   ./start.ps1 front  # frontend only

param(
  [string]$Mode = "both"
)

$RootDir   = Split-Path -Parent $MyInvocation.MyCommand.Definition
$BackendDir= Join-Path $RootDir "sumari"
$FrontendDir= Join-Path $RootDir "Frontend"
$VenvPy    = Join-Path $BackendDir ".venv/Scripts/python.exe"

switch ($Mode) {
  "back" {
    Write-Host "==> Starting JustSummarizer backend on port 8000..."
    Push-Location $BackendDir
    & $VenvPy -m uvicorn api:app --port 8000
    Pop-Location
  }
  "front" {
    Write-Host "==> Starting JustSummarizer frontend on port 3000..."
    Push-Location $FrontendDir
    npm run dev
    Pop-Location
  }
  "both" {
    $backJob = Start-Job -ScriptBlock {
      Push-Location $using:BackendDir
      & $using:VenvPy -m uvicorn api:app --port 8000
      Pop-Location
    }
    $frontJob = Start-Job -ScriptBlock {
      Push-Location $using:FrontendDir
      npm run dev
      Pop-Location
    }
    Write-Host "==> Both services started (backend PID $($backJob.Id), frontend PID $($frontJob.Id))."
    Write-Host "    Backend:   http://localhost:8000"
    Write-Host "    Frontend:  http://localhost:3000"
    Write-Host "    Press Ctrl+C to stop both jobs."
    Wait-Job $backJob, $frontJob
  }
  default {
    Write-Host "Usage: ./start.ps1 [back|front|both]"
    exit 1
  }
}
