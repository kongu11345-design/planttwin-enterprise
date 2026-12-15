# share-public.ps1 - expose the local PlantTwin prototype on a public HTTPS URL.
#
# What it does
#   1. Makes sure the FastAPI backend (127.0.0.1:8000) and the built web preview
#      (127.0.0.1:4173) are running; starts them detached if they are not.
#      The Vite preview server proxies /api/* to 8000 (see apps/web/vite.config.ts
#      preview.proxy), so ONE tunnel to 4173 serves both the UI and the API.
#   2. Opens a public tunnel to 4173:
#        a) serveo.net over ssh -> https://<id>.serveousercontent.com (auto
#           order: tried first - it worked most reliably in testing). Serves
#           non-browser clients and, for browsers, an HTML warning page that
#           the ?serveo-skip-browser-warning=true query parameter (or cookie)
#           bypasses - the script appends that parameter to the README links.
#        b) cloudflared quick tunnel -> https://<words>.trycloudflare.com
#           Cloudflare rate-limits quick-tunnel creation (HTTP 429) and the
#           public DNS record can take minutes to appear, so the script retries
#           twice, checks DNS over HTTPS and verifies /api/health before using it.
#        c) localhost.run over ssh -> https://<id>.app.lhr.life (last resort;
#           `-- --output json` is required because text mode opens an
#           alternate-screen TUI that prints nothing to a redirected stdout;
#           the free tier is heavily bandwidth-throttled).
#   3. Writes the verified URL into README.md (between the LIVE-URL markers)
#      and LIVE_DEMO.md, commits those files, and pushes the PlantTwin-only
#      history to GitHub when a token is available (-Token, $env:GITHUB_TOKEN,
#      $env:GH_TOKEN, or -NoPush to skip).
#   4. Keeps the tunnel alive in this window until Ctrl+C. Closing the window
#      ends the public URL.
#
# Usage (from anywhere):
#   powershell -ExecutionPolicy Bypass -File planttwin\share-public.ps1
#   powershell -ExecutionPolicy Bypass -File planttwin\share-public.ps1 -NoPush
#   powershell -ExecutionPolicy Bypass -File planttwin\share-public.ps1 -Provider cloudflared -NoPush
#   $env:GITHUB_TOKEN = "ghp_..."; powershell -ExecutionPolicy Bypass -File planttwin\share-public.ps1
#
# Notes
#   - Free tunnels get a new random URL each time they restart. Re-run this
#     script to publish a fresh link.
#   - Nothing here needs a hosting account. For a permanent URL use the
#     Dockerfile / docker-compose.yml on any container host.

[CmdletBinding()]
param(
    [int]$WebPort = 4173,
    [int]$ApiPort = 8000,
    [ValidateSet("auto", "serveo", "cloudflared", "lhr")]
    [string]$Provider = "auto",
    [string]$Repo = "kongu11345-design/planttwin-enterprise",
    [string]$Token = "",
    [switch]$NoPush,
    [switch]$NoStart
)

$ErrorActionPreference = "Continue"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$workDir = Join-Path $env:LOCALAPPDATA "planttwin"
New-Item -ItemType Directory -Force -Path $workDir | Out-Null

function Test-Http([string]$url, [int]$timeoutSec = 5) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $timeoutSec
        return $r.StatusCode
    } catch {
        return 0
    }
}

function Wait-Http([string]$url, [int]$seconds) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        if ((Test-Http $url 4) -eq 200) { return $true }
        Start-Sleep -Milliseconds 700
    }
    return $false
}

function Test-PublicDns([string]$hostName) {
    # Local DNS resolvers cache the NXDOMAIN they returned before the record
    # existed; ask Cloudflare over HTTPS instead.
    try {
        $r = Invoke-RestMethod -Uri "https://cloudflare-dns.com/dns-query?name=$hostName&type=A" -Headers @{ Accept = "application/dns-json" } -TimeoutSec 8
        if ($r.Answer -and $r.Answer.Count -gt 0) { return $true }
    } catch { }
    return $false
}

function Start-Detached([string]$title, [string]$commandLine, [string]$logFile) {
    # cmd /c keeps stdout/stderr redirected to a log; Start-Process -WindowStyle
    # Hidden makes the process independent of this PowerShell window.
    $full = 'cmd /c "' + $commandLine + ' > "' + $logFile + '" 2>&1"'
    try {
        Start-Process -FilePath "cmd.exe" -ArgumentList @("/c", $full) -WindowStyle Hidden | Out-Null
    } catch {
        Write-Host "WARNING: could not start $title : $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

function Find-Url([string]$file, [string]$pattern) {
    if (-not (Test-Path $file)) { return $null }
    $raw = Get-Content $file -Raw -ErrorAction SilentlyContinue
    if ($raw -and ($raw -match $pattern)) { return $Matches[0] }
    return $null
}

# ---------------------------------------------------------------------------
# 1. Local services
# ---------------------------------------------------------------------------
if (-not $NoStart) {
    $apiHealth = "http://127.0.0.1:$ApiPort/api/health"
    if ((Test-Http $apiHealth 3) -ne 200) {
        Write-Host "== Starting API on $ApiPort"
        $apiDir = Join-Path $scriptDir "apps\api"
        $apiCmd = 'cd /d "' + $apiDir + '" && set DATABASE_URL=sqlite:///./data/planttwin.db && python -m uvicorn app.main:app --host 127.0.0.1 --port ' + $ApiPort
        Start-Detached "API" $apiCmd (Join-Path $workDir "api.log")
        if (-not (Wait-Http $apiHealth 30)) {
            Write-Host "API did not answer on $apiHealth. Check $(Join-Path $workDir 'api.log')" -ForegroundColor Red
            exit 1
        }
    }
    Write-Host "api  ok  http://127.0.0.1:$ApiPort"

    $webUrl = "http://127.0.0.1:$WebPort/"
    if ((Test-Http $webUrl 3) -ne 200) {
        Write-Host "== Starting web preview on $WebPort"
        $webDir = Join-Path $scriptDir "apps\web"
        if (-not (Test-Path (Join-Path $webDir "dist\index.html"))) {
            Write-Host "Building the frontend (npm run build)..."
            Push-Location $webDir
            & cmd /c "npm run build"
            Pop-Location
        }
        $webCmd = 'cd /d "' + $webDir + '" && node node_modules\vite\bin\vite.js preview --port ' + $WebPort + ' --host 127.0.0.1'
        Start-Detached "web" $webCmd (Join-Path $workDir "web.log")
        if (-not (Wait-Http $webUrl 25)) {
            Write-Host "Web preview did not answer on $webUrl. Check $(Join-Path $workDir 'web.log')" -ForegroundColor Red
            exit 1
        }
    }
    Write-Host "web  ok  http://127.0.0.1:$WebPort"
    if ((Test-Http "http://127.0.0.1:$WebPort/api/health" 5) -ne 200) {
        Write-Host "WARNING: the preview server is not proxying /api to $ApiPort. Check apps/web/vite.config.ts (preview.proxy + preview.allowedHosts)." -ForegroundColor Yellow
    }
}

# ---------------------------------------------------------------------------
# 2. Tunnel providers
# ---------------------------------------------------------------------------
function Wait-TunnelVerified([string]$url, [int]$dnsSeconds, [int]$httpSeconds) {
    $hostName = ([uri]$url).Host
    $deadline = (Get-Date).AddSeconds($dnsSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-PublicDns $hostName) { break }
        Start-Sleep -Seconds 1
    }
    $deadline = (Get-Date).AddSeconds($httpSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $r = Invoke-WebRequest -Uri "$url/api/health" -UseBasicParsing -TimeoutSec 10
            if ($r.StatusCode -eq 200 -and $r.Content -match '"status"\s*:\s*"ok"') { return $true }
        } catch { }
        Start-Sleep -Seconds 2
    }
    return $false
}

function Start-CloudflaredTunnel {
    $exe = Join-Path $workDir "cloudflared.exe"
    if (-not (Test-Path $exe)) {
        $found = Get-Command cloudflared -ErrorAction SilentlyContinue
        if ($found) { $exe = $found.Source }
    }
    if (-not (Test-Path $exe)) {
        Write-Host "cloudflared not found - downloading it once (~55 MB)..."
        try {
            Invoke-WebRequest "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile $exe -UseBasicParsing -TimeoutSec 120
        } catch {
            Write-Host "download failed: $($_.Exception.Message)" -ForegroundColor Yellow
            return $null
        }
    }
    for ($attempt = 1; $attempt -le 2; $attempt++) {
        $log = Join-Path $workDir "cloudflared-last.log"
        Remove-Item $log, ($log + ".err") -ErrorAction SilentlyContinue
        $p = Start-Process -FilePath $exe -ArgumentList @("tunnel", "--url", "http://127.0.0.1:$WebPort", "--no-autoupdate") -RedirectStandardOutput $log -RedirectStandardError ($log + ".err") -PassThru -WindowStyle Hidden
        $u = $null
        for ($i = 0; $i -lt 16; $i++) {
            Start-Sleep -Milliseconds 700
            if ($p.HasExited) { break }
            $raw = Get-Content ($log + ".err") -Raw -ErrorAction SilentlyContinue
            if ($raw -and ($raw -match "https://[a-z0-9-]+\.trycloudflare\.com")) { $u = $Matches[0]; break }
            if ($raw -and ($raw -match "429|failed")) { break }
        }
        if (-not $u) {
            Write-Host "  attempt $attempt : quick tunnel rate-limited (HTTP 429), retrying..."
            try { if (-not $p.HasExited) { $p.Kill() } } catch { }
            Start-Sleep -Seconds 10
            continue
        }
        Write-Host "  attempt $attempt : tunnel $u - waiting for public DNS + health..."
        if (Wait-TunnelVerified $u 45 25) {
            return @{ Url = $u; Proc = $p; Name = "cloudflared"; Log = $log }
        }
        Write-Host "  attempt $attempt : $u did not come online - recycling"
        try { if (-not $p.HasExited) { $p.Kill() } } catch { }
        Start-Sleep -Seconds 4
    }
    return $null
}

function Start-ServeoTunnel {
    $ssh = Join-Path $env:WINDIR "System32\OpenSSH\ssh.exe"
    if (-not (Test-Path $ssh)) {
        Write-Host "ssh.exe not found - cannot use serveo.net" -ForegroundColor Yellow
        return $null
    }
    $out = Join-Path $workDir "serveo.out.log"
    $err = Join-Path $workDir "serveo.err.log"
    Remove-Item $out, $err -ErrorAction SilentlyContinue
    $p = Start-Process -FilePath $ssh -ArgumentList @(
        "-o", "StrictHostKeyChecking=no",
        "-o", "UserKnownHostsFile=NUL",
        "-o", "ServerAliveInterval=20",
        "-o", "ServerAliveCountMax=3",
        "-o", "ExitOnForwardFailure=yes",
        "-R", "80:127.0.0.1:$WebPort",
        "serveo.net"
    ) -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
    $deadline = (Get-Date).AddSeconds(25)
    while ((Get-Date) -lt $deadline) {
        if ($p.HasExited) {
            $tail = (Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 2) -join " | "
            Write-Host "serveo ssh exited: $tail" -ForegroundColor Yellow
            return $null
        }
        $u = Find-Url $out 'https://[a-z0-9.-]+\.serveousercontent\.com'
        if ($u) {
            Write-Host "  serveo tunnel $u - waiting for health..."
            if (Wait-TunnelVerified $u 10 25) {
                return @{ Url = $u; Proc = $p; Name = "serveo"; Log = $out; Suffix = "?serveo-skip-browser-warning=true" }
            }
            Write-Host "  serveo tunnel did not answer - closing"
            try { if (-not $p.HasExited) { $p.Kill() } } catch { }
            return $null
        }
        Start-Sleep -Milliseconds 500
    }
    Write-Host "serveo produced no URL in 25 s" -ForegroundColor Yellow
    try { if (-not $p.HasExited) { $p.Kill() } } catch { }
    return $null
}

function Start-LhrTunnel {
    $ssh = Join-Path $env:WINDIR "System32\OpenSSH\ssh.exe"
    if (-not (Test-Path $ssh)) {
        Write-Host "ssh.exe not found - cannot use localhost.run" -ForegroundColor Yellow
        return $null
    }
    $key = Join-Path $workDir "lhr_key"
    if (-not (Test-Path $key)) {
        & (Join-Path $env:WINDIR "System32\OpenSSH\ssh-keygen.exe") -t ed25519 -f $key -N '""' -q -C "planttwin-share" | Out-Null
    }
    $out = Join-Path $workDir "lhr.out.log"
    $err = Join-Path $workDir "lhr.err.log"
    Remove-Item $out, $err -ErrorAction SilentlyContinue
    # `-- --output json` makes localhost.run emit one JSON event per line; the
    # first event carries the public address in "subject". The default text
    # mode switches to an alternate-screen TUI and prints no URL when stdout
    # is redirected to a file.
    $p = Start-Process -FilePath $ssh -ArgumentList @(
        "-i", $key,
        "-o", "IdentitiesOnly=yes",
        "-o", "StrictHostKeyChecking=no",
        "-o", "UserKnownHostsFile=NUL",
        "-o", "ServerAliveInterval=30",
        "-o", "ExitOnForwardFailure=yes",
        "-R", "80:127.0.0.1:$WebPort",
        "localhost.run", "--", "--output", "json"
    ) -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
    $deadline = (Get-Date).AddSeconds(25)
    while ((Get-Date) -lt $deadline) {
        if ($p.HasExited) {
            $tail = (Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 2) -join " | "
            Write-Host "localhost.run ssh exited: $tail" -ForegroundColor Yellow
            return $null
        }
        $raw = Get-Content $out -Raw -ErrorAction SilentlyContinue
        if ($raw -and ($raw -match '"subject"\s*:\s*"([a-z0-9.-]+\.(?:lhr\.life|localhost\.run))"')) {
            $u = "https://" + $Matches[1]
            Write-Host "  localhost.run tunnel $u - waiting for health..."
            if (Wait-TunnelVerified $u 15 25) {
                return @{ Url = $u; Proc = $p; Name = "localhost.run"; Log = $out }
            }
            Write-Host "  localhost.run tunnel did not answer - closing"
            try { if (-not $p.HasExited) { $p.Kill() } } catch { }
            return $null
        }
        Start-Sleep -Milliseconds 500
    }
    Write-Host "localhost.run produced no URL in 25 s" -ForegroundColor Yellow
    try { if (-not $p.HasExited) { $p.Kill() } } catch { }
    return $null
}

$tunnel = $null
if ($Provider -eq "auto" -or $Provider -eq "serveo") {
    Write-Host "== Opening a public tunnel (serveo.net)..."
    $tunnel = Start-ServeoTunnel
}
if (-not $tunnel -and ($Provider -eq "auto" -or $Provider -eq "cloudflared")) {
    Write-Host "== Opening a public tunnel (cloudflared quick tunnel)..."
    $tunnel = Start-CloudflaredTunnel
}
if (-not $tunnel -and ($Provider -eq "auto" -or $Provider -eq "lhr")) {
    Write-Host "== Opening a public tunnel (localhost.run fallback)..."
    $tunnel = Start-LhrTunnel
}
if (-not $tunnel) {
    Write-Host ""
    Write-Host "No tunnel could be opened. Retry in a minute, or try -Provider serveo / cloudflared / lhr." -ForegroundColor Red
    exit 1
}

$url = $tunnel.Url.TrimEnd("/")
$suffix = ""
if ($tunnel.ContainsKey("Suffix") -and $tunnel.Suffix) { $suffix = $tunnel.Suffix }
$openUrl = $url + "/" + $suffix
Write-Host ""
Write-Host "LIVE PROTOTYPE: $openUrl" -ForegroundColor Green
Write-Host "(provider: $($tunnel.Name); public health: $url/api/health)"

# ---------------------------------------------------------------------------
# 3. Write the URL into the repo docs and push (optional)
# ---------------------------------------------------------------------------
$stamp = (Get-Date).ToString("yyyy-MM-dd HH:mm")
$readme = Join-Path $scriptDir "README.md"
$md = "# Live prototype`n`n**Open the running prototype:** <$openUrl>`n`n| page | link |`n| --- | --- |`n| Dashboard | <$url/dashboard$suffix> |`n| 3D Process Simulator | <$url/simulator$suffix> |`n| 3D Plant (material replicas) | <$url/plant$suffix> |`n| Sensor health audit | <$url/sensor-health$suffix> |`n| Settings (accent colour) | <$url/settings$suffix> |`n| Landing page | <$url/landing$suffix> |`n| API docs (Swagger) | <$url/docs$suffix> |`n`nPublic via a $($tunnel.Name) tunnel from the operator's machine, last verified $stamp. The`nURL changes when the tunnel restarts - run ``share-public.ps1`` to issue a fresh one. The`napp and its SQLite database run locally (API :$ApiPort, web preview :$WebPort); the preview`nserver proxies ``/api/*`` so a single tunnel serves both.`n"
Set-Content -Path (Join-Path $scriptDir "LIVE_DEMO.md") -Value $md -Encoding UTF8

if (Test-Path $readme) {
    $text = Get-Content $readme -Raw
    $block = "<!-- LIVE-URL:START -->`n**Live prototype (public tunnel, verified $stamp):** <$openUrl>`n`nQuick links: [Dashboard]($url/dashboard$suffix) · [3D Simulator]($url/simulator$suffix) · [3D Plant]($url/plant$suffix) · [Sensor health]($url/sensor-health$suffix) · [Settings]($url/settings$suffix) · [API docs]($url/docs$suffix)`n`n*The tunnel is served from the operator's machine and changes URL when restarted - run ``share-public.ps1`` for a fresh link, or clone and run ``START.bat`` locally.*`n<!-- LIVE-URL:END -->"
    if ($text -match "(?s)<!-- LIVE-URL:START -->.*?<!-- LIVE-URL:END -->") {
        $text = [regex]::Replace($text, "(?s)<!-- LIVE-URL:START -->.*?<!-- LIVE-URL:END -->", { param($m) $block }, 1)
    } else {
        $marker = "## Run the prototype"
        if ($text.Contains($marker)) {
            $text = $text.Replace($marker, "## Live prototype`n`n$block`n`n$marker")
        } else {
            $text = $block + "`n`n" + $text
        }
    }
    Set-Content -Path $readme -Value $text -Encoding UTF8
    Write-Host "Updated README.md and LIVE_DEMO.md with the live URL."
}

if (-not $Token) {
    if ($env:GITHUB_TOKEN) { $Token = $env:GITHUB_TOKEN }
    elseif ($env:GH_TOKEN) { $Token = $env:GH_TOKEN }
}
if ($NoPush) {
    Write-Host "Push skipped (-NoPush)."
} elseif (-not $Token) {
    Write-Host "No GitHub token available - README/LIVE_DEMO were updated locally but not pushed. Set GITHUB_TOKEN or pass -Token <PAT>."
} else {
    $root = (& git -C $scriptDir rev-parse --show-toplevel 2>$null)
    if ($root) {
        $root = $root.Trim()
        $rootNorm = $root.Replace("/", "\").TrimEnd("\")
        $scriptNorm = $scriptDir.Replace("/", "\").TrimEnd("\")
        $isSub = ($rootNorm -ne $scriptNorm) -and (Test-Path (Join-Path $rootNorm "planttwin\.gitignore"))
        & git -C $rootNorm add -- planttwin/README.md planttwin/LIVE_DEMO.md 2>$null
        if ($isSub) { & git -C $rootNorm add -- planttwin/share-public.ps1 planttwin/apps/web/vite.config.ts 2>$null }
        else { & git -C $rootNorm add -- README.md LIVE_DEMO.md share-public.ps1 apps/web/vite.config.ts 2>$null }
        & git -C $rootNorm commit -m "docs(planttwin): live prototype link ($url)" 2>$null | Out-Null
        if ($isSub) {
            & git -C $rootNorm branch -D planttwin-release 2>$null | Out-Null
            & git -C $rootNorm subtree split --prefix=planttwin -b planttwin-release 2>$null | Out-Null
            $branch = "planttwin-release"
        } else {
            $branch = (& git -C $rootNorm rev-parse --abbrev-ref HEAD).Trim()
        }
        $pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$Token"))
        $pushUrl = "https://github.com/$Repo.git"
        Write-Host "== Pushing $branch -> main ($Repo)"
        $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
        & git -C $rootNorm -c credential.helper= -c "http.extraHeader=Authorization: basic $pair" push $pushUrl "${branch}:main" 2>&1 | Select-Object -Last 3
        $code = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($code -eq 0) { Write-Host "Pushed. Repo: https://github.com/$Repo" -ForegroundColor Green }
        else { Write-Host "Push failed (exit $code). The live URL still works locally: $url" -ForegroundColor Yellow }
    }
}

Write-Host ""
Write-Host "Keep this window open - the tunnel runs until you close it or press Ctrl+C."
try { $tunnel.Proc.WaitForExit() } catch { }
Write-Host "Tunnel closed. The public URL $url is no longer reachable."
