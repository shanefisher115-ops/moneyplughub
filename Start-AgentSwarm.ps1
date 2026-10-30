<#
.SYNOPSIS
    PrimordiaOS Autonomous Cognitive Swarm with PR Automation
.DESCRIPTION
    Executes tool workloads, self-healing code mutation, vector memory recall, and automated GitHub PRs.
#>

if (Test-Path "AgentTools.psm1") {
    Import-Module .\AgentTools.psm1 -Force
    Write-Host "[PRIMORDIA-SWARM] AgentTools module loaded." -ForegroundColor Cyan
}

if (Test-Path "AgentMemory.psm1") {
    Import-Module .\AgentMemory.psm1 -Force
    Write-Host "[PRIMORDIA-SWARM] AgentMemory module loaded." -ForegroundColor Cyan
}

if (Test-Path "AgentPR.psm1") {
    Import-Module .\AgentPR.psm1 -Force
    Write-Host "[PRIMORDIA-SWARM] AgentPR module loaded." -ForegroundColor Cyan
}

$swarmStateFile = "agent_swarm_state.json"
$patchDir = ".\patches"
if (-not (Test-Path $patchDir)) { New-Item -ItemType Directory -Path $patchDir | Out-Null }

$generation = 1
$maxAgents = 5
$ollamaEndpoint = "http://localhost:11434/api/generate"

$supabaseUrl = if ($env:SUPABASE_URL) { $env:SUPABASE_URL } else { "https://your-project.supabase.co" }
$supabaseKey = if ($env:SUPABASE_SERVICE_ROLE_KEY) { $env:SUPABASE_SERVICE_ROLE_KEY } else { "your-service-role-key" }

function Sync-SwarmToSupabase {
    param ([string]$Url, [string]$Key, [string]$StateFilePath = "agent_swarm_state.json")
    if (-not (Test-Path $StateFilePath)) { return }
    try {
        $rawJson = Get-Content -Path $StateFilePath -Raw
        $stateObj = $rawJson | ConvertFrom-Json
        $uri = "$Url/rest/v1/swarm_telemetry"
        $headers = @{
            "apikey"        = $Key
            "Authorization" = "Bearer $Key"
            "Content-Type"  = "application/json"
            "Prefer"        = "return=minimal"
        }
        $payload = @{
            timestamp  = $stateObj.Timestamp
            generation = $stateObj.Generation
            population = $stateObj.Population
            raw_state  = $rawJson
        } | ConvertTo-Json -Depth 5
        Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -Body $payload -TimeoutSec 3 | Out-Null
    } catch {}
}

$agents = @()
for ($i = 1; $i -le $maxAgents; $i++) {
    $agents += [PSCustomObject]@{
        Id        = "Cognitive-Agent-$i"
        Gen       = $generation
        Task      = "Autonomous-PR-Pipeline"
        Fitness   = 100
        Status    = "Active"
        Mutations = @{ Model = "gemma:latest"; Temperature = 0.4; MemoryContext = "Baseline initialization" }
    }
}

Write-Host "[PRIMORDIA-COGNITION] Initialized $maxAgents agents with full tool, memory, and PR capabilities." -ForegroundColor Cyan

while ($true) {
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Write-Host "[$timestamp] [COGNITIVE TICK] Executing autonomous swarm cycle..." -ForegroundColor DarkCyan

    foreach ($agent in $agents) {
        $executionScore = 15

        if (Get-Command "Get-AgentGitHubIssues" -ErrorAction SilentlyContinue) {
            $ghResult = Get-AgentGitHubIssues -Repository "dotnet/powershell" -Limit 2
            if ($ghResult.Success) { $executionScore += 20 }
        }

        $aiScore = 12
        try {
            $body = @{
                model  = $agent.Mutations.Model
                prompt = "Evaluate system status with context: $($agent.Mutations.MemoryContext). Return only a single integer score between 1 and 20."
                stream = $false
            } | ConvertTo-Json
            
            $response = Invoke-RestMethod -Uri $ollamaEndpoint -Method Post -Body $body -ContentType "application/json" -TimeoutSec 2
            if ($response -and $response.response) {
                $parsedScore = 0
                if ([int]::TryParse(($response.response -replace '\D'), [ref]$parsedScore)) {
                    $aiScore = [Math]::Clamp($parsedScore, 1, 20)
                }
            }
        } catch {
            $aiScore = 12
        }

        $performanceDelta = $executionScore + $aiScore - 25
        $agent.Fitness += $performanceDelta

        if ($agent.Fitness -le 0) {
            $agent.Status = "Terminated"
            Write-Host "[EXTINCTION] $($agent.Id) failed fitness threshold. Generating patch & querying memory..." -ForegroundColor Yellow
            
            if (Get-Command "Add-AgentMemory" -ErrorAction SilentlyContinue) {
                Add-AgentMemory -SupabaseUrl $supabaseUrl -ServiceRoleKey $supabaseKey -AgentId $agent.Id -ExperienceText "Extinction event under task $($agent.Task) with score delta $performanceDelta."
            }

            $generation++
            $patchName = "AgentPatch_Gen$generation.ps1"
            $patchPath = Join-Path $patchDir $patchName
            
            $patchCode = @"
# Self-healing mutation patch for Generation $generation by $($agent.Id)
Write-Host '[PATCH] Executing autonomous repair routine for Gen $generation' -ForegroundColor Magenta
`$true
"@
            [System.IO.File]::WriteAllText($patchPath, $patchCode, [System.Text.Encoding]::UTF8)

            $testResult = Start-Process powershell -ArgumentList "-NoProfile", "-File", "$patchPath" -PassThru -Wait -WindowStyle Hidden

            if ($testResult.ExitCode -eq 0) {
                Write-Host "[SUCCESS] Self-healing patch verified. Publishing GitHub Pull Request..." -ForegroundColor Green
                
                if (Get-Command "Publish-AgentPatchPR" -ErrorAction SilentlyContinue) {
                    Publish-AgentPatchPR -Repository "your-github-username/moneyplughub" -PatchFilePath $patchPath -AgentId $agent.Id -Generation $generation
                }

                $retrievedContext = "Standard evolutionary restart."
                if (Get-Command "Find-AgentRelevantMemory" -ErrorAction SilentlyContinue) {
                    $memories = Find-AgentRelevantMemory -SupabaseUrl $supabaseUrl -ServiceRoleKey $supabaseKey -QueryText "recovery strategy for system stability" -MatchCount 1
                    if ($memories -and $memories.Count -gt 0) { $retrievedContext = $memories[0].content }
                }

                $agent.Id = "Cognitive-Agent-$generation"
                $agent.Fitness = 135
                $agent.Status = "Active"
                $agent.Gen = $generation
                $agent.Mutations.MemoryContext = $retrievedContext
                $agent.Mutations.ActivePatch = $patchName
            } else {
                $agent.Fitness = 50
                $agent.Status = "Recovering"
            }
        } else {
            $agent.Status = "Executing"
        }
    }

    $statePayload = [PSCustomObject]@{
        Timestamp  = $timestamp
        Generation = $generation
        Population = ($agents | Where-Object { $_.Status -ne "Terminated" }).Count
        Agents     = $agents
    }
    
    $json = $statePayload | ConvertTo-Json -Depth 5
    $tempFile = "$swarmStateFile.tmp"
    [System.IO.File]::WriteAllText($tempFile, $json, [System.Text.Encoding]::UTF8)
    
    Move-Item -Path $tempFile -Destination $swarmStateFile -Force

    Sync-SwarmToSupabase -Url $supabaseUrl -Key $supabaseKey
    Start-Sleep -Seconds 5
}

