$env:SUPABASE_URL = "https://jccxdlvzeckyaqprkmba.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjY3hkbHZ6ZWNreWFxcHJrbWJhIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MjQ5MjQ1MywiZXhwIjoyMDk4MDY4NDUzfQ.ar2KOKJ8QLPbo--RyViOdzb4Vgtlso-TebEEQcCXOb8"

$headers = @{
    "apikey"        = $env:SUPABASE_SERVICE_ROLE_KEY
    "Authorization" = "Bearer $env:SUPABASE_SERVICE_ROLE_KEY"
    "Content-Type"  = "application/json"
    "Prefer"        = "return=representation"
}

$swarmStateFile = "$PSScriptRoot\agent_swarm_state.json"

while ($true) {
    $timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    
    $stateData = [PSCustomObject]@{
        timestamp  = $timestamp
        generation = 1
        population = 10
        status     = "autonomous_loop_active"
    } | ConvertTo-Json -Depth 5

    try {
        [System.IO.File]::WriteAllText($swarmStateFile, $stateData)
        "[$timestamp] [SWARM TICK] State flushed cleanly via .NET WriteAllText."
    } catch {
        "[$timestamp] [FILE ERROR] $_"
    }

    $payload = @{
        "timestamp"  = $timestamp
        "generation" = 1
        "population" = 10
        "raw_state"  = @{
            "status"    = "autonomous_loop_active"
            "node"      = "primordia-core-01"
            "memory"    = [System.GC]::GetTotalMemory($false)
        }
    } | ConvertTo-Json -Depth 5

    try {
        $res = Invoke-RestMethod -Uri "$($env:SUPABASE_URL)/rest/v1/swarm_telemetry" -Headers $headers -Method Post -Body $payload
        "[$timestamp] [PRIMORDIA-DAEMON] Telemetry pulse locked: Gen 1 | Pop 10"
    } catch {
        "[$timestamp] [DAEMON ERROR] $_"
    }

    Start-Sleep -Seconds 10
}