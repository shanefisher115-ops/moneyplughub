# ==============================================================================
# PRIMORDIA-OS / MONEYPLUGHUB: Resilient Multi-Stream Acquisition Daemon
# ==============================================================================

$SupabaseUrl = "https://jccxdlvzeckyaqprkmba.supabase.co"
$SupabaseKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjY3hkbHZ6ZWNreWFxcHJrbWJhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI0OTI0NTMsImV4cCI6MjA5ODA2ODQ1M30.4-3_b0NdLPuzcr0gTnquBijwEbPNEKbxltJ7yPRNR_8"
$WebhookUrl  = "https://hook.us2.make.com/m0arfiy9coqd23b6gtkru2mdgrotlxgr"
$OllamaUri   = "http://localhost:11434/api/generate"
$OllamaModel = "gemma"

$Headers = @{
    "apikey"        = $SupabaseKey
    "Authorization" = "Bearer $SupabaseKey"
    "Content-Type"  = "application/json"
    "Prefer"        = "return=minimal"
}

# Reliable acquisition feeds with proper headers
$Feeds = @(
    @{ Source = "HackerNews"; Url = "https://news.ycombinator.com/rss" }
)

$TargetKeywords = @('automation', 'python', 'powershell', 'api', 'bot', 'cad', '3d', 'web scraping', 'ai agent', 'developer', 'startup', 'launch', 'show hn', 'repository')

function Write-DaemonLog {
    param ([string]$Message, [string]$Color = "Cyan")
    $Timestamp = Get-Date -Format "yyyy-MM-ddTHH:mm:ssZ"
    [Console]::ForegroundColor = [ConsoleColor]::$Color
    Write-Output "[$Timestamp] [MONEYPLUG-SWARM] $Message"
    [Console]::ResetColor()
}

function Get-OllamaIntelligence {
    param ([string]$LeadTitle, [string]$LeadLink, [string]$Source)
    try {
        $Prompt = "Analyze this high-value tech lead from [$Source]: '$LeadTitle' ($LeadLink). Provide 1) A concise monetization strategy, and 2) A direct outreach proposal. Keep it actionable and professional."
        $Body = @{
            model  = $OllamaModel
            prompt = $Prompt
            stream = $false
        } | ConvertTo-Json -Depth 3

        $OllamaResponse = Invoke-RestMethod -Uri $OllamaUri -Method Post -Body $Body -ContentType "application/json" -TimeoutSec 30
        if ($OllamaResponse -and $OllamaResponse.response) {
            return $OllamaResponse.response.Trim()
        }
    } catch {
        Write-DaemonLog "Ollama local inference bypassed: $_" "Yellow"
    }
    return "AI generation offline or timed out."
}

Write-DaemonLog "Initializing Resilient MoneyPlugHub Acquisition Swarm..." "Green"

while ($true) {
    foreach ($Feed in $Feeds) {
        try {
            Write-DaemonLog "Scanning stream [$($Feed.Source)]: $($Feed.Url)" "DarkYellow"
            
            $WebRequest = [System.Net.HttpWebRequest]::Create($Feed.Url)
            $WebRequest.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) PrimordiaOS/2.0"
            $WebResponse = $WebRequest.GetResponse()
            $Reader = New-Object System.IO.StreamReader($WebResponse.GetResponseStream())
            $XmlContent = $Reader.ReadToEnd()
            $Reader.Close()
            $WebResponse.Close()

            [xml]$RssXml = $XmlContent
            $Items = if ($RssXml.rss.channel.item) { $RssXml.rss.channel.item } elseif ($RssXml.feed.entry) { $RssXml.feed.entry } else { @() }

            Write-DaemonLog "Parsed $($Items.Count) items from [$($Feed.Source)]." "DarkCyan"
            
            foreach ($Item in $Items) {
                $RawTitle = if ($Item.title -is [string]) { $Item.title } else { $Item.title.'#text' }
                $Title = $RawTitle -replace '[^\u0000-\u007F]+', ' ' -replace '\s+', ' '
                
                $Link = if ($Item.link -is [string]) { $Item.link } elseif ($Item.link.href) { $Item.link.href } else { "" }

                if (-not $Title -or -not $Link) { continue }

                $Score = 0
                foreach ($kw in $TargetKeywords) {
                    if ($Title -match "(?i)$kw") { $Score += 15 }
                }
                
                $FinalScore = if ($Score -eq 0) { 5 } else { $Score }
                $AiProposal = ""
                $FollowUpDate = $null

                if ($FinalScore -ge 15) {
                    Write-DaemonLog "High-value vector on [$($Feed.Source)]. Querying local Ollama ($OllamaModel)..." "Magenta"
                    $AiProposal = Get-OllamaIntelligence -LeadTitle $Title -LeadLink $Link -Source $Feed.Source
                    $FollowUpDate = (Get-Date).AddDays(3).ToString("yyyy-MM-ddTHH:mm:ssZ")
                }
                
                $PayloadObj = [ordered]@{
                    source         = "$($Feed.Source)-Stream"
                    title          = $Title.Trim()
                    link           = $Link
                    payout_score   = $FinalScore
                    status         = "NEW"
                }
                
                if ($FollowUpDate) {
                    $PayloadObj['follow_up_date'] = $FollowUpDate
                }

                $Payload = $PayloadObj | ConvertTo-Json -Depth 3
                $TargetEndpoint = "$SupabaseUrl/rest/v1/opportunity_ledger"
                
                try {
                    $null = Invoke-RestMethod -Uri $TargetEndpoint -Method Post -Headers $Headers -Body $Payload -ErrorAction Stop
                    Write-DaemonLog "LEAD PUSHED [$($Feed.Source)]: '$Title' (Score: $FinalScore)" "Green"

                    if ($FinalScore -ge 15) {
                        $WebhookPayload = @{
                            source         = $Feed.Source
                            title          = $Title
                            link           = $Link
                            score          = $FinalScore
                            ai_insight     = $AiProposal
                            follow_up_date = $FollowUpDate
                        } | ConvertTo-Json -Depth 3
                        
                        Invoke-RestMethod -Uri $WebhookUrl -Method Post -Body $WebhookPayload -ContentType "application/json" -ErrorAction SilentlyContinue
                        Write-DaemonLog "DISPATCHED ENRICHED PAYLOAD TO MAKE.COM: '$Title'" "Magenta"
                    }
                } catch {
                    if ($_.Exception.Response -and $_.Exception.Response.StatusCode -eq 409) {
                        # Duplicate quietly ignored
                    } else {
                        $Stream = $_.Exception.Response.GetResponseStream()
                        $Reader = New-Object System.IO.StreamReader($Stream)
                        $ErrBody = $Reader.ReadToEnd()
                        Write-DaemonLog "REJECTED ('$Title'): $ErrBody" "Yellow"
                    }
                }
            }
        } catch {
            Write-DaemonLog "Stream fetch cycle error on [$($Feed.Source)]: $_" "Red"
        }
    }

    Write-DaemonLog "Stream scanned. Swarm sleeping for 60 seconds..." "DarkCyan"
    Start-Sleep -Seconds 60
}
