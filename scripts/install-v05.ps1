$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$portable = Join-Path $env:LOCALAPPDATA 'NodePortable\node-v22.24.0-win-x64'
if (Test-Path (Join-Path $portable 'node.exe')) { $env:Path = "$portable;$env:Path" }
function Run([string]$program,[string[]]$arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "Echec : $program $arguments" }
}
if (-not (Test-Path '.env')) { throw 'Conserve ton fichier .env du projet existant.' }
if (-not (Test-Path 'data/apis.json')) { throw 'Catalogue local introuvable.' }
Run 'npm.cmd' @('run','build')
Run 'npm.cmd' @('run','validate')
Run 'npm.cmd' @('run','test:security')
Run 'npm.cmd' @('run','test:execution')
Run 'npm.cmd' @('run','db:test')
Run 'npm.cmd' @('run','db:migrate')
Run 'npm.cmd' @('run','db:seed')
Run 'npm.cmd' @('run','test:integration')
Run 'npm.cmd' @('run','api:admin','--','starter')
Run 'npm.cmd' @('run','test:mcp')
Run 'npm.cmd' @('audit')
Push-Location dashboard
try {
    Run 'npm.cmd' @('run','build')
    Run 'npm.cmd' @('audit')
} finally { Pop-Location }
Write-Host 'Installation v0.5 OK. Relance le backend et le dashboard dans deux terminaux.' -ForegroundColor Green
