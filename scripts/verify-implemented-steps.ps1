[CmdletBinding()]
param(
    [ValidateRange(1, 11)]
    [int]$StartStep = 1,

    [ValidateRange(1, 11)]
    [int]$EndStep = 11,

    [switch]$SkipInstall
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if ($StartStep -gt $EndStep) {
    throw "StartStep must be less than or equal to EndStep."
}

$repoRoot = Split-Path -Parent $PSScriptRoot

$nodeVersionText = (& node -p "process.versions.node")
if ($LASTEXITCODE -ne 0) {
    throw "Node.js was not found. Install the bootcamp-required Node.js 24.22.1 or later."
}
$nodeVersion = [version]$nodeVersionText.Trim()
if ($nodeVersion -lt [version]"24.22.1") {
    throw "Node.js $nodeVersion is too old. Install Node.js 24.22.1 or later, then reopen the terminal."
}

Write-Host "Node.js $nodeVersion" -ForegroundColor Green
Write-Host "Running local package, TypeScript and Vitest checks for Steps $StartStep through $EndStep." -ForegroundColor Cyan
Write-Host "This script does not run live Neon matrices, Workers AI retrieval evals, deployments, or Claude/ChatGPT connection checks." -ForegroundColor Yellow

$results = New-Object System.Collections.Generic.List[object]

function Invoke-CheckedCommand {
    param(
        [Parameter(Mandatory = $true)][string]$Command,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )

    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Command $($Arguments -join ' ') failed with exit code $LASTEXITCODE."
    }
}

for ($stepNumber = $StartStep; $stepNumber -le $EndStep; $stepNumber++) {
    $prefix = "step-{0:D2}-" -f $stepNumber
    $folder = Get-ChildItem -LiteralPath $repoRoot -Directory |
        Where-Object { $_.Name.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) } |
        Select-Object -First 1

    if (-not $folder) {
        $results.Add([pscustomobject]@{ Step = $stepNumber; Status = "MISSING"; Detail = "Step folder not found" })
        continue
    }

    Write-Host ""
    Write-Host "========== $($folder.Name) ==========" -ForegroundColor Cyan
    Push-Location $folder.FullName
    $stepError = $null

    try {
        if (-not $SkipInstall) {
            Invoke-CheckedCommand -Command "npm" -Arguments @("install", "--no-audit", "--no-fund")
        }
        Invoke-CheckedCommand -Command "npm" -Arguments @("run", "typecheck")
        Invoke-CheckedCommand -Command "npm" -Arguments @("test")
        $results.Add([pscustomobject]@{ Step = $stepNumber; Status = "PASS"; Detail = $folder.Name })
        Write-Host "PASS: $($folder.Name)" -ForegroundColor Green
    }
    catch {
        $stepError = $_.Exception.Message
        $results.Add([pscustomobject]@{ Step = $stepNumber; Status = "FAIL"; Detail = $stepError })
        Write-Host "FAIL: $($folder.Name) - $stepError" -ForegroundColor Red
    }
    finally {
        Pop-Location
    }
}

Write-Host ""
Write-Host "========== Verification summary ==========" -ForegroundColor Cyan
$results | Format-Table -AutoSize

$failures = @($results | Where-Object { $_.Status -ne "PASS" })
if ($failures.Count -gt 0) {
    Write-Host "Some checks did not pass. Fix those errors before deployment." -ForegroundColor Red
    exit 1
}

Write-Host "All selected local checks passed." -ForegroundColor Green
