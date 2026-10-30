<#
.SYNOPSIS
    PrimordiaOS Agent Tooling Module (AgentTools.psm1)
.DESCRIPTION
    Provides real-world API capability functions for autonomous cognitive swarm agents.
#>

function Get-AgentGitHubIssues {
    param (
        [string]$Repository = "dotnet/powershell",
        [int]$Limit = 3
    )
    try {
        $uri = "https://api.github.com/repos/$Repository/issues?per_page=$Limit"
        $headers = @{ "User-Agent" = "PrimordiaOS-Agent" }
        $response = Invoke-RestMethod -Uri $uri -Headers $headers -Method Get -TimeoutSec 5
        
        $issues = foreach ($issue in $response) {
            [PSCustomObject]@{
                Title  = $issue.title
                Number = $issue.number
                State  = $issue.state
                Author = $issue.user.login
            }
        }
        return @{ Success = $true; Data = $issues; Error = $null }
    } catch {
        return @{ Success = $false; Data = $null; Error = $_.Exception.Message }
    }
}

function Get-AgentExternalDataFeed {
    param (
        [string]$Endpoint = "https://api.ipify.org?format=json"
    )
    try {
        $response = Invoke-RestMethod -Uri $Endpoint -Method Get -TimeoutSec 5
        return @{ Success = $true; Data = $response; Error = $null }
    } catch {
        return @{ Success = $false; Data = $null; Error = $_.Exception.Message }
    }
}

Export-ModuleMember -Function Get-AgentGitHubIssues, Get-AgentExternalDataFeed
