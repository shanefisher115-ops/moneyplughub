<#
.SYNOPSIS
    PrimordiaOS Automated GitHub Pull Request Module (AgentPR.psm1)
.DESCRIPTION
    Enables autonomous agents to commit verified code patches and open pull requests via GitHub CLI.
#>

function Publish-AgentPatchPR {
    param (
        [Parameter(Mandatory=$true)]
        [string]$Repository,
        
        [Parameter(Mandatory=$true)]
        [string]$PatchFilePath,
        
        [Parameter(Mandatory=$true)]
        [string]$AgentId,
        
        [int]$Generation
    )

    if (-not (Get-Command "gh" -ErrorAction SilentlyContinue)) {
        Write-Host "[PR ERROR] GitHub CLI (gh) is not installed or available in PATH." -ForegroundColor Red
        return $false
    }

    $branchName = "primordia-patch-gen-$Generation-$([Guid]::NewGuid().ToString().Substring(0,6))"
    $commitMsg = "[PRIMORDIA-AUTONOMY] Self-healing code patch for Generation $Generation by $AgentId"
    $prTitle = "Self-Healing Patch: Generation $Generation ($AgentId)"
    $prBody = "Automated code mutation generated and verified by autonomous agent $AgentId during Generation $Generation extinction recovery."

    try {
        Write-Host "[GIT] Creating branch $branchName..." -ForegroundColor Cyan
        git checkout -b $branchName | Out-Null

        Write-Host "[GIT] Staging and committing patch file..." -ForegroundColor Cyan
        git add $PatchFilePath | Out-Null
        git commit -m $commitMsg | Out-Null

        Write-Host "[GIT] Pushing branch to remote repository..." -ForegroundColor Cyan
        git push origin $branchName | Out-Null

        Write-Host "[GITHUB] Opening pull request..." -ForegroundColor Cyan
        $prUrl = gh pr create --repo $Repository --title $prTitle --body $prBody --head $branchName --base main

        Write-Host "[SUCCESS] Pull request successfully created: $prUrl" -ForegroundColor Green
        
        git checkout main | Out-Null
        return $true
    } catch {
        Write-Host "[PR ERROR] Failed to push and open pull request: $_" -ForegroundColor Red
        git checkout main -ErrorAction SilentlyContinue | Out-Null
        return $false
    }
}

Export-ModuleMember -Function Publish-AgentPatchPR
