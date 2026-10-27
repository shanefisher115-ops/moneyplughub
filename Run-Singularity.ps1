param(
    [Parameter(Mandatory=$false)]
    [string]$DomainState = "CYBERNETIC_SINGULARITY_ENGAGEMENT",
    
    [Parameter(Mandatory=$false)]
    [double]$AccretionVelocity = 0.992,

    [Parameter(Mandatory=$false)]
    [switch]$InitializeEngine
)

$ErrorActionPreference = "Stop"

function Initialize-SingularityEngine {
    Write-Host "[*] Initializing PrimordiaOS Cybernetic Event Horizon Engine..." -ForegroundColor Cyan
    Write-Host "[*] Core Topology: Void Core + Quantum Nanite Lattice + Relativistic Lens Swarm" -ForegroundColor DarkCyan
    Write-Host "[*] Accretion Ring: Dual Counter-Rotating Electromagnetic Plasma Field" -ForegroundColor DarkCyan

    return @(
        @{
            Name     = "Primordia Crimson Leviathan"
            Armature = "32 FK Spine Nodes (Biological-Organic)"
            Weaponry = "Triple Plasma Beam"
            Vector   = [PSCustomObject]@{ X = -7.9; Y = 10.9; Z = -93.1 }
        },
        @{
            Name     = "Abyssal Cybernetic Behemoth"
            Armature = "Titanium-Carbide Quad-Wing Exoskeleton & Optical Neural Bus"
            Weaponry = "Directed Tachyon Pulse Cannon & Nanite Swarm Hive"
            Vector   = [PSCustomObject]@{ X = -22.7; Y = -1.2; Z = -36.7 }
        }
    )
}

function Invoke-RelativisticVectorCalculation {
    param(
        [Parameter(Mandatory=$true)]
        [PSCustomObject]$Entity,
        [Parameter(Mandatory=$true)]
        [double]$VelocityScale
    )

    $distance = [Math]::Sqrt([Math]::Pow($Entity.Vector.X, 2) + [Math]::Pow($Entity.Vector.Y, 2) + [Math]::Pow($Entity.Vector.Z, 2))
    $dopplerFactor = 1.0 / (1.0 - ($VelocityScale * ($Entity.Vector.Z / $distance)))

    return [PSCustomObject]@{
        EntityName        = $Entity.Name
        DopplerShift      = [Math]::Round($dopplerFactor, 4)
        GravitationalPull = [Math]::Round(($distance * $VelocityScale), 4)
    }
}

if ($InitializeEngine) {
    $entities = Initialize-SingularityEngine
    
    Write-Host "`n[+] Executing Cybernetic Telemetry Matrix..." -ForegroundColor Green
    foreach ($entity in $entities) {
        $telemetry = Invoke-RelativisticVectorCalculation -Entity $entity -VelocityScale $AccretionVelocity
        
        Write-Host "--------------------------------------------------------" -ForegroundColor DarkGray
        Write-Host "ENTITY: $($entity.Name)" -ForegroundColor Magenta
        Write-Host "  -> Armature:   $($entity.Armature)"
        Write-Host "  -> Weaponry:   $($entity.Weaponry)"
        Write-Host "  -> Vector:     ($($entity.Vector.X), $($entity.Vector.Y), $($entity.Vector.Z))"
        Write-Host "  -> Doppler:    $($telemetry.DopplerShift)x" -ForegroundColor Yellow
        Write-Host "  -> Pull Force: $($telemetry.GravitationalPull)G" -ForegroundColor Yellow
    }
    Write-Host "--------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host "[+] Domain State: $DomainState Active." -ForegroundColor Green
} else {
    Write-Host "PrimordiaOS Cybernetic Harness Loaded. Run with -InitializeEngine to spin up the domain simulation." -ForegroundColor Cyan
}
