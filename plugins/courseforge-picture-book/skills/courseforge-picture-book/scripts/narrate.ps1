# Optional local Windows PowerShell 5.1 narration. No online voice service.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Book,
    [Parameter(Mandatory=$true)][string]$Output,
    [string]$VoiceName,
    [string]$Language = 'zh-CN',
    [ValidateRange(0.5,2.0)][double]$Rate = 0.88,
    [string[]]$PageId,
    [switch]$Replace
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime] | Out-Null
[Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }) | Select-Object -First 1
function Wait-BookSpeechOperation($op,$type){
    $t=$asTask.MakeGenericMethod($type).Invoke($null,@($op))
    $t.Wait()
    $t.Result
}
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$available = @($voices | Where-Object { $_.Language -eq $Language })
if ($VoiceName) { $available = @($available | Where-Object { $_.DisplayName -eq $VoiceName }) }
if (!$available.Count) { throw "No installed voice matching $Language $VoiceName" }
$story = Get-Content -LiteralPath $Book -Raw -Encoding UTF8 | ConvertFrom-Json
$pages = @($story.pages | Where-Object { if ($PageId) { $PageId -contains $_.id } else { $null -ne $_.motion } })
if (!$pages.Count) { throw 'No matching pages. Set motion or supply -PageId.' }
$destination = [IO.Path]::GetFullPath($Output)
$names = @{}
foreach ($page in $pages) {
    if ([string]::IsNullOrWhiteSpace($page.id) -or $page.id -notmatch '^[\p{L}\p{N}_-]+$' -or $names.ContainsKey($page.id)) {
        throw "Use unique filename-safe page IDs for narration: $($page.id)"
    }
    $names[$page.id] = $true
    foreach ($ext in @('.wav','.json')) {
        $path = Join-Path $destination ($page.id + $ext)
        if ((Test-Path -LiteralPath $path) -and !$Replace) { throw "Output exists, use a fresh directory or -Replace: $path" }
    }
}
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
try {
    $voice.Voice = $available[0]
    $voice.Options.IncludeWordBoundaryMetadata = $true
    $voice.Options.IncludeSentenceBoundaryMetadata = $false
    $voice.Options.SpeakingRate = $Rate
    [IO.Directory]::CreateDirectory($destination) | Out-Null
    foreach ($page in $pages) {
        $stream = Wait-BookSpeechOperation ($voice.SynthesizeTextToStreamAsync($page.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
        try {
            $words = @()
            foreach ($track in $stream.TimedMetadataTracks) {
                if (@($track.Cues).Count -gt $words.Count) {
                    $words = @(foreach ($cue in $track.Cues) {
                        $i = [int]$cue.StartPositionInInput
                        $n = [int]$cue.EndPositionInInput + 1
                        if ($n -gt $i -and $n -le $page.text.Length) {
                            [ordered]@{text=$page.text.Substring($i,$n-$i);start=$i;end=$n;ms=[math]::Round($cue.StartTime.TotalMilliseconds)}
                        }
                    })
                }
            }
            if (!$words.Count) { throw "Missing word times for $($page.id)" }
            $reader = [Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
            try {
                $got = Wait-BookSpeechOperation ($reader.LoadAsync($stream.Size)) ([UInt32])
                $bytes = [byte[]]::new($got)
                $reader.ReadBytes($bytes)
            } finally { $reader.Dispose() }
            $avg = [BitConverter]::ToUInt32($bytes,28)
            $at = 12
            while ($at + 8 -le $got -and [Text.Encoding]::ASCII.GetString($bytes,$at,4) -ne 'data') {
                $length = [BitConverter]::ToUInt32($bytes,$at+4)
                $at += 8 + $length + ($length % 2)
            }
            if ($at + 8 -gt $got -or !$avg) { throw 'Invalid WAV output' }
            $duration = [math]::Round([BitConverter]::ToUInt32($bytes,$at+4) * 1000.0 / $avg)
            $out = Join-Path $destination $page.id
            $meta = [ordered]@{text=$page.text;duration=$duration;words=$words}
            [IO.File]::WriteAllBytes(($out+'.wav'),$bytes)
            [IO.File]::WriteAllText(($out+'.json'),(ConvertTo-Json -InputObject $meta -Depth 6),[Text.UTF8Encoding]::new($false))
            Write-Output "$($page.id)  $duration ms  $($words.Count) words  $($voice.Voice.DisplayName)"
        } finally { $stream.Dispose() }
    }
} finally { $voice.Dispose() }
