# Desktop dictation for Iris. Reads raw audio from stdin (16 kHz, 16-bit, mono PCM) until stdin closes,
# then prints one line: IRIS_DICTATE_TEXT:<words> or IRIS_DICTATE_ERROR:<message>.
#
# Two recognizers, best first:
#   1. Whisper (whisper.cpp), run locally, if install-whisper.ps1 has put it in ~/.iris/whisper.
#   2. The speech recognizer built into Windows (System.Speech). No account, no download.
$ErrorActionPreference = "Stop"

$whisperDir = Join-Path $env:USERPROFILE ".iris\whisper"
$whisperCli = Join-Path $whisperDir "whisper-cli.exe"
# The model install-whisper.ps1 chose: small.en (better) or base.en (smaller and faster).
$whisperModel = @("ggml-small.en.bin", "ggml-base.en.bin") |
  ForEach-Object { Join-Path $whisperDir $_ } |
  Where-Object { Test-Path $_ } |
  Select-Object -First 1

# Writes 16 kHz, 16-bit, mono PCM as a WAV file, which whisper.cpp reads.
function Write-Wav([byte[]]$pcm, [string]$path) {
  $fs = [System.IO.File]::Create($path)
  try {
    $bw = New-Object System.IO.BinaryWriter($fs)
    $bw.Write([System.Text.Encoding]::ASCII.GetBytes("RIFF"))
    $bw.Write([int](36 + $pcm.Length))
    $bw.Write([System.Text.Encoding]::ASCII.GetBytes("WAVE"))
    $bw.Write([System.Text.Encoding]::ASCII.GetBytes("fmt "))
    $bw.Write([int]16)
    $bw.Write([int16]1)
    $bw.Write([int16]1)
    $bw.Write([int]16000)
    $bw.Write([int]32000)
    $bw.Write([int16]2)
    $bw.Write([int16]16)
    $bw.Write([System.Text.Encoding]::ASCII.GetBytes("data"))
    $bw.Write([int]$pcm.Length)
    $bw.Write($pcm)
    $bw.Flush()
  } finally {
    $fs.Close()
  }
}

# Whisper prints its words to stdout, with bracketed tags for silence and sounds. Keep only the words.
function Clean-Whisper([string[]]$lines) {
  $words = $lines |
    ForEach-Object { ($_ -replace "\[[^\]]*\]", "").Trim() } |
    Where-Object { $_ -ne "" }
  return (($words -join " ") -replace "\s+", " ").Trim()
}

try {
  # Collect the audio until Iris closes stdin.
  $audio = New-Object System.IO.MemoryStream
  [Console]::OpenStandardInput().CopyTo($audio)
  $pcm = $audio.ToArray()

  # Near-silence has nothing to recognize, and Whisper tends to invent a word for it ("you").
  # Return no words instead: about -48 dBFS RMS and quieter counts as silence.
  $samples = New-Object int16[] ([Math]::Floor($pcm.Length / 2))
  [Buffer]::BlockCopy($pcm, 0, $samples, 0, $samples.Length * 2)
  $energy = 0.0
  foreach ($v in $samples) { $energy += [double]$v * [double]$v }
  $rms = if ($samples.Length -gt 0) { [Math]::Sqrt($energy / $samples.Length) } else { 0.0 }
  if ($rms -lt 120) {
    Write-Output "IRIS_DICTATE_TEXT:"
    exit 0
  }

  if ((Test-Path $whisperCli) -and $whisperModel) {
    $wav = Join-Path $env:TEMP ("iris-dictate-" + [guid]::NewGuid().ToString("N") + ".wav")
    try {
      Write-Wav $pcm $wav
      $threads = [Math]::Max(2, [Environment]::ProcessorCount)
      # whisper.cpp writes its progress to stderr; that is not an error, so do not let the script stop on it.
      $previousPreference = $ErrorActionPreference
      $ErrorActionPreference = "Continue"
      $lines = & $whisperCli -m $whisperModel -f $wav -l en -nt -np -t $threads 2>$null
      $ErrorActionPreference = $previousPreference
      if ($LASTEXITCODE -eq 0) {
        Write-Output ("IRIS_DICTATE_TEXT:" + (Clean-Whisper @($lines)))
        exit 0
      }
    } finally {
      Remove-Item -LiteralPath $wav -ErrorAction SilentlyContinue
    }
    # Whisper failed on this audio: fall through to the Windows recognizer rather than return nothing.
  }

  Add-Type -AssemblyName System.Speech
  $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  $info = $installed | Where-Object { $_.Culture.Name -eq "en-US" } | Select-Object -First 1
  if (-not $info) { $info = $installed | Select-Object -First 1 }
  if (-not $info) {
    Write-Output "IRIS_DICTATE_ERROR:No speech recognizer is installed on this PC. Add a language in Windows Settings > Time & language > Speech."
    exit 0
  }

  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($info)
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(60)

  $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
    16000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono)
  # The recognizer needs a seekable stream, so the audio is read into memory first.
  $seekable = New-Object System.IO.MemoryStream(, $pcm)
  $engine.SetInputToAudioStream($seekable, $format)

  # Recognize phrase by phrase on this thread. Each call returns one phrase, or null when the audio is used up.
  $parts = New-Object System.Collections.Generic.List[string]
  $idle = 0
  while ($true) {
    $before = $seekable.Position
    $result = $engine.Recognize()
    if ($result -and $result.Text) {
      $parts.Add($result.Text)
      $idle = 0
    } else {
      $idle++
    }
    if ($seekable.Position -ge $seekable.Length) { break }
    # No phrase and no progress through the audio for three calls: the rest is silence or stalled. Stop here
    # and keep the words already heard, rather than spin until dictate_stop kills the process.
    if ($seekable.Position -eq $before -and $idle -ge 3) { break }
  }
  $engine.Dispose()

  Write-Output ("IRIS_DICTATE_TEXT:" + (($parts -join " ").Trim()))
} catch {
  Write-Output ("IRIS_DICTATE_ERROR:" + $_.Exception.Message)
}
