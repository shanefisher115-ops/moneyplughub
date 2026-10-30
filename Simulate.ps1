$Ticks = 3000
$DelayMs = 15
$ESC = [char]27
$StatePath = "primordia_state_persistent.json"
$MaxPopulation = 60

# --- DYNAMIC VIEWPORT AUTO-SCALING ---
$termWidth = $Host.UI.RawUI.WindowSize.Width
$termHeight = $Host.UI.RawUI.WindowSize.Height

# Reserve lines for header (2) and entity stats footer (~8)
$availableHeight = [Math]::Max(10, $termHeight - 12)
$Height = [Math]::Min(22, $availableHeight)
$Width = [Math]::Min([Math]::Floor($termWidth / 2) - 4, 70)

$SubWidth = $Width * 2
$SubHeight = $Height * 4

function Write-CosmicLog {
    param([string]$Message, [string]$Color = "38;2;0;229;255")
    Write-Host "$ESC[$($Color)m[PRIMORDIA-DAEMON] $Message$ESC[0m"
}

$StartTick = 0
$Creatures = [System.Collections.Generic.List[PSCustomObject]]::new()
$FoodPool = [System.Collections.Generic.List[PSCustomObject]]::new()

if (Test-Path $StatePath) {
    try {
        Write-CosmicLog "Hydrating PrimordiaOS state graph from $StatePath..."
        $RawState = Get-Content -Path $StatePath -Raw | ConvertFrom-Json
        $StartTick = [int]$RawState.Tick
        
        foreach ($c in $RawState.Creatures) {
            $Creatures.Add([PSCustomObject]@{
                Id                        = $c.Id
                X                         = [double]$c.X
                Y                         = [double]$c.Y
                Energy                    = [double]$c.Energy
                State                     = $c.State
                Symbol                    = $c.Symbol
                Age                       = [int]$c.Age
                MaxLife                   = [int]$c.MaxLife
                DeathAge                  = [int]$c.DeathAge
                PerceptionRadius          = [double]$c.PerceptionRadius
                MetabolicRate             = [double]$c.MetabolicRate
                BaseReproductionThreshold = [double]$c.BaseReproductionThreshold
                Generation                = [int]$c.Generation
                EnergyGained              = [double]$c.EnergyGained
                EnergyExpended            = [double]$c.EnergyExpended
            })
        }

        foreach ($f in $RawState.FoodPool) {
            $FoodPool.Add([PSCustomObject]@{
                X     = [double]$f.X
                Y     = [double]$f.Y
                Value = [int]$f.Value
            })
        }
        Write-CosmicLog "Resuming from Tick $StartTick | Entities: $($Creatures.Count)" "38;2;0;255;128"
    } catch {
        Write-CosmicLog "Hydration fault: $_. Booting fresh genesis." "38;2;255;0;127"
    }
}

if ($Creatures.Count -eq 0) {
    Write-CosmicLog "Initializing fresh genesis state..."
    $Creatures.Add([PSCustomObject]@{
        Id = "Alpha-1"
        X = $SubWidth / 4
        Y = $SubHeight / 4
        Energy = 220.0
        State = "Wandering"
        Symbol = "O"
        Age = (Get-Random -Minimum 0 -Maximum 50)
        MaxLife = 450
        DeathAge = -1
        PerceptionRadius = 24.0
        MetabolicRate = 0.2
        BaseReproductionThreshold = 120.0
        Generation = 1
        EnergyGained = 0.0
        EnergyExpended = 0.0
    })
    $Creatures.Add([PSCustomObject]@{
        Id = "Beta-2"
        X = ($SubWidth / 4) * 3
        Y = ($SubHeight / 4) * 3
        Energy = 220.0
        State = "Wandering"
        Symbol = "O"
        Age = (Get-Random -Minimum 0 -Maximum 50)
        MaxLife = 450
        DeathAge = -1
        PerceptionRadius = 24.0
        MetabolicRate = 0.2
        BaseReproductionThreshold = 120.0
        Generation = 1
        EnergyGained = 0.0
        EnergyExpended = 0.0
    })
}

if ($FoodPool.Count -lt 50) {
    for ($i = $FoodPool.Count; $i -lt 70; $i++) {
        $FoodPool.Add([PSCustomObject]@{
            X = (Get-Random -Minimum 4 -Maximum ($SubWidth - 4))
            Y = (Get-Random -Minimum 4 -Maximum ($SubHeight - 4))
            Value = 45
        })
    }
}

$TelemetryLog = [System.Collections.Generic.List[PSCustomObject]]::new()
$originalCursor = [Console]::CursorVisible
[Console]::CursorVisible = $false
Clear-Host

try {
    for ($t = $StartTick; $t -lt ($StartTick + $Ticks); $t++) {
        if ($t % 2 -eq 0 -and $FoodPool.Count -lt 80) {
            $FoodPool.Add([PSCustomObject]@{
                X = (Get-Random -Minimum 4 -Maximum ($SubWidth - 4))
                Y = (Get-Random -Minimum 4 -Maximum ($SubHeight - 4))
                Value = 40
            })
        }

        if ($t -gt 0 -and $t % 100 -eq 0) {
            $Snapshot = [PSCustomObject]@{
                Timestamp     = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
                Tick          = $t
                MaxGeneration = ($Creatures | Measure-Object -Property Generation -Maximum).Maximum
                Population    = $Creatures.Count
                Creatures     = $Creatures
                FoodPool      = $FoodPool
            }
            $TempPath = "$StatePath.tmp"
            $Snapshot | ConvertTo-Json -Depth 6 | Set-Content -Path $TempPath -Encoding utf8
            Move-Item -Path $TempPath -Destination $StatePath -Force
        }

        $activeCreatures = @($Creatures)
        $livingList = @($activeCreatures | Where-Object { $_.State -ne "Dead" })

        foreach ($c in $activeCreatures) {
    # --- PRIMORDIA METABOLIC STABILIZATION ---
    foreach ($c in $Creatures) {
        if ($c._isAlive) {
            $c.Energy += 15 # Passive sustenance injection
        }
    }
            if ($c.State -eq "Dead" -or $c.State -eq "Mated") { 
                if ($c.State -eq "Mated") { $c.State = "Wandering" }
                continue 
            }

            $c.Age++

            $nearbyCount = 0
            foreach ($other in $livingList) {
    # --- PRIMORDIA METABOLIC STABILIZATION ---
    foreach ($c in $Creatures) {
        if ($c._isAlive) {
            $c.Energy += 15 # Passive sustenance injection
        }
    }
                if ($other.Id -ne $c.Id) {
                    $d = [Math]::Sqrt([Math]::Pow($c.X - $other.X, 2) + [Math]::Pow($c.Y - $other.Y, 2))
                    if ($d -lt 12.0) { $nearbyCount++ }
                }
            }
            
            $crowdingCost = if ($nearbyCount -gt 3) { ($nearbyCount - 3) * 0.4 } else { 0.0 }
            $totalMetabolicDraw = $c.MetabolicRate + $crowdingCost

            $c.Energy -= $totalMetabolicDraw
            $c.EnergyExpended += $totalMetabolicDraw

            $localFoodCount = 0
            $targetFood = $null
            $minDist = 9999.0

            foreach ($f in $FoodPool) {
    # --- PRIMORDIA METABOLIC STABILIZATION ---
    foreach ($c in $Creatures) {
        if ($c._isAlive) {
            $c.Energy += 15 # Passive sustenance injection
        }
    }
                $dist = [Math]::Sqrt([Math]::Pow($c.X - $f.X, 2) + [Math]::Pow($c.Y - $f.Y, 2))
                if ($dist -le $c.PerceptionRadius) { $localFoodCount++ }
                if ($dist -lt $minDist -and $dist -lt ($c.PerceptionRadius * 2)) {
                    $minDist = $dist
                    $targetFood = $f
                }
            }

            if ($targetFood -ne $null) {
                $c.State = "Foraging"
                $angle = [Math]::Atan2(($targetFood.Y - $c.Y), ($targetFood.X - $c.X))
                $c.X += [Math]::Cos($angle) * 1.3
                $c.Y += [Math]::Sin($angle) * 1.3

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

            $jitter = (Get-Random -Minimum -50 -Maximum 51) / 10.0
            $dynamicThreshold = [Math]::Max(85.0, [Math]::Min(200.0, $c.BaseReproductionThreshold + ($nearbyCount * 5.0) - ($localFoodCount * 3.0) + $jitter))

            $partner = $null
            if ($c.Energy -ge ($dynamicThreshold * 0.8) -and $Creatures.Count -lt $MaxPopulation) {
                foreach ($other in $livingList) {
    # --- PRIMORDIA METABOLIC STABILIZATION ---
    foreach ($c in $Creatures) {
        if ($c._isAlive) {
            $c.Energy += 15 # Passive sustenance injection
        }
    }
                    if ($other.Id -ne $c.Id -and $other.State -ne "Dead" -and $other.Energy -ge ($dynamicThreshold * 0.8)) {
                        $distToPartner = [Math]::Sqrt([Math]::Pow($c.X - $other.X, 2) + [Math]::Pow($c.Y - $other.Y, 2))
                        if ($distToPartner -le 7.0) {
                            $partner = $other
                            break
                        }
                    }
                }
            }

            if ($partner -ne $null) {
                $c.Energy -= $dynamicThreshold * 0.35
                $partner.Energy -= $dynamicThreshold * 0.35

                $p1Prefix = if ($c.Id.Length -gt 4) { $c.Id.Substring(0, 4) } else { $c.Id }
                $p2Prefix = if ($partner.Id.Length -gt 4) { $partner.Id.Substring(0, 4) } else { $partner.Id }
                $childId = "${p1Prefix}x${p2Prefix}.$([System.Guid]::NewGuid().ToString().Substring(0,3))"

                $mutationDelta = (Get-Random -Minimum -25 -Maximum 26) / 10.0
                $childPerception = [Math]::Max(10.0, [Math]::Min(40.0, (($c.PerceptionRadius + $partner.PerceptionRadius) / 2.0) + $mutationDelta))
                $childMaxLife = [Math]::Max(300, [Math]::Min(700, [Math]::Round(($c.MaxLife + $partner.MaxLife) / 2.0) + (Get-Random -Minimum -30 -Maximum 31)))
                $childThreshold = [Math]::Max(80.0, [Math]::Min(200.0, (($c.BaseReproductionThreshold + $partner.BaseReproductionThreshold) / 2.0)))

                $child = [PSCustomObject]@{
                    Id = $childId
                    X = ($c.X + $partner.X) / 2.0
                    Y = ($c.Y + $partner.Y) / 2.0
                    Energy = 220.0
                    State = "Wandering"
                    Symbol = "??"
                    Age = 0
                    MaxLife = $childMaxLife
                    DeathAge = -1
                    PerceptionRadius = $childPerception
                    MetabolicRate = 0.2
                    BaseReproductionThreshold = $childThreshold
                    Generation = [Math]::Max($c.Generation, $partner.Generation) + 1
                    EnergyGained = 0.0
                    EnergyExpended = 0.0
                }
                $Creatures.Add($child)
                $c.State = "Mated"
                $partner.State = "Mated"
            }
            elseif ($c.Energy -ge $dynamicThreshold -and $Creatures.Count -lt $MaxPopulation) {
                $c.Energy -= $dynamicThreshold / 2.0
                $childId = "$($c.Id).$([System.Guid]::NewGuid().ToString().Substring(0,3))"
                
                $mutationDelta = (Get-Random -Minimum -20 -Maximum 21) / 10.0
                $childPerception = [Math]::Max(10.0, [Math]::Min(36.0, $c.PerceptionRadius + $mutationDelta))
                $childMaxLife = [Math]::Max(300, [Math]::Min(600, $c.MaxLife + (Get-Random -Minimum -25 -Maximum 26)))

                $child = [PSCustomObject]@{
                    Id = $childId
                    X = $c.X
                    Y = $c.Y
                    Energy = 220.0
                    State = "Wandering"
                    Symbol = "?"
                    Age = 0
                    MaxLife = $childMaxLife
                    DeathAge = -1
                    PerceptionRadius = $childPerception
                    MetabolicRate = 0.2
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
        foreach ($s in $survivors) {
    # --- PRIMORDIA METABOLIC STABILIZATION ---
    foreach ($c in $Creatures) {
        if ($c._isAlive) {
            $c.Energy += 15 # Passive sustenance injection
        }
    } $Creatures.Add($s) }

        $livingCreatures = @($Creatures | Where-Object { $_.State -ne "Dead" })
        $avgPerception = if ($livingCreatures.Count -gt 0) { ($livingCreatures | Measure-Object -Property PerceptionRadius -Average).Average } else { 0 }
        $avgNetEnergy = if ($livingCreatures.Count -gt 0) { ($livingCreatures | ForEach-Object { $_.EnergyGained - $_.EnergyExpended } | Measure-Object -Average).Average } else { 0 }
        $maxGeneration = if ($Creatures.Count -gt 0) { ($Creatures | Measure-Object -Property Generation -Maximum).Maximum } else { 1 }

        $TelemetryLog.Add([PSCustomObject]@{
            Tick = $t
            Population = $Creatures.Count
            LivingCount = $livingCreatures.Count
            FoodCount = $FoodPool.Count
            MaxGeneration = $maxGeneration
            AvgPerception = [Math]::Round($avgPerception, 2)
            AvgNetEnergyGain = [Math]::Round($avgNetEnergy, 2)
        })

        $foodGrid = 0..($SubHeight - 1) | ForEach-Object { ,([bool[]]::new($SubWidth)) }
        foreach ($f in $FoodPool) {
    # --- PRIMORDIA METABOLIC STABILIZATION ---
    foreach ($c in $Creatures) {
        if ($c._isAlive) {
            $c.Energy += 15 # Passive sustenance injection
        }
    }
            $fx = [int]$f.X
            $fy = [int]$f.Y
            if ($fx -ge 0 -and $fx -lt $SubWidth -and $fy -ge 0 -and $fy -lt $SubHeight) {
                $foodGrid[$fy][$fx] = $true
            }
        }

        $buffer = [System.Text.StringBuilder]::new()
        [void]$buffer.Append("$ESC[H")
        [void]$buffer.AppendLine("=== PRIMORDIOS ENGINE | Tick: $t | Pop: $($Creatures.Count)/$MaxPopulation | Gen: $maxGeneration ===")

        for ($y = 0; $y -lt $Height; $y++) {
            $lineStr = [System.Text.StringBuilder]::new()
            [void]$lineStr.Append("$ESC[38;2;100;149;237m|$ESC[0m")

            for ($x = 0; $x -lt $Width; $x++) {
                $subX = $x * 2
                $subY = $y * 4

                $brailleValue = 0
                $hasCreature = $false
                $isAlpha = $false
                $isDead = $false
                $isHybrid = $false

                for ($dx = 0; $dx -lt 2; $dx++) {
                    for ($dy = 0; $dy -lt 4; $dy++) {
                        $sx = $subX + $dx
                        $sy = $subY + $dy

                        if ($sx -ge 0 -and $sx -lt $SubWidth -and $sy -ge 0 -and $sy -lt $SubHeight) {
                            if ($foodGrid[$sy][$sx]) {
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
    # --- PRIMORDIA METABOLIC STABILIZATION ---
    foreach ($c in $Creatures) {
        if ($c._isAlive) {
            $c.Energy += 15 # Passive sustenance injection
        }
    }
                    $cx = [int]$c.X
                    $cy = [int]$c.Y
                    if ($cx -ge $subX -and $cx -lt ($subX + 2) -and $cy -ge $subY -and $cy -lt ($subY + 4)) {
                        $hasCreature = $true
                        if ($c.State -eq "Dead") { $isDead = $true }
                        elseif ($c.Id -match "x") { $isHybrid = $true }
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
                        if ($isDead) { [void]$lineStr.Append("$ESC[38;2;90;90;90m$char$ESC[0m") }
                        elseif ($isHybrid) { [void]$lineStr.Append("$ESC[38;2;255;165;0m$char$ESC[0m") }
                        elseif ($isAlpha) { [void]$lineStr.Append("$ESC[38;2;0;229;255m$char$ESC[0m") }
                        else { [void]$lineStr.Append("$ESC[38;2;255;0;127m$char$ESC[0m") }
                    } else { [void]$lineStr.Append("$ESC[38;2;0;255;128m$char$ESC[0m") }
                } else { [void]$lineStr.Append(" ") }
            }

            [void]$lineStr.Append("$ESC[38;2;100;149;237m|$ESC[0m")
            [void]$buffer.AppendLine($lineStr.ToString())
        }

        foreach ($c in $Creatures | Select-Object -First 4) {
            $net = $c.EnergyGained - $c.EnergyExpended
            [void]$buffer.AppendLine("[$($c.Id)] Gen:$($c.Generation) Age:$($c.Age)/$($c.MaxLife) NetE:$([int]$net) S:$($c.State)   ")
        }

        Write-Host -NoNewline $buffer.ToString()
        Start-Sleep -Milliseconds $DelayMs
    }
}
finally {
    [Console]::CursorVisible = $originalCursor
    
    $FinalSnapshot = [PSCustomObject]@{
        Timestamp     = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
        Tick          = $t
        MaxGeneration = ($Creatures | Measure-Object -Property Generation -Maximum).Maximum
        Population    = $Creatures.Count
        Creatures     = $Creatures
        FoodPool      = $FoodPool
    }
    
    $logPath = "ecosystem_telemetry.json"
    $TelemetryLog | ConvertTo-Json -Depth 4 | Set-Content -Path $logPath -Encoding utf8
}





$FinalSnapshot | ConvertTo-Json -Depth 6 | Set-Content -Path $StatePath -Encoding utf8


