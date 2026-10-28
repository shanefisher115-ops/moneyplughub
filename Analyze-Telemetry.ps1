$logPath = "ecosystem_telemetry.json"
if (-not (Test-Path $logPath)) { Write-Host "Log not found." -ForegroundColor Yellow; return }
$telemetry = Get-Content -Path $logPath | ConvertFrom-Json
$totalTicks = $telemetry.Count
Write-Host "Total Ticks: $totalTicks | Peak Pop: $(($telemetry | Measure-Object -Property Population -Maximum).Maximum)"
