Write-Host "Menjalankan AetherAI Engine (Mode Server HP & Desktop)..." -ForegroundColor Cyan

$venvPython = Join-Path $PSScriptRoot "backend\.venv\Scripts\python.exe"
$pythonExe = if (Test-Path $venvPython) { $venvPython } else { "python" }

$distIndex = Join-Path $PSScriptRoot "frontend\dist\index.html"
if (-not (Test-Path $distIndex)) {
  Write-Host "Build frontend belum ditemukan, menjalankan npm run build..." -ForegroundColor Yellow
  Push-Location (Join-Path $PSScriptRoot "frontend")
  npm.cmd run build
  Pop-Location
}

$lanIp = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object {
    $_.IPAddress -notlike "127.*" -and
    $_.IPAddress -notlike "169.254.*" -and
    $_.InterfaceAlias -notmatch "vEthernet|Loopback|Virtual|WSL"
  } |
  Select-Object -First 1 -ExpandProperty IPAddress

Write-Host ""
Write-Host "Akses Desktop : http://127.0.0.1:8000" -ForegroundColor Green
if ($lanIp) {
  Write-Host "Akses HP (Wi-Fi yang sama) : http://${lanIp}:8000" -ForegroundColor Green
} else {
  Write-Host "Akses HP (Wi-Fi yang sama) : http://<IP-PC-ANDA>:8000" -ForegroundColor Yellow
}
Write-Host ""
Write-Host "Android (Chrome): Menu (titik 3) -> Instal aplikasi / Tambahkan ke layar utama" -ForegroundColor Cyan
Write-Host "iPhone (Safari) : Tombol Bagikan (Share) -> Tambah ke Layar Utama" -ForegroundColor Cyan
Write-Host "Catatan: Untuk fitur Install PWA penuh di browser HP, gunakan HTTPS (mis. Cloudflare Tunnel / ngrok) atau localhost." -ForegroundColor DarkGray
Write-Host ""

Push-Location (Join-Path $PSScriptRoot "backend")
try {
  & $pythonExe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
} finally {
  Pop-Location
}
