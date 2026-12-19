param([string]$ScriptPath)
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.SelectVoice('Microsoft David Desktop')
$voice.Rate = -2
$lines = Get-Content -Encoding UTF8 -LiteralPath $ScriptPath
for ($i = 0; $i -lt $lines.Count; $i++) {
    $voice.SetOutputToWaveFile("$PWD\tmp\voice$i.wav")
    $voice.Speak($lines[$i])
    $voice.SetOutputToNull()
}
$voice.Dispose()
