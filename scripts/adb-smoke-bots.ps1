<#
.SYNOPSIS
  Automated ADB smoke check for Iris Android devices (service liveness, memory budget, app launch).
#>
param(
  [string]$Serial = "",
  [string]$Package = "com.edwardlthompson.iris"
)

$ErrorActionPreference = "Stop"
$devices = (& adb devices) | Select-String "^\S+\s+device$" | ForEach-Object { ($_ -split "\s+")[0] }
if (-not $devices) {
  Write-Error "No connected ADB devices found."
  exit 1
}

$targets = if ($Serial) { @($Serial) } else { $devices }
foreach ($d in $targets) {
  Write-Host "=== Checking Android device $d ==="
  $ver = (& adb -s $d shell dumpsys package $Package | Select-String "versionName=" | Select-Object -First 1)
  Write-Host "  Installed: $($ver.ToString().Trim())"
  & adb -s $d shell monkey -p $Package -c android.intent.category.LAUNCHER 1 | Out-Null
  Start-Sleep -Seconds 2
  $mem = (& adb -s $d shell dumpsys meminfo $Package | Select-String "TOTAL PSS:|TOTAL:" | Select-Object -First 1)
  if ($mem) { Write-Host "  Meminfo: $($mem.ToString().Trim())" }
  $svc = (& adb -s $d shell dumpsys activity services $Package | Select-String "IrisLinkService" | Select-Object -First 1)
  Write-Host "  IrisLinkService: $(if ($svc) { 'ACTIVE' } else { 'not running yet (pair to start)' })"
}
