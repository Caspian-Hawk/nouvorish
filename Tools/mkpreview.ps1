$src = "C:\Users\4CFA~1\AppData\Local\Temp\koda-desktop-6sCHJQ\Site\index.html"
$dst = "C:\Users\4CFA~1\AppData\Local\Temp\koda-desktop-6sCHJQ\Site\_preview.html"

$html = [System.IO.File]::ReadAllText($src, [System.Text.Encoding]::UTF8)

$inject = @'
<style>
html, body { height: auto !important; overflow: visible !important; }
body { zoom: .4 !important; }
.nav { position: absolute !important; }
.hero { min-height: 640px !important; }
html.js .reveal { opacity: 1 !important; transform: none !important; }
</style>
</head>
'@

$html = $html.Replace('</head>', $inject)
[System.IO.File]::WriteAllText($dst, $html, (New-Object System.Text.UTF8Encoding($false)))
Write-Output "preview written"
