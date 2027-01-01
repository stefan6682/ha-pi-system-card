# Renders the README pictures with Microsoft Edge. Start demo/serve.ps1 -Port 8769 first.
$root = Split-Path -Parent $PSScriptRoot
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
$temp = Join-Path $env:TEMP "pi-system-card-edge"
$pictures = @(
  @{ card = "dark"; file = "card-dark.png"; size = "480,976" },
  @{ card = "light"; file = "card-light.png"; size = "480,976" },
  @{ card = "editor"; file = "editor.png"; size = "480,772" },
  @{ card = "compact"; file = "compact.png"; size = "480,440" },
  @{ card = "models"; file = "models.png"; size = "960,675" }
)
foreach ($p in $pictures) {
  Start-Process $edge -Wait -ArgumentList "--headless=new", "--disable-gpu", "--hide-scrollbars", "--user-data-dir=`"$temp`"", "--force-device-scale-factor=2", "--virtual-time-budget=6000", "--window-size=$($p.size)", "--screenshot=`"$root\images\$($p.file)`"", "http://127.0.0.1:8769/demo/readme-image.html?card=$($p.card)"
}
Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
