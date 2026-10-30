Get-Content .\.env | ForEach-Object {
    if ($_ -match "^\s*([^#\s]+)\s*=\s*(.*)\s*$") {
        $name = $Matches[1]
        $val = $Matches[2].Trim('"').Trim("'")
        [Environment]::SetEnvironmentVariable($name, $val, "Process")
    }
}

$SupabaseUrl = $env:SUPABASE_URL
$SupabaseKey = $env:SUPABASE_SERVICE_ROLE_KEY

$Headers = @{
    "apikey"        = $SupabaseKey
    "Authorization" = "Bearer $SupabaseKey"
    "Content-Type"  = "application/json"
    "Prefer"        = "return=minimal"
}

$FeedUrl = "https://news.ycombinator.com/rss"
$WebResponse = Invoke-WebRequest -Uri $FeedUrl -UseBasicParsing -TimeoutSec 15
[xml]$RssXml = $WebResponse.Content
$Item = $RssXml.rss.channel.item[0]

$Payload = @{
    source       = "HackerNews-Frontpage"
    title        = $Item.title
    link         = $Item.link
    payout_score = 15
    status       = "NEW"
} | ConvertTo-Json -Depth 3

$TargetEndpoint = "$SupabaseUrl/rest/v1/opportunity_ledger"

try {
    $null = Invoke-RestMethod -Uri $TargetEndpoint -Method Post -Headers $Headers -Body $Payload -ErrorAction Stop
    Write-Host "SUCCESS: Lead pushed!" -ForegroundColor Green
} catch {
    Write-Host "FULL ERROR MESSAGE: $_" -ForegroundColor Red
    $Stream = $_.Exception.Response.GetResponseStream()
    if ($Stream) {
        $Reader = New-Object System.IO.StreamReader($Stream)
        Write-Host "RESP BODY: $($Reader.ReadToEnd())" -ForegroundColor DarkYellow
    }
}
