Write-Host "Menjalankan AetherAI Engine..." -ForegroundColor Cyan

$backendJob = Start-Process -FilePath "$PSScriptRoot\backend\.venv\Scripts\python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--reload" `
  -WorkingDirectory "$PSScriptRoot\backend" `
  -PassThru

$frontendJob = Start-Process -FilePath "npm.cmd" `
  -ArgumentList "run", "dev" `
  -WorkingDirectory "$PSScriptRoot\frontend" `
  -PassThru

Write-Host "Backend API : http://127.0.0.1:8000 (PID: $($backendJob.Id))" -ForegroundColor Green
Write-Host "Frontend UI : http://localhost:5173 (PID: $($frontendJob.Id))" -ForegroundColor Green
Write-Host "Tekan Ctrl+C atau tutup jendela ini untuk menghentikan server." -ForegroundColor Yellow

try {
  Wait-Process -Id $backendJob.Id, $frontendJob.Id
} finally {
  if (!$backendJob.HasExited) { Stop-Process -Id $backendJob.Id -Force }
  if (!$frontendJob.HasExited) { Stop-Process -Id $frontendJob.Id -Force }
}
