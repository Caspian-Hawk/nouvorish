param(
  [Parameter(Mandatory=$true)][string]$InPath,
  [Parameter(Mandatory=$true)][string]$OutPath,
  [double]$TopFraction = 0.5,
  [double]$RightFraction = 1.0,
  [int]$Quality = 86
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$img = [System.Drawing.Image]::FromFile((Resolve-Path $InPath))
try {
  $w = $img.Width
  $h = $img.Height
  $top = [int][math]::Round($h * $TopFraction)
  $newH = $h - $top
  $newW = [int][math]::Round($w * $RightFraction)

  $bmp = New-Object System.Drawing.Bitmap($newW, $newH)
  try {
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $srcRect = New-Object System.Drawing.Rectangle(0, $top, $newW, $newH)
      $dstRect = New-Object System.Drawing.Rectangle(0, 0, $newW, $newH)
      $g.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    } finally { $g.Dispose() }

    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
      Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
    $encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
      [System.Drawing.Imaging.Encoder]::Quality, [long]$Quality)
    $bmp.Save((Join-Path (Get-Location) $OutPath), $codec, $encParams)
  } finally { $bmp.Dispose() }
} finally { $img.Dispose() }

Write-Output ("OK: {0}x{1} -> {2}x{3} (top={4})" -f $w, $h, $newW, $newH, $top)
