# LightDeck Console - PowerPoint helper (light follows the slides)
# Part of LightDeck Console (fork of QLC+), Apache License 2.0 - http://www.apache.org/licenses/LICENSE-2.0.txt
#
# What it does: while a PowerPoint slide show is running on this Windows PC, it reads the current slide every 0.3 s
# (COM automation, read only) and, when something changes, tells LightDeck Console:
#   song  = section name of the slide (PowerPoint: Home > Section), otherwise the file name
#   part  = marker in the speaker notes in square brackets, e.g. [Refrain], [Verse 2], [Lesung] (reading), [Ansage]
#   index = slide number in the show
# For one file with all songs (often without titles): once per file it also sends the list of slides - slide count, file name,
# a fingerprint (SHA-256 of all slide texts) and the short visible text of each slide (at most 300 characters per slide,
# 200 000 in total, plus a flag for empty/black slides). LightDeck suggests which slides belong to which song and part
# (Setup > Service > Presentation > Match slides). After that only the slide number is sent.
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

$MaxSlideText = 300
$MaxTotalText = 200000
$MaxSlides = 1000

function Get-SlideText($slide) {
    # visible text of all shapes (title, text boxes, placeholders), in order; lines kept
    $parts = New-Object System.Collections.Generic.List[string]
    foreach ($shape in $slide.Shapes) {
        try {
            # only what the audience sees: hidden shapes (Visible = msoFalse) are skipped
            if ([int]$shape.Visible -ne 0 -and $shape.HasTextFrame -and $shape.TextFrame.HasText) {
                $t = [string]$shape.TextFrame.TextRange.Text
                if (-not [string]::IsNullOrWhiteSpace($t)) { $parts.Add($t.Trim()) }
            }
        } catch { }
        if ($parts.Count -ge 20) { break }
    }
    $text = ($parts -join "`n") -replace "[\r\v\u2028\u2029]+", "`n" -replace "[\x00-\x09\x0B-\x1F\x7F]", ' '
    if ($text.Length -gt $MaxSlideText) { $text = $text.Substring(0, $MaxSlideText) }
    return $text
}

function Get-SlideList($pres) {
    # list of slides + fingerprint (SHA-256 of all texts); empty slide = no visible text (black, empty or picture only)
    $list = New-Object System.Collections.Generic.List[object]
    $total = 0
    $count = [int]$pres.Slides.Count
    for ($i = 1; $i -le [Math]::Min($count, $MaxSlides); $i++) {
        $t = ''
        try {
            $sl = $pres.Slides.Item($i)
            # hidden slides (not shown in the slide show) are sent without text
            if ([int]$sl.SlideShowTransition.Hidden -eq 0) { $t = Get-SlideText $sl }
        } catch { }
        if ($total + $t.Length -gt $MaxTotalText) { $t = '' }
        $total += $t.Length
        $list.Add(@{ t = $t; b = [string]::IsNullOrWhiteSpace($t) })
    }
    $all = ($list | ForEach-Object { $_.t }) -join [string][char]1
    $sha = [Security.Cryptography.SHA256]::Create()
    $hash = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes([string]$count + "`n" + $all))
    $fp = (($hash | ForEach-Object { $_.ToString('x2') }) -join '').Substring(0, 32)
    return @{ fp = $fp; count = $count; slides = $list; name = [IO.Path]::GetFileName([string]$pres.Name) }
}

$script:fileCache = $null
$script:fileKey = ''
$script:fileAt = [DateTime]::MinValue

function Get-File($pres) {
    # read the slide list again when the file (name, slide count) changes, otherwise every 60 s (texts edited during the show)
    $key = [string]$pres.FullName + '|' + [string]$pres.Slides.Count
    if ($key -ne $script:fileKey -or ((Get-Date) - $script:fileAt).TotalSeconds -ge 60) {
        $script:fileCache = Get-SlideList $pres
        $script:fileKey = $key
        $script:fileAt = Get-Date
    }
    return $script:fileCache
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
    $f = $null
    try { $f = Get-File $pres } catch { $f = $null }
    $text = $title
    $pos = [int]$view.CurrentShowPosition
    $num = [int]$slide.SlideIndex
    if ($f -ne $null -and $num -ge 1 -and $num -le $f.slides.Count) { $text = $f.slides[$num - 1].t }
    return @{ type = ''; song = $song; part = $part; index = $pos; slide = $num; ref = ($file + '#' + $song); text = $text; file = $f }
}

$script:sentFp = ''

function Send-State($s) {
    $body = @{ source = 'powerpoint'; song = $s.song; part = $s.part; index = $s.index; type = $s.type; ref = $s.ref }
    if ($s.ContainsKey('text')) { $body.text = $s.text }
    $f = $null
    if ($s.ContainsKey('file')) { $f = $s.file }
    if ($f -ne $null) {
        $body.slide = $s.slide
        $body.file = @{ name = $f.name; fp = $f.fp; count = $f.count }
        # the full list only once per file (LightDeck answers want = 'slides' if it does not know the file)
        if ($f.fp -ne $script:sentFp) { $body.slides = @($f.slides) }
    }
    $json = $body | ConvertTo-Json -Compress -Depth 5
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    try {
        $r = Invoke-RestMethod -Uri $endpoint -Method Post -Headers @{ 'X-LightDeck-Key' = $Key } -ContentType 'application/json; charset=utf-8' `
            -Body $bytes -TimeoutSec 5 -MaximumRedirection 0
        if ($f -ne $null) {
            if ($body.ContainsKey('slides')) { $script:sentFp = $f.fp }
            if ($r -ne $null -and $r.PSObject.Properties['want'] -and $r.want -eq 'slides') { $script:sentFp = ''; $script:resend = $true }
        }
        return $true
    } catch {
        Write-Warning ("LightDeck: " + $_.Exception.Message)
        return $false
    }
}

$script:resend = $false
Write-Host "LightDeck PowerPoint helper - sending to $endpoint (Ctrl+C stops)"
$last = ''
$lastSent = [DateTime]::MinValue
while ($true) {
    $s = $null
    try { $s = Get-State } catch { $s = $null }
    if ($s -ne $null) {
        $fp = ''
        if ($s.ContainsKey('file') -and $s.file -ne $null) { $fp = $s.file.fp }
        $sig = '{0}|{1}|{2}|{3}|{4}' -f $s.type, $s.song, $s.part, $s.index, $fp
        # on change, and every 10 s as a sign of life (and right away when LightDeck asks for the slide list)
        if ($sig -ne $last -or $script:resend -or ((Get-Date) - $lastSent).TotalSeconds -ge 10) {
            $script:resend = $false
            if (Send-State $s) { $last = $sig; $lastSent = Get-Date }
            if ($sig -ne $last) { Start-Sleep -Seconds 2 }
        }
    }
    if ($Once) { break }
    Start-Sleep -Milliseconds ([int]($Interval * 1000))
}
