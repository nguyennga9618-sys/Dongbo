Add-Type -AssemblyName System.Drawing
function Make-Licence($path, $side) {
  $w = 640; $h = 400
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::FromArgb(230, 238, 248))
  $fontTitle = New-Object System.Drawing.Font 'Arial', 16, ([System.Drawing.FontStyle]::Bold)
  $font = New-Object System.Drawing.Font 'Arial', 12
  $brush = [System.Drawing.Brushes]::Black
  $blue = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(11, 92, 171))
  if ($side -eq 'front') {
    $g.FillRectangle($blue, 0, 0, $w, 48)
    $g.DrawString('AUSTRALIAN DRIVER LICENCE - NSW', $fontTitle, [System.Drawing.Brushes]::White, 16, 12)
    $g.FillRectangle([System.Drawing.Brushes]::Gray, 24, 80, 120, 150)
    $g.DrawString('PHOTO', $font, [System.Drawing.Brushes]::White, 55, 145)
    $g.DrawString('Licence No 12345678', $font, $brush, 170, 80)
    $g.DrawString('Surname TESTUSER', $font, $brush, 170, 110)
    $g.DrawString('Given names ALEX SAMPLE', $font, $brush, 170, 140)
    $g.DrawString('DOB 01/01/1990', $font, $brush, 170, 170)
    $g.DrawString('Address 12 Test St Sydney NSW 2000', $font, $brush, 170, 200)
    $g.DrawString('Expiry 01/01/2030  Class C', $font, $brush, 170, 230)
  } else {
    $g.FillRectangle($blue, 0, 0, $w, 48)
    $g.DrawString('DRIVER LICENCE - REVERSE', $fontTitle, [System.Drawing.Brushes]::White, 16, 12)
    $g.DrawString('Card Number 9876 5432 1098', $font, $brush, 24, 80)
    $g.DrawString('Conditions None', $font, $brush, 24, 120)
    $g.DrawString('Barcode area', $font, $brush, 24, 180)
    for ($i = 0; $i -lt 200; $i += 3) {
      $g.FillRectangle([System.Drawing.Brushes]::Black, 24 + $i, 220, 2, 60)
    }
  }
  $g.DrawString('UAT DUMMY ID', $font, [System.Drawing.Brushes]::DarkGray, 480, 360)
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $g.Dispose(); $bmp.Dispose()
  Write-Output "$path $((Get-Item $path).Length)"
}
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
Make-Licence (Join-Path $dir 'licence_front.jpg') 'front'
Make-Licence (Join-Path $dir 'licence_back.jpg') 'back'
