# Installs Whisper (whisper.cpp) for Iris desktop dictation into %USERPROFILE%\.iris\whisper.
# Every download comes from the official whisper.cpp project and is checked by size:
#   - the prebuilt Windows x64 program, whisper-bin-x64.zip (9,168,428 bytes), from release b5907
#     at github.com/ggml-org/whisper.cpp
#   - one speech model, from huggingface.co/ggerganov/whisper.cpp:
#       small.en  487,614,201 bytes (about 488 MB), more accurate (the default)
#       base.en   147,964,211 bytes (about 148 MB), smaller and faster
# No account is needed, and nothing is installed system-wide.
param(
  [ValidateSet("small.en", "base.en")][string]$Model = "small.en",
  [string]$Release = "b5907"
)
$ErrorActionPreference = "Stop"

$expected = @{ "whisper-bin-x64.zip" = 9168428; "small.en" = 487614201; "base.en" = 147964211 }
$root = Join-Path $env:USERPROFILE ".iris\whisper"
$dl = Join-Path $root "download"
New-Item -ItemType Directory -Force -Path $root, $dl | Out-Null

# 1) The Windows program: unpack it and keep whisper-cli.exe with the DLLs it needs.
$zip = Join-Path $dl "whisper-bin-x64.zip"
if (-not ((Test-Path $zip) -and (Get-Item $zip).Length -eq $expected["whisper-bin-x64.zip"])) {
  Invoke-WebRequest -Uri "https://github.com/ggml-org/whisper.cpp/releases/download/$Release/whisper-bin-x64.zip" -OutFile $zip
}
if ((Get-Item $zip).Length -ne $expected["whisper-bin-x64.zip"]) { throw "The program download is incomplete. Run this script again." }
$unpacked = Join-Path $dl "unpacked"
Remove-Item -Recurse -Force $unpacked -ErrorAction SilentlyContinue
Expand-Archive -Path $zip -DestinationPath $unpacked -Force
$cli = Get-ChildItem -Path $unpacked -Recurse -Filter "whisper-cli.exe" -File | Select-Object -First 1
if (-not $cli) { throw "whisper-cli.exe was not found in the archive." }
Get-ChildItem -Path $cli.DirectoryName -File | Where-Object { $_.Extension -in ".exe", ".dll" } | Copy-Item -Destination $root -Force

# 2) The speech model, checked by size.
$file = "ggml-$Model.bin"
$dest = Join-Path $root $file
if (-not ((Test-Path $dest) -and (Get-Item $dest).Length -eq $expected[$Model])) {
  Invoke-WebRequest -Uri "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$file" -OutFile $dest
}
if ((Get-Item $dest).Length -ne $expected[$Model]) { throw "The model download is incomplete. Run this script again." }

"Whisper installed in $root (model $Model)."
