# ==============================================================================
# PRIMORDIA-OS / MONEYPLUGHUB: Native PowerShell Dashboard Server + Tracking
# ==============================================================================

$SupabaseUrl = "https://jccxdlvzeckyaqprkmba.supabase.co"
$SupabaseKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjY3hkbHZ6ZWNreWFxcHJrbWJhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI0OTI0NTMsImV4cCI6MjA5ODA2ODQ1M30.4-3_b0NdLPuzcr0gTnquBijwEbPNEKbxltJ7yPRNR_8"

$Headers = @{
    "apikey"        = $SupabaseKey
    "Authorization" = "Bearer $SupabaseKey"
    "Content-Type"  = "application/json"
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:3001/")
$listener.Start()
Write-Host "[MONEYPLUG-DASHBOARD] Live on http://localhost:3001" -ForegroundColor Green

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        if ($request.HttpMethod -eq "POST" -and $request.Url.AbsolutePath -eq "/update") {
            $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
            $body = $reader.ReadToEnd()
            $reader.Close()
            
            $params = @{}
            foreach ($pair in $body.Split('&')) {
                $kv = $pair.Split('=')
                if ($kv.Length -eq 2) {
                    $params[[System.Net.WebUtility]::UrlDecode($kv[0])] = [System.Net.WebUtility]::UrlDecode($kv[1])
                }
            }

            $leadId = $params['id']
            $newStatus = $params['status']
            $newFollowUp = $params['follow_up_date']

            if ($leadId) {
                try {
                    $patchObj = @{}
                    if ($newStatus) { $patchObj['status'] = $newStatus }
                    if ($newFollowUp) { $patchObj['follow_up_date'] = "$newFollowUp`:00Z" }
                    
                    $patchBody = $patchObj | ConvertTo-Json
                    Invoke-RestMethod -Uri "$SupabaseUrl/rest/v1/opportunity_ledger?id=eq.$leadId" -Method Patch -Headers $Headers -Body $patchBody -ErrorAction Stop
                } catch {
                    Write-Host "Failed to update lead: $_" -ForegroundColor Red
                }
            }

            $response.StatusCode = 303
            $response.AddHeader("Location", "/")
            $response.Close()
            continue
        }

        $leads = @()
        try {
            $leads = Invoke-RestMethod -Uri "$SupabaseUrl/rest/v1/opportunity_ledger?select=*&order=created_at.desc&limit=50" -Headers $Headers -Method Get -ErrorAction Stop
        } catch {
            $leads = @()
        }

        $rows = ""
        $now = Get-Date

        foreach ($lead in $leads) {
            $badgeClass = if ($lead.payout_score -ge 15) { "high" } else { "normal" }
            $status = if ($lead.status) { $lead.status } else { "NEW" }
            
            # Staleness check: if lead is active (not archived) and follow-up date has passed
            $isStale = $false
            if ($status -ne "ARCHIVED" -and $lead.follow_up_date) {
                $fDate = Get-Date $lead.follow_up_date -ErrorAction SilentlyContinue
                if ($fDate -and $fDate -lt $now) { $isStale = $true }
            }

            $statusDisplay = if ($isStale) { "<span class=`"badge stale`">STALE</span>" } else { "<b>$status</b>" }
            $fUpVal = if ($lead.follow_up_date) { (Get-Date $lead.follow_up_date -Format "yyyy-MM-ddTHH:mm") } else { "" }

            $rows += "<tr>" +
                "<td>$($lead.created_at)</td>" +
                "<td><a href=`"$($lead.link)`" target=`"_blank`">$($lead.title)</a></td>" +
                "<td><span class=`"badge $badgeClass`">$($lead.payout_score)</span></td>" +
                "<td>$statusDisplay</td>" +
                "<td>" +
                "<form action=`"/update`" method=`"POST`" style=`"display:inline;`">" +
                "<input type=`"hidden`" name=`"id`" value=`"$($lead.id)`">" +
                "<input type=`"datetime-local`" name=`"follow_up_date`" value=`"$fUpVal`" style=`"background:#0f172a; color:#fff; border:1px solid #334155; padding:4px; border-radius:4px; font-size:0.8rem;`">" +
                "<button type=`"submit`" class=`"btn-sm btn-alt`" style=`"margin-left:4px;`">Set Target</button>" +
                "</form>" +
                "</td>" +
                "<td>" +
                "<form action=`"/update`" method=`"POST`" style=`"display:inline;`">" +
                "<input type=`"hidden`" name=`"id`" value=`"$($lead.id)`">" +
                "<input type=`"hidden`" name=`"status`" value=`"CONTACTED`">" +
                "<button type=`"submit`" class=`"btn-sm`">Contacted</button>" +
                "</form>" +
                "<form action=`"/update`" method=`"POST`" style=`"display:inline;`">" +
                "<input type=`"hidden`" name=`"id`" value=`"$($lead.id)`">" +
                "<input type=`"hidden`" name=`"status`" value=`"ARCHIVED`">" +
                "<button type=`"submit`" class=`"btn-sm btn-alt`">Archive</button>" +
                "</form>" +
                "</td>" +
                "</tr>"
        }

        if (-not $rows) {
            $rows = '<tr><td colspan="6" style="text-align:center;">No opportunities found in ledger.</td></tr>'
        }

        $html = @"
<!DOCTYPE html>
<html>
<head>
    <title>MoneyPlugHub | Ledger Dashboard</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 20px; }
        h1 { color: #38bdf8; font-size: 1.5rem; margin-bottom: 20px; }
        table { width: 100%; border-collapse: collapse; background: #1e293b; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); }
        th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #334155; font-size: 0.9rem; }
        th { background: #0f172a; color: #94a3b8; font-weight: 600; }
        tr:hover { background: #273548; }
        a { color: #38bdf8; text-decoration: none; }
        a:hover { text-decoration: underline; }
        .badge { padding: 4px 8px; border-radius: 4px; font-weight: bold; font-size: 0.8rem; }
        .badge.high { background: #047857; color: #ecfdf5; }
        .badge.normal { background: #334155; color: #94a3b8; }
        .badge.stale { background: #b91c1c; color: #fee2e2; }
        .btn-sm { background: #0284c7; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 0.8rem; margin-right: 4px; }
        .btn-sm:hover { background: #0ea5e9; }
        .btn-alt { background: #475569; }
        .btn-alt:hover { background: #64748b; }
    </style>
</head>
<body>
    <h1>? MoneyPlugHub // Opportunity Ledger Vault & Tracking</h1>
    <table>
        <thead>
            <tr>
                <th>Timestamp</th>
                <th>Opportunity Title</th>
                <th>Score</th>
                <th>Status</th>
                <th>Follow-Up Target</th>
                <th>Actions</th>
            </tr>
        </thead>
        <tbody>
            $rows
        </tbody>
    </table>
</body>
</html>
"@

        $buffer = [System.Text.Encoding]::UTF8.GetBytes($html)
        $response.ContentLength64 = $buffer.Length
        $response.ContentType = "text/html; charset=utf-8"
        $output = $response.OutputStream
        $output.Write($buffer, 0, $buffer.Length)
        $output.Close()
    }
} catch {
    Write-Host "Server interrupted: $_" -ForegroundColor Red
} finally {
    $listener.Stop()
}
