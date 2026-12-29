# LightDeck Console - PowerPoint helper (light follows the slides)
# Part of LightDeck Console (fork of QLC+), Apache License 2.0 - http://www.apache.org/licenses/LICENSE-2.0.txt
#
# What it does: while a PowerPoint slide show is running on this Windows PC, it reads the current slide every 0.3 s
# (COM automation, read only) and, when something changes, tells LightDeck Console:
#   song  = section name of the slide (PowerPoint: Home > Section), otherwise the file name
#   part  = marker in the speaker notes in square brackets, e.g. [Refrain], [Verse 2], [Lesung] (reading), [Ansage]
#   index = slide number in the show
# It sends an HTTP POST to <LightDeck>/api/v2/present with the key in the header X-LightDeck-Key (never in the address),
# only to the address given with -Url. It does not change PowerPoint, needs no admin rights and installs nothing.
#
# Start (Windows PowerShell 5.1, the "powershell.exe" that comes with Windows):
#   powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url http://192.168.1.10:9999 -Key abcd2345efgh6789
# The key can also come from the environment variable LIGHTDECK_KEY (then it is not visible in the process list):
#   set LIGHTDECK_KEY=abcd2345efgh6789  and start without -Key
# Stop: Ctrl+C or close the window. Help in LightDeck: Setup > Service > Presentation > PowerPoint.

param(
    [Parameter(Mandatory = $true)][string]$Url,
    [string]$Key = $env:LIGHTDECK_KEY,
    [double]$Interval = 0.3,
    [switch]$Once
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2

# Only http(s) addresses without a path; the helper talks to this one address only
$base = $null
try { $base = [Uri]$Url } catch { }
if ($base -eq $null -or ($base.Scheme -ne 'http' -and $base.Scheme -ne 'https') -or [string]::IsNullOrEmpty($base.Host)) {
    Write-Error "Url must look like http://192.168.1.10:9999"
    exit 2
}
if ($Key -notmatch '^[A-Za-z0-9]{8,64}$') {
    Write-Error "Key looks wrong (Setup > Service > Presentation shows it)"
    exit 2
}
$endpoint = $base.GetLeftPart([UriPartial]::Authority) + '/api/v2/present'
# directly to LightDeck, never through a proxy configured on this PC (the key would pass through it)
[Net.WebRequest]::DefaultWebProxy = New-Object Net.WebProxy
if ($Interval -lt 0.1) { $Interval = 0.1 }

function Get-Marker([string]$notes) {
    # first [ ... ] in the notes, at most 40 characters
    if ($notes -match '\[([^\]\r\n]{1,40})\]') { return $Matches[1].Trim() }
    return ''
}

function Get-State {
    $pp = $null
    try { $pp = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch { return $null }
    if ($pp.SlideShowWindows.Count -lt 1) { return @{ type = 'blank'; song = ''; part = ''; index = -1; ref = '' } }
    $win = $pp.SlideShowWindows.Item(1)
    $view = $win.View
    $pres = $win.Presentation
    # 3 = black screen, 4 = white screen, 5 = done
    $st = [int]$view.State
    if ($st -eq 3 -or $st -eq 4 -or $st -eq 5) { return @{ type = 'blank'; song = ''; part = ''; index = -1; ref = '' } }
    $slide = $view.Slide
    $section = ''
    try {
        if ($pres.SectionProperties.Count -gt 0 -and $slide.sectionIndex -ge 1) { $section = [string]$pres.SectionProperties.Name($slide.sectionIndex) }
    } catch { }
    $notes = ''
    try { $notes = [string]$slide.NotesPage.Shapes.Placeholders.Item(2).TextFrame.TextRange.Text } catch { }
    $title = ''
    try { if ($slide.Shapes.HasTitle) { $title = [string]$slide.Shapes.Title.TextFrame.TextRange.Text } } catch { }
    $file = [IO.Path]::GetFileNameWithoutExtension([string]$pres.Name)
    $song = $section
    if ([string]::IsNullOrWhiteSpace($song)) { $song = $file }
    $part = Get-Marker $notes
    return @{ type = ''; song = $song; part = $part; index = [int]$view.CurrentShowPosition; ref = ($file + '#' + $song); text = $title }
}

function Send-State($s) {
    $body = @{ source = 'powerpoint'; song = $s.song; part = $s.part; index = $s.index; type = $s.type; ref = $s.ref }
    if ($s.ContainsKey('text')) { $body.text = $s.text }
    $json = $body | ConvertTo-Json -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    try {
        Invoke-RestMethod -Uri $endpoint -Method Post -Headers @{ 'X-LightDeck-Key' = $Key } -ContentType 'application/json; charset=utf-8' `
            -Body $bytes -TimeoutSec 3 -MaximumRedirection 0 | Out-Null
        return $true
    } catch {
        Write-Warning ("LightDeck: " + $_.Exception.Message)
        return $false
    }
}

Write-Host "LightDeck PowerPoint helper - sending to $endpoint (Ctrl+C stops)"
$last = ''
$lastSent = [DateTime]::MinValue
while ($true) {
    $s = $null
    try { $s = Get-State } catch { $s = $null }
    if ($s -ne $null) {
        $sig = '{0}|{1}|{2}|{3}' -f $s.type, $s.song, $s.part, $s.index
        # on change, and every 10 s as a sign of life
        if ($sig -ne $last -or ((Get-Date) - $lastSent).TotalSeconds -ge 10) {
            if (Send-State $s) { $last = $sig; $lastSent = Get-Date }
            if ($sig -ne $last) { Start-Sleep -Seconds 2 }
        }
    }
    if ($Once) { break }
    Start-Sleep -Milliseconds ([int]($Interval * 1000))
}
