# Simple static server for the Nouvorish site.
# Usage: powershell -ExecutionPolicy Bypass -File .\_serve.ps1 [-Port 8771]

param([int]$Port = 8771)

$baseDir = $PSScriptRoot
$listener = New-Object System.Net.HttpListener
$prefix = "http://127.0.0.1:$Port/"
$listener.Prefixes.Add($prefix)

try {
    $listener.Start()
} catch [System.Net.HttpListenerException] {
    Write-Host ""
    Write-Host "Port $Port is already in use (another server is running)." -ForegroundColor Red
    Write-Host "Either stop it, or start this one on a free port:" -ForegroundColor Yellow
    Write-Host "    powershell -ExecutionPolicy Bypass -File .\_serve.ps1 -Port 8772"
    Write-Host ""
    Write-Host "To find and stop the old server:" -ForegroundColor Yellow
    Write-Host "    netstat -ano | findstr :$Port"
    Write-Host "    taskkill /PID <pid> /F"
    Write-Host ""
    exit 1
}

Write-Output "Listening on $prefix"
Write-Output "Root: $baseDir"
Write-Output "Press Ctrl+C to stop"

while ($listener.IsListening) {
    $context = $listener.GetContext()
    $url = $context.Request.Url.LocalPath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($url)) { $url = 'index.html' }
    $path = Join-Path $baseDir $url

    if (-not (Test-Path $path -PathType Leaf)) {
        $notFound = [System.Text.Encoding]::UTF8.GetBytes('Not found')
        $context.Response.StatusCode = 404
        $context.Response.OutputStream.Write($notFound, 0, $notFound.Length)
        $context.Response.Close()
        continue
    }

    $ext = [System.IO.Path]::GetExtension($path).ToLower()
    $mime = switch ($ext) {
        '.html' { 'text/html; charset=utf-8' }
        '.css'  { 'text/css; charset=utf-8' }
        '.js'   { 'application/javascript; charset=utf-8' }
        '.pdf'  { 'application/pdf' }
        '.png'  { 'image/png' }
        '.jpg'  { 'image/jpeg' }
        '.jpeg' { 'image/jpeg' }
        '.svg'  { 'image/svg+xml' }
        '.ico'  { 'image/x-icon' }
        default { 'application/octet-stream' }
    }

    $content = [System.IO.File]::ReadAllBytes($path)
    $context.Response.ContentType = $mime
    $context.Response.ContentLength64 = $content.Length
    $context.Response.OutputStream.Write($content, 0, $content.Length)
    $context.Response.Close()
}
