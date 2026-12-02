param(
  [Parameter(Mandatory=$true)][string]$InPath,
  [Parameter(Mandatory=$true)][string]$OutPath
)

$ErrorActionPreference = 'Stop'

$script:sb = New-Object System.Text.StringBuilder
$script:para = New-Object System.Collections.Generic.List[string]
$script:listKind = ''
$script:inTable = $false

function Esc([string]$s) {
  if ($null -eq $s) { return '' }
  $s = $s -replace '&', '&amp;'
  $s = $s -replace '<', '&lt;'
  $s = $s -replace '>', '&gt;'
  return $s
}

function Inline([string]$s) {
  if ($null -eq $s) { return '' }
  $s = [regex]::Replace($s, '`([^`]+?)`', '<code>$1</code>')
  $s = [regex]::Replace($s, '\*\*(.+?)\*\*', '<strong>$1</strong>')
  $s = [regex]::Replace($s, '(?<![\*\w])\*([^\*]+?)\*(?![\*\w])', '<em>$1</em>')
  $s = [regex]::Replace($s, '\[([^\]]+)\]\(([^\)]+)\)', '<a href="$2">$1</a>')
  return $s
}

function Slug([string]$s) {
  $s = $s.ToLowerInvariant()
  $s = [regex]::Replace($s, '[^\p{L}\p{Nd}\s\-]', '')
  $s = [regex]::Replace($s, '\s+', '-')
  return $s
}

function FlushPara {
  if ($script:para.Count -gt 0) {
    $text = ($script:para -join ' ')
    [void]$script:sb.AppendLine('<p>' + (Inline $text) + '</p>')
    $script:para.Clear()
  }
}

function FlushList {
  if ($script:listKind -ne '') {
    [void]$script:sb.AppendLine("</$($script:listKind)>")
    $script:listKind = ''
  }
}

function FlushTable {
  if ($script:inTable) {
    [void]$script:sb.AppendLine('</tbody></table>')
    $script:inTable = $false
  }
}

$md = [System.IO.File]::ReadAllText($InPath, [System.Text.Encoding]::UTF8)
$lines = $md -split "\r?\n"

$hrIdx = -1
for ($i = 0; $i -lt $lines.Count; $i++) {
  if ($lines[$i].Trim() -eq '---') { $hrIdx = $i; break }
}

$headerLines = @()
$bodyLines = @()
if ($hrIdx -gt 0) {
  $headerLines = $lines[0..($hrIdx - 1)]
  if ($hrIdx + 1 -le $lines.Count - 1) {
    $bodyLines = $lines[($hrIdx + 1)..($lines.Count - 1)]
  }
} else {
  $bodyLines = $lines
}

$title = ''
$subtitle = ''
$meta = @()
foreach ($hl in $headerLines) {
  $t = $hl.Trim()
  if ($t -eq '') { continue }
  if ($t -match '^#\s+(.*)$') { $title = $Matches[1]; continue }
  if ($t -match '^##\s+(.*)$') { $subtitle = $Matches[1]; continue }
  $meta += $t
}
if ($title -eq '') { $title = 'Game Design Document' }

[void]$sb.AppendLine('<div class="title-page">')
[void]$sb.AppendLine('<div class="rule"></div>')
[void]$sb.AppendLine('<h1 class="book-title">' + (Inline (Esc $title)) + '</h1>')
if ($subtitle -ne '') {
  [void]$sb.AppendLine('<div class="book-subtitle">' + (Inline (Esc $subtitle)) + '</div>')
}
[void]$sb.AppendLine('<div class="rule"></div>')
if ($meta.Count -gt 0) {
  [void]$sb.AppendLine('<div class="book-meta">')
  foreach ($m in $meta) { [void]$sb.AppendLine('<p>' + (Inline (Esc $m)) + '</p>') }
  [void]$sb.AppendLine('</div>')
  [void]$sb.AppendLine('<div class="rule"></div>')
}
[void]$sb.AppendLine('</div>')
[void]$sb.AppendLine('<div class="page-break"></div>')

$inCode = $false

foreach ($raw in $bodyLines) {
  $trim = $raw.Trim()

  if ($trim -match '^```') {
    FlushPara; FlushList; FlushTable
    if (-not $inCode) {
      [void]$sb.AppendLine('<pre><code>')
      $inCode = $true
    } else {
      [void]$sb.AppendLine('</code></pre>')
      $inCode = $false
    }
    continue
  }

  if ($inCode) {
    [void]$sb.AppendLine((Esc $raw))
    continue
  }

  if ($trim -eq '') {
    FlushPara; FlushList; FlushTable
    continue
  }

  if ($trim -match '^(#{1,6})\s+(.*)$') {
    FlushPara; FlushList; FlushTable
    $level = $Matches[1].Length
    $text = $Matches[2]
    $slug = Slug $text
    [void]$sb.AppendLine("<h$level id=`"$slug`">" + (Inline (Esc $text)) + "</h$level>")
    continue
  }

  if ($trim -match '^---+$') {
    FlushPara; FlushList; FlushTable
    [void]$sb.AppendLine('<hr>')
    continue
  }

  if ($trim.StartsWith('|')) {
    FlushPara; FlushList
    if ($trim -match '^\|[\s\-:\|]+\|$') { continue }
    $cells = $trim.Trim('|') -split '\|'
    if (-not $inTable) {
      [void]$sb.AppendLine('<table><thead>')
      $th = ($cells | ForEach-Object { '<th>' + (Inline (Esc $_.Trim())) + '</th>' }) -join ''
      [void]$sb.AppendLine("<tr>$th</tr></thead><tbody>")
      $script:inTable = $true
    } else {
      $td = ($cells | ForEach-Object { '<td>' + (Inline (Esc $_.Trim())) + '</td>' }) -join ''
      [void]$sb.AppendLine("<tr>$td</tr>")
    }
    continue
  } else {
    FlushTable
  }

  if ($trim -match '^[-*]\s+(.*)$') {
    FlushPara
    if ($listKind -ne 'ul') { FlushList; [void]$sb.AppendLine('<ul>'); $script:listKind = 'ul' }
    [void]$sb.AppendLine('<li>' + (Inline (Esc $Matches[1])) + '</li>')
    continue
  }

  if ($trim -match '^\d+\.\s+(.*)$') {
    FlushPara
    if ($listKind -ne 'ol') { FlushList; [void]$sb.AppendLine('<ol>'); $script:listKind = 'ol' }
    [void]$sb.AppendLine('<li>' + (Inline (Esc $Matches[1])) + '</li>')
    continue
  }

  FlushList
  $para.Add((Esc $trim))
}

FlushPara; FlushList; FlushTable
if ($inCode) { [void]$sb.AppendLine('</code></pre>') }

$css = @'
@page { size: A4; margin: 19mm 17mm 17mm 17mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: Georgia, "Times New Roman", serif; font-size: 10.2pt; line-height: 1.52; color: #1d1a16; margin: 0; }
@media screen {
  body { max-width: 210mm; margin: 0 auto; padding: 16mm 17mm 24mm 17mm; background: #fdfbf7; }
  .page-break { display: none; }
}
.title-page { padding-top: 58mm; text-align: center; }
.title-page .rule { width: 62mm; margin: 7mm auto; border-top: 0.8px solid #9a7a4a; }
.book-title { font-size: 44pt; letter-spacing: 5px; margin: 0 0 5mm 0; color: #4a1a1a; font-weight: 700; border: none; padding: 0; }
.book-subtitle { font-size: 14pt; letter-spacing: 1.5px; color: #6b4a2a; margin: 0; font-variant: small-caps; }
.book-meta { font-size: 10.5pt; color: #3a332c; line-height: 2.0; }
.book-meta p { margin: 0; text-align: center; }
.book-meta strong { color: #4a1a1a; }
.page-break { page-break-after: always; }
h1, h2, h3, h4, h5, h6 { font-family: Georgia, "Times New Roman", serif; color: #4a1a1a; line-height: 1.25; page-break-after: avoid; }
h2 { font-size: 17pt; margin: 11mm 0 4mm 0; padding-bottom: 2mm; border-bottom: 1.2px solid #c9b08a; }
h3 { font-size: 12.6pt; margin: 7mm 0 2.5mm 0; color: #6b2a2a; }
h4 { font-size: 11pt; margin: 5mm 0 2mm 0; }
h5, h6 { font-size: 10.2pt; margin: 4mm 0 1.5mm 0; }
p { margin: 0 0 3.2mm 0; text-align: justify; }
ul, ol { margin: 0 0 3.4mm 0; padding-left: 6mm; }
li { margin-bottom: 1.4mm; }
strong { color: #2a1a10; }
a { color: #6b2a2a; text-decoration: none; }
code { font-family: Consolas, "Courier New", monospace; font-size: 8.8pt; background: #f4efe6; padding: 0.3mm 1.2mm; }
pre { background: #f7f2e9; border-left: 2.5px solid #b99a6b; padding: 3mm 4mm; margin: 0 0 4mm 0; page-break-inside: avoid; }
pre code { background: none; padding: 0; font-size: 7.4pt; line-height: 1.35; white-space: pre; }
table { width: 100%; border-collapse: collapse; margin: 0 0 4.5mm 0; font-size: 8.6pt; page-break-inside: auto; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th { background: #efe4d2; color: #3a1a10; text-align: left; padding: 1.8mm 2mm; border: 0.6px solid #c8b79c; font-weight: 700; }
td { padding: 1.6mm 2mm; border: 0.6px solid #d8ccb8; vertical-align: top; }
tbody tr:nth-child(even) { background: #faf7f1; }
hr { border: none; border-top: 0.8px solid #d8ccb8; margin: 7mm 0; }
'@

$html = @"
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>$title</title>
<style>
$css
</style>
</head>
<body>
$($sb.ToString())
</body>
</html>
"@

$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($OutPath, $html, $utf8)
Write-Output ("HTML written: " + $OutPath)
Write-Output ("Length: " + $html.Length + " chars")
