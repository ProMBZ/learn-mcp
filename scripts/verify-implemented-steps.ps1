[CmdletBinding()]
param(
    [ValidateRange(1, 21)]
    [int]$StartStep = 1,

    [ValidateRange(1, 21)]
    [int]$EndStep = 21,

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
Write-Host "Running local package, TypeScript, test and available architecture checks for Steps $StartStep through $EndStep." -ForegroundColor Cyan
Write-Host "This script does not provision resources, run remote Neon isolation tests, deploy Workers, or verify Claude/ChatGPT sessions." -ForegroundColor Yellow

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

$optionalScripts = @(
    "environments:check",
    "architecture:check",
    "architecture:self-test",
    "evals:check",
    "evals:dashboard:check",
    "billing:check",
    "inventory:check"
)

for ($stepNumber = $StartStep; $stepNumber -le $EndStep; $stepNumber++) {
    $prefix = "step-{0:D2}-" -f $stepNumber
    $folder = Get-ChildItem -LiteralPath $repoRoot -Directory |
        Where-Object { $_.Name.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) } |
        Select-Object -First 1

    if (-not $folder) {
        $results.Add([pscustomobject]@{ Step = $stepNumber; Status = "MISSING"; Detail = "Step folder not found" })
        continue
    }

    $packagePath = Join-Path $folder.FullName "package.json"
    if (-not (Test-Path -LiteralPath $packagePath)) {
        $results.Add([pscustomobject]@{ Step = $stepNumber; Status = "MISSING"; Detail = "package.json not found" })
        continue
    }

    Write-Host ""
    Write-Host "========== $($folder.Name) ==========" -ForegroundColor Cyan
    Push-Location $folder.FullName

    try {
        $package = Get-Content -LiteralPath "package.json" -Raw | ConvertFrom-Json
        $scriptNames = @($package.scripts.PSObject.Properties.Name)

        if (-not $SkipInstall) {
            Invoke-CheckedCommand -Command "npm" -Arguments @("install", "--no-audit", "--no-fund")
        }

        if ($scriptNames -contains "typecheck") {
            Invoke-CheckedCommand -Command "npm" -Arguments @("run", "typecheck")
        }
        else {
            throw "package.json does not define a typecheck script."
        }

        if ($scriptNames -contains "test") {
            Invoke-CheckedCommand -Command "npm" -Arguments @("test")
        }
        else {
            throw "package.json does not define a test script."
        }

        foreach ($scriptName in $optionalScripts) {
            if ($scriptNames -contains $scriptName) {
                Invoke-CheckedCommand -Command "npm" -Arguments @("run", $scriptName)
            }
        }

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
    Write-Host "Some checks did not pass or step folders are missing. Fix those before deployment." -ForegroundColor Red
    exit 1
}

Write-Host "All selected local checks passed." -ForegroundColor Green
