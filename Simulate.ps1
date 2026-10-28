$Width = 70
$Height = 22
$Ticks = 800
$DelayMs = 20
$ESC = [char]27

$SubWidth = $Width * 2
$SubHeight = $Height * 4

$Creatures = [System.Collections.Generic.List[PSCustomObject]]::new()
$Creatures.Add([PSCustomObject]@{
    Id = "Alpha-1"
    X = 40.0
    Y = 22.0
    Energy = 140.0
    State = "Wandering"
    Symbol = "O"
    Age = (Get-Random -Minimum 0 -Maximum 50) # Age-staggering
    MaxLife = 450
    DeathAge = -1
    PerceptionRadius = 24.0
    MetabolicRate = 0.8
    BaseReproductionThreshold = 120.0
    Generation = 1
    EnergyGained = 0.0
    EnergyExpended = 0.0
})
$Creatures.Add([PSCustomObject]@{
    Id = "Beta-2"
    X = 100.0
    Y = 44.0
    Energy = 140.0
    State = "Wandering"
    Symbol = "O"
    Age = (Get-Random -Minimum 0 -Maximum 50) # Age-staggering
    MaxLife = 450
    DeathAge = -1
    PerceptionRadius = 24.0
    MetabolicRate = 0.8
    BaseReproductionThreshold = 120.0
    Generation = 1
    EnergyGained = 0.0
    EnergyExpended = 0.0
})

$FoodPool = [System.Collections.Generic.List[PSCustomObject]]::new()
for ($i = 0; $i -lt 35; $i++) {
    $FoodPool.Add([PSCustomObject]@{
        X = (Get-Random -Minimum 4 -Maximum ($SubWidth - 4))
        Y = (Get-Random -Minimum 4 -Maximum ($SubHeight - 4))
        Value = 45
    })
}

$TelemetryLog = [System.Collections.Generic.List[PSCustomObject]]::new()
$GlobalMutationEvents = 0

$originalCursor = [Console]::CursorVisible
[Console]::CursorVisible = $false
Clear-Host

try {
    for ($t = 0; $t -lt $Ticks; $t++) {
        if ($t % 3 -eq 0 -and $FoodPool.Count -lt 40) {
            $FoodPool.Add([PSCustomObject]@{
                X = (Get-Random -Minimum 4 -Maximum ($SubWidth - 4))
                Y = (Get-Random -Minimum 4 -Maximum ($SubHeight - 4))
                Value = 40
            })
        }

        $activeCreatures = @($Creatures)
        $livingList = @($activeCreatures | Where-Object { $_.State -ne "Dead" })

        foreach ($c in $activeCreatures) {
            if ($c.State -eq "Dead") { continue }

            $c.Age++

            # Calculate spatial crowding penalty & nearby creature count
            $nearbyCount = 0
            foreach ($other in $livingList) {
                if ($other.Id -ne $c.Id) {
                    $d = [Math]::Sqrt([Math]::Pow($c.X - $other.X, 2) + [Math]::Pow($c.Y - $other.Y, 2))
                    if ($d -lt 12.0) { $nearbyCount++ }
                }
            }
            
            $crowdingCost = if ($nearbyCount -gt 2) { ($nearbyCount - 2) * 0.35 } else { 0.0 }
            $totalMetabolicDraw = $c.MetabolicRate + $crowdingCost

            $c.Energy -= $totalMetabolicDraw
            $c.EnergyExpended += $totalMetabolicDraw

            # Calculate local food abundance within perception radius
            $localFoodCount = 0
            $targetFood = $null
            $minDist = 9999.0

            foreach ($f in $FoodPool) {
                $dist = [Math]::Sqrt([Math]::Pow($c.X - $f.X, 2) + [Math]::Pow($c.Y - $f.Y, 2))
                if ($dist -le $c.PerceptionRadius) {
                    $localFoodCount++
                }
                if ($dist -lt $minDist -and $dist -lt ($c.PerceptionRadius * 2)) {
                    $minDist = $dist
                    $targetFood = $f
                }
            }

            if ($targetFood -ne $null) {
                $c.State = "Foraging"
                $angle = [Math]::Atan2(($targetFood.Y - $c.Y), ($targetFood.X - $c.X))
                $c.X += [Math]::Cos($angle) * 1.2
                $c.Y += [Math]::Sin($angle) * 1.2

                $distToFood = [Math]::Sqrt([Math]::Pow($c.X - $targetFood.X, 2) + [Math]::Pow($c.Y - $targetFood.Y, 2))
                if ($distToFood -lt 2.0) {
                    $c.Energy = [Math]::Min(250.0, $c.Energy + $targetFood.Value)
                    $c.EnergyGained += $targetFood.Value
                    $FoodPool.Remove($targetFood) | Out-Null
                }
            } else {
                $c.State = "Wandering"
                $dx = (Get-Random -Minimum -10 -Maximum 11) / 10.0
                $dy = (Get-Random -Minimum -10 -Maximum 11) / 10.0
                $c.X = [Math]::Max(2.0, [Math]::Min([double]($SubWidth - 3), $c.X + $dx))
                $c.Y = [Math]::Max(2.0, [Math]::Min([double]($SubHeight - 3), $c.Y + $dy))
            }

            # Birth-rate jitter & dynamic threshold calculation
            $jitter = (Get-Random -Minimum -50 -Maximum 51) / 10.0 # ±5.0 energy jitter
            $dynamicThreshold = [Math]::Max(85.0, [Math]::Min(200.0, $c.BaseReproductionThreshold + ($nearbyCount * 6.0) - ($localFoodCount * 3.5) + $jitter))

            if ($c.Energy -ge $dynamicThreshold -and $Creatures.Count -lt 25) {
                $c.Energy -= $dynamicThreshold / 2.0
                $childId = "$($c.Id).$([System.Guid]::NewGuid().ToString().Substring(0,3))"
                
                $mutationDelta = (Get-Random -Minimum -20 -Maximum 21) / 10.0
                $GlobalMutationEvents++

                $childPerception = [Math]::Max(10.0, [Math]::Min(36.0, $c.PerceptionRadius + $mutationDelta))
                $childMaxLife = [Math]::Max(300, [Math]::Min(600, $c.MaxLife + (Get-Random -Minimum -25 -Maximum 26)))

                $child = [PSCustomObject]@{
                    Id = $childId
                    X = $c.X
                    Y = $c.Y
                    Energy = 130.0
                    State = "Wandering"
                    Symbol = "?"
                    Age = 0
                    MaxLife = $childMaxLife
                    DeathAge = -1
                    PerceptionRadius = $childPerception
                    MetabolicRate = 0.8
                    BaseReproductionThreshold = 120.0
                    Generation = $c.Generation + 1
                    EnergyGained = 0.0
                    EnergyExpended = 0.0
                }
                $Creatures.Add($child)
                $c.State = "Reproduced"
            }

            if ($c.Energy -le 0.0 -or $c.Age -ge $c.MaxLife) {
                $c.State = "Dead"
                $c.DeathAge = $c.Age
            }
        }

        $survivors = @($Creatures | Where-Object { $_.State -ne "Dead" -or ($_.Age - $_.DeathAge) -lt 15 })
        $Creatures.Clear()
        foreach ($s in $survivors) { $Creatures.Add($s) }

        $livingCreatures = @($Creatures | Where-Object { $_.State -ne "Dead" })
        $avgPerception = if ($livingCreatures.Count -gt 0) { ($livingCreatures | Measure-Object -Property PerceptionRadius -Average).Average } else { 0 }
        $avgNetEnergy = if ($livingCreatures.Count -gt 0) { ($livingCreatures | ForEach-Object { $_.EnergyGained - $_.EnergyExpended } | Measure-Object -Average).Average } else { 0 }
        $avgEfficiency = if ($livingCreatures.Count -gt 0) { ($livingCreatures | Where-Object { $_.EnergyExpended -gt 0 } | ForEach-Object { $_.EnergyGained / $_.EnergyExpended } | Measure-Object -Average).Average } else { 0 }
        $maxGeneration = if ($Creatures.Count -gt 0) { ($Creatures | Measure-Object -Property Generation -Maximum).Maximum } else { 1 }

        $TelemetryLog.Add([PSCustomObject]@{
            Tick = $t
            Population = $Creatures.Count
            LivingCount = $livingCreatures.Count
            FoodCount = $FoodPool.Count
            MaxGeneration = $maxGeneration
            AvgPerception = [Math]::Round($avgPerception, 2)
            AvgNetEnergyGain = [Math]::Round($avgNetEnergy, 2)
            AvgMetabolicEfficiency = [Math]::Round($avgEfficiency, 2)
        })

        $foodGrid = 0..($SubHeight - 1) | ForEach-Object { ,([bool[]]::new($SubWidth)) }
        foreach ($f in $FoodPool) {
            $fx = [int]$f.X
            $fy = [int]$f.Y
            if ($fx -ge 0 -and $fx -lt $SubWidth -and $fy -ge 0 -and $fy -lt $SubHeight) {
                $foodGrid[$fy][$fx] = $true
            }
        }

        $buffer = [System.Text.StringBuilder]::new()
        [void]$buffer.Append("$ESC[H")
        [void]$buffer.AppendLine("=== PRIMORDIOS STAGGERED ENGINE | Tick: $t | Pop: $($Creatures.Count) | Net E: $([Math]::Round($avgNetEnergy,1)) ===")

        for ($y = 0; $y -lt $Height; $y++) {
            $lineStr = [System.Text.StringBuilder]::new()
            [void]$lineStr.Append("$ESC[38;2;100;149;237m|$ESC[0m")

            for ($x = 0; $x -lt $Width; $x++) {
                $subX = $x * 2
                $subY = $y * 4

                $brailleValue = 0
                $hasFood = $false
                $hasCreature = $false
                $isAlpha = $false
                $isDead = $false

                for ($dx = 0; $dx -lt 2; $dx++) {
                    for ($dy = 0; $dy -lt 4; $dy++) {
                        $sx = $subX + $dx
                        $sy = $subY + $dy

                        if ($sx -ge 0 -and $sx -lt $SubWidth -and $sy -ge 0 -and $sy -lt $SubHeight) {
                            if ($foodGrid[$sy][$sx]) {
                                $hasFood = $true
                                switch ("$dx,$dy") {
                                    "0,0" { $brailleValue = $brailleValue -bor 0x01 }
                                    "0,1" { $brailleValue = $brailleValue -bor 0x02 }
                                    "0,2" { $brailleValue = $brailleValue -bor 0x04 }
                                    "0,3" { $brailleValue = $brailleValue -bor 0x40 }
                                    "1,0" { $brailleValue = $brailleValue -bor 0x08 }
                                    "1,1" { $brailleValue = $brailleValue -bor 0x10 }
                                    "1,2" { $brailleValue = $brailleValue -bor 0x20 }
                                    "1,3" { $brailleValue = $brailleValue -bor 0x80 }
                                }
                            }
                        }
                    }
                }

                foreach ($c in $Creatures) {
                    $cx = [int]$c.X
                    $cy = [int]$c.Y
                    if ($cx -ge $subX -and $cx -lt ($subX + 2) -and $cy -ge $subY -and $cy -lt ($subY + 4)) {
                        $hasCreature = $true
                        if ($c.State -eq "Dead") { $isDead = $true }
                        elseif ($c.Id -match "^Alpha") { $isAlpha = $true }
                        
                        $dx = $cx - $subX
                        $dy = $cy - $subY
                        switch ("$dx,$dy") {
                            "0,0" { $brailleValue = $brailleValue -bor 0x01 }
                            "0,1" { $brailleValue = $brailleValue -bor 0x02 }
                            "0,2" { $brailleValue = $brailleValue -bor 0x04 }
                            "0,3" { $brailleValue = $brailleValue -bor 0x40 }
                            "1,0" { $brailleValue = $brailleValue -bor 0x08 }
                            "1,1" { $brailleValue = $brailleValue -bor 0x10 }
                            "1,2" { $brailleValue = $brailleValue -bor 0x20 }
                            "1,3" { $brailleValue = $brailleValue -bor 0x80 }
                        }
                    }
                }

                if ($brailleValue -gt 0) {
                    $char = [char](0x2800 + $brailleValue)
                    if ($hasCreature) {
                        if ($isDead) {
                            [void]$lineStr.Append("$ESC[38;2;90;90;90m$char$ESC[0m")
                        } elseif ($isAlpha) {
                            [void]$lineStr.Append("$ESC[38;2;0;229;255m$char$ESC[0m")
                        } else {
                            [void]$lineStr.Append("$ESC[38;2;255;0;127m$char$ESC[0m")
                        }
                    } else {
                        [void]$lineStr.Append("$ESC[38;2;0;255;128m$char$ESC[0m")
                    }
                } else {
                    [void]$lineStr.Append(" ")
                }
            }

            [void]$lineStr.Append("$ESC[38;2;100;149;237m|$ESC[0m")
            [void]$buffer.AppendLine($lineStr.ToString())
        }

        foreach ($c in $Creatures | Select-Object -First 6) {
            $net = $c.EnergyGained - $c.EnergyExpended
            [void]$buffer.AppendLine("[$($c.Id)] Gen:$($c.Generation) Age:$($c.Age)/$($c.MaxLife) NetE:$([int]$net) S:$($c.State)   ")
        }

        Write-Host -NoNewline $buffer.ToString()
        Start-Sleep -Milliseconds $DelayMs
    }
}
finally {
    [Console]::CursorVisible = $originalCursor
    $logPath = "ecosystem_telemetry.json"
    $TelemetryLog | ConvertTo-Json -Depth 4 | Set-Content -Path $logPath -Encoding utf8
    Write-Host "$ESC[0m`nSimulation ended. Staggered telemetry exported to: $logPath"
}
