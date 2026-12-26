# Shuffle Club launcher: checks prerequisites, installs, builds, opens the firewall, and starts the server.
# Usually run by double-clicking "Start Shuffle Club.bat" in the project folder.
param(
  [int]$Port = $(if ($env:PORT) { [int]$env:PORT } else { 8080 }),
  [switch]$SkipFirewall
)

$ErrorActionPreference = 'Stop'
$MinNode = [version]'22.18.0'
$RuleName = 'Shuffle Club'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$Host.UI.RawUI.WindowTitle = 'Shuffle Club server - close this window to stop'

function Say($text, $color = 'Gray') { Write-Host "  $text" -ForegroundColor $color }
function Fail($text) {
  Write-Host ''
  Say "X  $text" Red
  Write-Host ''
  Read-Host '  Press Enter to close'
  exit 1
}
function Ask($question) {
  $answer = Read-Host "  $question [Y/n]"
  return ($answer -eq '' -or $answer -match '^(y|yes)$')
}
function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Node-Version {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $null }
  try { return [version]((& node -v).Trim().TrimStart('v')) } catch { return $null }
}
function Newest-Write($paths) {
  $items = foreach ($p in $paths) {
    if (Test-Path $p -PathType Container) { Get-ChildItem $p -Recurse -File } elseif (Test-Path $p) { Get-Item $p }
  }
  ($items | Measure-Object -Property LastWriteTime -Maximum).Maximum
}

Write-Host ''
Say 'SHUFFLE CLUB - starting up' Yellow
Write-Host ''

# 1. Node.js
$nodeVersion = Node-Version
if (-not $nodeVersion -or $nodeVersion -lt $MinNode) {
  if ($nodeVersion) { Say "Node.js $nodeVersion is too old (need $MinNode or newer)." Yellow } else { Say 'Node.js is not installed.' Yellow }
  if ((Get-Command winget -ErrorAction SilentlyContinue) -and (Ask 'Install the latest Node.js LTS now with winget?')) {
    $wingetCommand = if ($nodeVersion) { 'upgrade' } else { 'install' }
    & winget $wingetCommand --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
    Refresh-Path
    $nodeVersion = Node-Version
  }
  if (-not $nodeVersion -or $nodeVersion -lt $MinNode) {
    Fail "Install Node.js LTS from https://nodejs.org (version $MinNode or newer), then run this again."
  }
}
Say "OK  Node.js $nodeVersion" Green

# 2. Dependencies (only when missing or package-lock.json changed)
$installed = 'node_modules\.package-lock.json'
if (-not (Test-Path $installed) -or (Get-Item 'package-lock.json').LastWriteTime -gt (Get-Item $installed).LastWriteTime) {
  Say 'Installing dependencies (first run takes a minute)...' Cyan
  & npm.cmd ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Fail 'npm ci failed. Check the internet connection and try again.' }
}
Say 'OK  Dependencies' Green

# 3. Build the app (only when the source is newer than the last build)
$built = 'dist\index.html'
$sourceTime = Newest-Write @('src', 'index.html', 'package-lock.json', 'vite.config.ts')
if (-not (Test-Path $built) -or $sourceTime -gt (Get-Item $built).LastWriteTime) {
  Say 'Building the app...' Cyan
  & npm.cmd exec -- vite build --logLevel warn
  if ($LASTEXITCODE -ne 0) { Fail 'Build failed (see errors above).' }
}
Say 'OK  App built' Green

# 4. Network + firewall so phones can connect
if (-not $SkipFirewall) {
  $fixes = @()
  $publicNets = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' })
  if ($publicNets.Count) {
    Say "The network '$($publicNets[0].Name)' is marked Public, which blocks phones from connecting." Yellow
    if (Ask 'Mark it as a Private (trusted) network?') {
      $fixes += ($publicNets | ForEach-Object { "Set-NetConnectionProfile -InterfaceIndex $($_.InterfaceIndex) -NetworkCategory Private" })
    }
  }
  $rule = @(Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue)
  $rulePorts = @($rule | Get-NetFirewallPortFilter | ForEach-Object { $_.LocalPort })
  if (-not ($rulePorts -contains "$Port")) {
    Say "Windows Firewall needs to allow port $Port so phones can connect." Yellow
    if (Ask 'Add a firewall rule now? (Windows will ask for admin permission)') {
      $fixes += "Remove-NetFirewallRule -DisplayName '$RuleName' -ErrorAction SilentlyContinue"
      $fixes += "New-NetFirewallRule -DisplayName '$RuleName' -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Private,Domain | Out-Null"
    }
  }
  if ($fixes.Count) {
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes(($fixes -join '; ')))
    try {
      $p = Start-Process powershell -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', $encoded
      if ($p.ExitCode -eq 0) { Say 'OK  Network settings updated' Green } else { Say '!  Could not update network settings (see SETUP.md > Troubleshooting).' Yellow }
    } catch {
      Say '!  Admin permission was declined. Phones may not be able to connect (see SETUP.md).' Yellow
    }
  } elseif (-not $publicNets.Count -and $rulePorts -contains "$Port") {
    Say 'OK  Firewall' Green
  }
}

# 5. Already running? Just open it.
try {
  $request = [Net.HttpWebRequest]::Create("http://127.0.0.1:$Port/api/state")
  $request.Proxy = $null
  $request.Timeout = 2000
  $request.GetResponse().Close()
  Say "Shuffle Club is already running on port $Port - opening it." Green
  Start-Process "http://localhost:$Port"
  Start-Sleep 3
  exit 0
} catch { }

# 6. Start (this window is the server; closing it stops the app, progress is autosaved)
$env:PORT = "$Port"
& node server/server.ts --open
Write-Host ''
Read-Host '  Server stopped. Press Enter to close'
