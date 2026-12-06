<#
.SYNOPSIS
  Runs ComfyUI in low-memory mode on D: and executes the SD 1.5 and SDXL-Turbo live tests.
#>
param(
  [string]$ComfyDir = "D:\ComfyUI",
  [string]$OutDir = "D:\ComfyUI\iris-smoke-out",
  [int]$Port = 8188
)

$ErrorActionPreference = "Stop"
$tempDir = "D:\Temp"
New-Item -ItemType Directory -Force -Path $tempDir, $OutDir | Out-Null
$env:TEMP = $tempDir
$env:TMP = $tempDir

$py = Join-Path $ComfyDir ".venv\Scripts\python.exe"
if (-not (Test-Path $py)) { $py = Join-Path $ComfyDir "venv\Scripts\python.exe" }
if (-not (Test-Path $py)) { $py = "python" }
$mainPy = Join-Path $ComfyDir "main.py"
if (-not (Test-Path $mainPy)) {
  Write-Error "ComfyUI main.py not found at $mainPy"
  exit 1
}

Write-Host "Starting ComfyUI in low-VRAM/no-pinned-memory mode on port $Port..."
$proc = Start-Process -FilePath $py -ArgumentList @(
  $mainPy, "--listen", "127.0.0.1", "--port", "$Port",
  "--disable-auto-launch", "--disable-pinned-memory", "--lowvram", "--cpu-vae"
) -WorkingDirectory $ComfyDir -PassThru -WindowStyle Hidden

try {
  $ready = $false
  for ($i = 0; $i -lt 45; $i++) {
    Start-Sleep -Seconds 2
    try {
      $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/system_stats" -UseBasicParsing -TimeoutSec 2
      if ($r.StatusCode -eq 200) { $ready = $true; break }
    } catch { }
  }
  if (-not $ready) { throw "ComfyUI did not become ready on port $Port within 90s." }

  $env:IRIS_LIVE_COMFY = "1"
  $env:IRIS_LIVE_OUT = $OutDir
  Push-Location (Join-Path $PSScriptRoot "..\packages\host")
  try {
    pnpm exec vitest run src/image-comfy-live.test.ts -t "Stable Diffusion 1.5"
    if ($LASTEXITCODE -ne 0) { throw "SD 1.5 live test failed." }
    pnpm exec vitest run src/image-comfy-live.test.ts -t "SDXL-Turbo"
    if ($LASTEXITCODE -ne 0) { throw "SDXL-Turbo live test failed." }
  } finally {
    Pop-Location
  }
  Write-Host "OK: Both ComfyUI live tests passed. Outputs in $OutDir"
} finally {
  if ($proc -and -not $proc.HasExited) {
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  }
}
