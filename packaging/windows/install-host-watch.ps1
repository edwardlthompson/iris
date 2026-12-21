# Registers the immortal, truly headless "Iris host watch" Scheduled Task (Logon + 1-min repeating trigger + auto-restart on failure).
# Uses wscript.exe (Windows GUI subsystem) + launch-hidden.vbs so zero console window ever flashes or steals focus.
$ErrorActionPreference = "Stop"
$script = (Resolve-Path (Join-Path $PSScriptRoot "host-watch.ps1")).Path
$launcher = (Resolve-Path (Join-Path $PSScriptRoot "launch-hidden.vbs")).Path
$action = New-ScheduledTaskAction -Execute "wscript.exe" `
  -Argument "//B //NoLogo `"$launcher`" `"$script`""

$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddSeconds(5) `
  -RepetitionInterval (New-TimeSpan -Minutes 1) `
  -RepetitionDuration (New-TimeSpan -Days 3650)

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName "Iris host watch" `
  -Action $action `
  -Trigger @($logon, $repeat) `
  -Settings $settings `
  -Force | Out-Null

Start-ScheduledTask -TaskName "Iris host watch"
Write-Output "Registered and started 'Iris host watch' (AtLogOn + every 1 min, no timeout, RestartCount=999)."
