while ($true) {
    Write-Host "[PRIMORDIA-OS] Spinning up ecosystem core daemon..." -ForegroundColor Cyan
    try {
        & .\PrimordiaEngine.ps1
    } catch {
        Write-Host "[PRIMORDIA-OS ERROR] Engine faulted: $_ . Restarting cycle..." -ForegroundColor Red
    }
    Start-Sleep -Seconds 2
}
