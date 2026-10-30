<#
.SYNOPSIS
    PrimordiaOS Vector Memory Module (AgentMemory.psm1)
.DESCRIPTION
    Enables autonomous agents to vectorize operational experiences via Ollama and store/query them using Supabase pgvector.
#>

$ollamaEmbedEndpoint = "http://localhost:11434/api/embeddings"

function Get-AgentEmbedding {
    param (
        [string]$Text,
        [string]$Model = "nomic-embed-text"
    )
    try {
        $body = @{
            model  = $Model
            prompt = $Text
        } | ConvertTo-Json

        $response = Invoke-RestMethod -Uri $ollamaEmbedEndpoint -Method Post -Body $body -ContentType "application/json" -TimeoutSec 5
        if ($response -and $response.embedding) {
            return $response.embedding
        }
    } catch {
        Write-Host "[MEMORY ERROR] Failed to generate embedding: $_" -ForegroundColor Yellow
    }
    return $null
}

function Add-AgentMemory {
    param (
        [string]$SupabaseUrl,
        [string]$ServiceRoleKey,
        [string]$AgentId,
        [string]$ExperienceText,
        [string]$EmbeddingModel = "nomic-embed-text"
    )

    $embedding = Get-AgentEmbedding -Text $ExperienceText -Model $EmbeddingModel
    if (-not $embedding) {
        Write-Host "[MEMORY] Skipping memory storage (embedding generation failed)." -ForegroundColor Yellow
        return
    }

    try {
        $uri = "$SupabaseUrl/rest/v1/agent_memories"
        $headers = @{
            "apikey"        = $ServiceRoleKey
            "Authorization" = "Bearer $ServiceRoleKey"
            "Content-Type"  = "application/json"
            "Prefer"        = "return=minimal"
        }

        $payload = @{
            agent_id   = $AgentId
            content    = $ExperienceText
            embedding  = $embedding
        } | ConvertTo-Json -Depth 5

        Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -Body $payload -TimeoutSec 5
        Write-Host "[MEMORY STORED] Indexed experience for $AgentId." -ForegroundColor DarkGreen
    } catch {
        Write-Host "[SUPABASE MEMORY ERROR] $_" -ForegroundColor Red
    }
}

function Find-AgentRelevantMemory {
    param (
        [string]$SupabaseUrl,
        [string]$ServiceRoleKey,
        [string]$QueryText,
        [string]$EmbeddingModel = "nomic-embed-text",
        [int]$MatchCount = 3
    )

    $queryEmbedding = Get-AgentEmbedding -Text $QueryText -Model $EmbeddingModel
    if (-not $queryEmbedding) { return @() }

    try {
        $uri = "$SupabaseUrl/rest/v1/rpc/match_agent_memories"
        $headers = @{
            "apikey"        = $ServiceRoleKey
            "Authorization" = "Bearer $ServiceRoleKey"
            "Content-Type"  = "application/json"
        }

        $payload = @{
            query_embedding = $queryEmbedding
            match_threshold = 0.5
            match_count     = $MatchCount
        } | ConvertTo-Json -Depth 5

        $matches = Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -Body $payload -TimeoutSec 5
        return $matches
    } catch {
        Write-Host "[VECTOR QUERY ERROR] $_" -ForegroundColor Red
        return @()
    }
}

Export-ModuleMember -Function Get-AgentEmbedding, Add-AgentMemory, Find-AgentRelevantMemory
