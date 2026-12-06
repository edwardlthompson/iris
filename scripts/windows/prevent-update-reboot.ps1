<#
.SYNOPSIS
  Verifies or applies Windows Update Group Policy to prevent automatic reboots
  while a user is logged on (BUILD_PLAN Phase 0.7).
.PARAMETER VerifyOnly
  Check current registry policy without modifying anything.
#>
param(
  [switch]$VerifyOnly
)

$ErrorActionPreference = "Stop"
$regPath = "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU"

function Get-PolicyState {
  if (-not (Test-Path $regPath)) { return $null }
  Get-ItemProperty -Path $regPath -ErrorAction SilentlyContinue
}

$state = Get-PolicyState
$noReboot = if ($state) { $state.NoAutoRebootWithLoggedOnUsers } else { $null }
$auOpts = if ($state) { $state.AUOptions } else { $null }

Write-Host "Current Windows Update AU Policy:"
Write-Host "  NoAutoRebootWithLoggedOnUsers = $noReboot"
Write-Host "  AUOptions = $auOpts"

if ($noReboot -eq 1) {
  Write-Host "OK: Group Policy already prevents auto-reboot with logged-on users."
  exit 0
}

if ($VerifyOnly) {
  Write-Error "Policy NoAutoRebootWithLoggedOnUsers is not set to 1."
  exit 1
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Error "Run this script from an elevated (Administrator) PowerShell to write HKLM policy."
  exit 2
}

if (-not (Test-Path $regPath)) {
  New-Item -Path $regPath -Force | Out-Null
}
Set-ItemProperty -Path $regPath -Name "NoAutoRebootWithLoggedOnUsers" -Type DWord -Value 1
if ($null -eq $auOpts) {
  Set-ItemProperty -Path $regPath -Name "AUOptions" -Type DWord -Value 3
}
Write-Host "APPLIED: NoAutoRebootWithLoggedOnUsers=1 written to $regPath."
