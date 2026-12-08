<#
.SYNOPSIS
Ensure Iris background services (:7842 Host, :8787 Phone PWA, :8188 ComfyUI) run independently
of Antigravity or any console window via the Windows Scheduled Task "Iris host watch".
#>
param(
  [switch]$RegisterOnly,
  [switch]$Restart
)
$ErrorActionPreference = "Stop"

$TaskName = "Iris host watch"
$WatchScript = (Resolve-Path (Join-Path $PSScriptRoot "host-watch.ps1")).Path

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$WatchScript`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Days 365) `
  -RestartCount 5 `
  -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Description "Keep Iris Host (:7842), Phone PWA (:8787), and ComfyUI (:8188) running independently in the background." -Force | Out-Null
Write-Host "Registered Scheduled Task: $TaskName"

if ($RegisterOnly) { exit 0 }

if ($Restart) {
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match "host-watch\.ps1" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
}

Start-ScheduledTask -TaskName $TaskName
Write-Host "Started Scheduled Task: $TaskName"
