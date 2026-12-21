# Windowless watchdog for Iris background services (independent of Antigravity, shells, and console windows).
# Keeps running: Iris Host (:7842), Iris Phone PWA (:8787), ComfyUI (:8188), and Iris Desktop.
$ErrorActionPreference = "Continue"

$mutex = New-Object System.Threading.Mutex($false, "Global\IrisHostWatch")
if (-not $mutex.WaitOne(0)) { exit 0 }

$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$irisDir = Join-Path $env:USERPROFILE ".iris"
$pairFile = Join-Path $irisDir "pair-code.json"
$logFile = Join-Path $irisDir "host-watchdog.log"
New-Item -ItemType Directory -Force -Path $irisDir | Out-Null

function Write-WatchLog([string]$msg) {
  try {
    $ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    Add-Content -Path $logFile -Value "$ts [host-watch] $msg" -Encoding utf8
  } catch { }
}

function Get-NodePath {
  $cmd = Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  $fallback = "C:\Program Files\nodejs\node.exe"
  if (Test-Path $fallback) { return $fallback }
  return "node"
}

function Test-PortListening([int]$Port) {
  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1)
}

function Test-ProcRunning([string]$Pattern) {
  return [bool](Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match $Pattern } | Select-Object -First 1)
}

function Test-InstallerRunning {
  return [bool](Get-Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ProcessName -match '^Iris.*setup' } | Select-Object -First 1)
}

$node = Get-NodePath
Write-WatchLog "watchdog active (root=$root, node=$node)"

while ($true) {
  try {
    # Skip relaunching while a Windows installer is actively replacing files.
    if (Test-InstallerRunning) {
      Start-Sleep -Seconds 3
      continue
    }

    # 1. Iris Host (:7842)
    if (-not (Test-PortListening 7842) -and -not (Test-ProcRunning "packages[\\/]host[\\/]dist[\\/]cli\.js")) {
      if (Test-Path $pairFile) {
        try {
          $doc = Get-Content $pairFile -Raw | ConvertFrom-Json
          $hit = @($doc.rungs) | Where-Object { $_.ws -like "wss://*" } | Select-Object -First 1 -ExpandProperty ws
          if ($hit) { $env:IRIS_TUNNEL_WS = $hit }
        } catch { }
      }
      $hostProc = Start-Process -FilePath $node `
        -ArgumentList @((Join-Path $root "packages\host\dist\cli.js")) `
        -WorkingDirectory $root `
        -RedirectStandardOutput (Join-Path $irisDir "host-run.log") `
        -RedirectStandardError (Join-Path $irisDir "host-run.err.log") `
        -WindowStyle Hidden -PassThru
      Write-WatchLog "started host pid $($hostProc.Id) on :7842"
      Start-Sleep -Seconds 3
    }

    # 2. Iris Phone PWA (:8787)
    if (-not (Test-PortListening 8787) -and -not (Test-ProcRunning "scripts[\\/]serve-phone\.mjs")) {
      $pwaProc = Start-Process -FilePath $node `
        -ArgumentList @((Join-Path $root "scripts\serve-phone.mjs")) `
        -WorkingDirectory $root `
        -RedirectStandardOutput (Join-Path $irisDir "phone-pwa.log") `
        -RedirectStandardError (Join-Path $irisDir "phone-pwa.err.log") `
        -WindowStyle Hidden -PassThru
      Write-WatchLog "started pwa pid $($pwaProc.Id) on :8787"
    }

    # 3. ComfyUI (:8188)
    $comfyDir = "D:\ComfyUI"
    $comfyPy = Join-Path $comfyDir ".venv\Scripts\python.exe"
    if ((Test-Path $comfyPy) -and -not (Test-PortListening 8188) -and -not (Test-ProcRunning "main\.py.*--port\s+8188")) {
      $comfyProc = Start-Process -FilePath $comfyPy `
        -ArgumentList @("main.py", "--listen", "127.0.0.1", "--port", "8188", "--disable-auto-launch", "--disable-pinned-memory", "--disable-mmap", "--lowvram", "--cache-none") `
        -WorkingDirectory $comfyDir `
        -RedirectStandardOutput (Join-Path $irisDir "comfyui.log") `
        -RedirectStandardError (Join-Path $irisDir "comfyui.err.log") `
        -WindowStyle Hidden -PassThru
      Write-WatchLog "started comfyui pid $($comfyProc.Id) on :8188"
    }

    # 4. Iris Desktop (if installed)
    $desk = Get-Process iris-desktop -ErrorAction SilentlyContinue
    $exe = Join-Path $env:LOCALAPPDATA "Iris\iris-desktop.exe"
    if (-not $desk -and (Test-Path $exe)) {
      $dProc = Start-Process $exe -PassThru
      Write-WatchLog "started desktop pid $($dProc.Id)"
    }
  } catch {
    Write-WatchLog "loop error: $($_.Exception.Message)"
  }

  Start-Sleep -Seconds 5
}
