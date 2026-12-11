# Chat mode: a picture pasted into the composer (Ctrl+V with no text on the clipboard) is saved as
# a PNG for Claude Code, which takes its path. Prints "ok" when there was one.
# powershell -STA -File paste-image.ps1 <png file>
param($out)
Add-Type -AssemblyName System.Windows.Forms
$picture = [Windows.Forms.Clipboard]::GetImage()
if ($picture) {
  New-Item -ItemType Directory -Force -Path (Split-Path $out) | Out-Null
  $picture.Save($out, [Drawing.Imaging.ImageFormat]::Png)
  'ok'
}
