# keep-live.ps1 - resident watchdog for the PlantTwin public prototype.
#
# Run this in the background (or via the "PlantTwin Keep Live" Scheduled Task).
# Every 15 s it checks, and restarts whatever is dead:
#
#   1. FastAPI  on 127.0.0.1:8000   (uvicorn app.main:app)
#   2. Preview  on 127.0.0.1:4173   (vite preview; serves the SPA and proxies /api/* to 8000)
#   3. Tunnel    cloudflare quick tunnel (serveo fallback) -> 127.0.0.1:4173
#                (verified from the public side: GET <tunnel>/api/health must return status ok)
#   4. MongoDB   local mongod on 127.0.0.1:27017 when the binary is present under
#                %LOCALAPPDATA%\planttwin-live\mongodb (Compass + API sidecar)
#
# When the tunnel comes up with a new URL, the Live prototype block in README.md and
# LIVE_DEMO.md is rewritten, committed and pushed to GitHub, so the published links follow
# the live URL. The GitHub token is read from (never committed to the repo):
#
#   %LOCALAPPDATA%\planttwin-live\config.json   ->  { "githubToken": "ghp_...", "branch": "main" }
#
# State and logs live in %LOCALAPPDATA%\planttwin-live\  (state.json, keep-live.log).
# One instance only (named mutex).

$ErrorActionPreference = "Continue"
$Root     = Split-Path -Parent $MyInvocation.MyCommand.Path
$LiveDir  = Join-Path $env:LOCALAPPDATA "planttwin-live"
$LogFile  = Join-Path $LiveDir "keep-live.log"
$StateFile= Join-Path $LiveDir "state.json"
$ConfigFile = Join-Path $LiveDir "config.json"
$ApiPort  = 8000
$WebPort  = 4173
$Python   = "C:\Python315\python.exe"
$Node     = "C:\Program Files\nodejs\node.exe"
$Ssh      = Join-Path $env:WINDIR "System32\OpenSSH\ssh.exe"
$SshKey   = Join-Path $env:USERPROFILE ".ssh\planttwin_serveo"
$Cloudflared = Join-Path $LiveDir "cloudflared.exe"
$Mongod      = Join-Path $LiveDir "mongodb\mongodb-win32-x86_64-windows-8.0.40\bin\mongod.exe"
$MongoData   = Join-Path $LiveDir "mongodb-data"
$MongoLog    = Join-Path $LiveDir "mongod.log"
$MongoPort   = 27017
$MarkerStart = "<!-- LIVE-URL:START -->"
$MarkerEnd   = "<!-- LIVE-URL:END -->"

New-Item -ItemType Directory -Force -Path $LiveDir | Out-Null

function Log([string]$msg) {
    $line = "{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    # keep the log under ~4000 lines
    $n = (Get-Content $LogFile -ErrorAction SilentlyContinue | Measure-Object -Line).Lines
    if ($n -gt 4000) { Get-Content $LogFile | Select-Object -Last 2000 | Set-Content $LogFile -Encoding UTF8 }
}

$mutex = New-Object System.Threading.Mutex($false, "Local\PlantTwinKeepLive")
# The task scheduler re-fires this script every 2 minutes as a supervisor; a
# second instance while the first is alive just exits silently.
if (-not $mutex.WaitOne(0)) { exit 0 }

function Test-Health([string]$url, [int]$timeoutSec = 6) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $timeoutSec
        return ($r.StatusCode -eq 200 -and $r.Content -match '"status"\s*:\s*"ok"')
    } catch { return $false }
}

function Test-Web([int]$timeoutSec = 6) {
    # the preview server itself: GET / must return the SPA shell. Tested independently of
    # the API so a slow API start does not also restart the (healthy) preview.
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$WebPort/" -UseBasicParsing -TimeoutSec $timeoutSec
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

function Get-ListenerPid([int]$port) {
    try {
        $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -First 1
        if ($c) { return [int]$c.OwningProcess }
    } catch { }
    return $null
}

function Stop-PortOwner([int]$port) {
    $procId = Get-ListenerPid $port
    if ($procId -and $procId -ne $PID) {
        try { Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue; Log "killed stale listener on ${port} pid=$procId" } catch { }
        Start-Sleep -Milliseconds 500
    }
}

function Start-Api {
    Stop-PortOwner $ApiPort
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $out = Join-Path $LiveDir "api-$stamp.out.log"
    $err = Join-Path $LiveDir "api-$stamp.err.log"
    $env:DATABASE_URL = "sqlite:///./data/planttwin.db"
    Log "starting API on $ApiPort"
    # --timeout-keep-alive 65 keeps idle sockets through the preview proxy
    # above Node's keep-alive window instead of uvicorn closing them at 5 s.
    $p = Start-Process -FilePath $Python -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$ApiPort", "--timeout-keep-alive", "65") `
        -WorkingDirectory (Join-Path $Root "apps\api") -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Milliseconds 1500
        if ($p.HasExited) { Log "API exited early (code $($p.ExitCode)) - see $err"; break }
        if (Test-Health "http://127.0.0.1:$ApiPort/api/health") { Log "API up pid=$($p.Id)"; return $true }
    }
    Log "API did not become healthy"
    return $false
}

function Start-Web {
    Stop-PortOwner $WebPort
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $out = Join-Path $LiveDir "web-$stamp.out.log"
    $err = Join-Path $LiveDir "web-$stamp.err.log"
    Log "starting web preview on $WebPort"
    $p = Start-Process -FilePath $Node -ArgumentList @("node_modules\vite\bin\vite.js", "preview", "--port", "$WebPort", "--host", "127.0.0.1") `
        -WorkingDirectory (Join-Path $Root "apps\web") -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 1500
        if ($p.HasExited) { Log "web preview exited early (code $($p.ExitCode)) - see $err"; break }
        if (Test-Web) { Log "web preview up pid=$($p.Id)"; return $true }
    }
    Log "web preview did not become healthy"
    return $false
}

function Test-Mongo([int]$timeoutMs = 800) {
    try {
        $c = New-Object System.Net.Sockets.TcpClient
        $iar = $c.BeginConnect("127.0.0.1", $MongoPort, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne($timeoutMs, $false)
        if ($ok -and $c.Connected) { $c.EndConnect($iar); $c.Close(); return $true }
        $c.Close()
        return $false
    } catch { return $false }
}

function Start-Mongo {
    # Local user-mode MongoDB (no admin / no service) used by Compass and the API
    # sidecar. The API talks to 127.0.0.1:27017 when MONGODB_URI is set in
    # apps/api/.env; Compass "infra" uses the same address.
    if (-not (Test-Path $Mongod)) { return $false }
    New-Item -ItemType Directory -Force -Path $MongoData | Out-Null
    Log "starting local MongoDB on 127.0.0.1:$MongoPort"
    $p = Start-Process -FilePath $Mongod -ArgumentList @("--dbpath", $MongoData, "--bind_ip", "127.0.0.1", "--port", "$MongoPort", "--logpath", $MongoLog, "--logappend") -PassThru -WindowStyle Hidden
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 750
        if ($p.HasExited) { Log "mongod exited early (code $($p.ExitCode)) - see $MongoLog"; return $false }
        if (Test-Mongo) { Log "MongoDB up pid=$($p.Id)"; return $true }
    }
    Log "MongoDB did not open port $MongoPort"
    return $false
}

function Stop-TrackedTunnel {
    param($state)
    if ($state -and $state.tunnelPid) {
        $tp = [int]$state.tunnelPid
        if (Get-Process -Id $tp -ErrorAction SilentlyContinue) {
            try { Stop-Process -Id $tp -Force -ErrorAction SilentlyContinue; Log "killed tunnel pid=$tp" } catch { }
        }
        $state.tunnelPid = $null
    }
}

function Stop-AllCloudflared {
    # Only our own binary - never touch an unrelated cloudflared install.
    Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.ExecutablePath -and ($_.ExecutablePath -ieq $Cloudflared) } |
        ForEach-Object {
            try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Log "killed stale cloudflared pid=$($_.ProcessId)" } catch { }
        }
}

function Start-CloudflareTunnel {
    if (-not (Test-Path $Cloudflared)) { Log "cloudflared.exe not found at $Cloudflared"; return $null }
    # A previous attempt or an orphan may still hold the log files open; clear it
    # before launching so the new attempt owns its own pair of logs.
    Stop-AllCloudflared
    Start-Sleep -Milliseconds 400
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $out = Join-Path $LiveDir "cloudflared-$stamp.out.log"
    $err = Join-Path $LiveDir "cloudflared-$stamp.err.log"
    # Keep only the last 10 attempts' logs.
    Get-ChildItem -Path $LiveDir -Filter "cloudflared-*.log" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 | Remove-Item -Force -ErrorAction SilentlyContinue
    Log "opening cloudflare quick tunnel -> 127.0.0.1:$WebPort"
    $p = Start-Process -FilePath $Cloudflared -ArgumentList @("tunnel", "--url", "http://127.0.0.1:$WebPort", "--no-autoupdate", "--protocol", "http2") `
        -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
    $url = $null
    for ($i = 0; $i -lt 120; $i++) {
        Start-Sleep -Milliseconds 500
        if ($p.HasExited) {
            $tail = (Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 1)
            Log "cloudflared exited: $tail"
            return $null
        }
        $raw = (Get-Content $out -Raw -ErrorAction SilentlyContinue) + "`n" + (Get-Content $err -Raw -ErrorAction SilentlyContinue)
        if ($raw -match "https://[a-z0-9-]+\.trycloudflare\.com") { $url = $Matches[0]; break }
    }
    if (-not $url) {
        Log "cloudflared produced no URL in 60 s"
        try { if (-not $p.HasExited) { $p.Kill() } } catch { }
        return $null
    }
    # Fresh quick-tunnel hostnames can take 30-60 s to appear in the local
    # resolver; poll up to 120 s so a slow first lookup never discards a good tunnel.
    for ($i = 0; $i -lt 60; $i++) {
        $body = & curl.exe -s -m 10 "$url/api/health" 2>$null
        if ($body -match '"status"\s*:\s*"ok"') {
            Log "tunnel verified $url pid=$($p.Id) (cloudflare)"
            return @{ Url = $url; Pid = $p.Id; Kind = "cloudflare" }
        }
        if ($p.HasExited) { Log "cloudflared exited during verification"; return $null }
        Start-Sleep -Seconds 2
    }
    Log "cloudflare tunnel $url did not pass /api/health - closing"
    try { if (-not $p.HasExited) { $p.Kill() } } catch { }
    return $null
}

function Start-Tunnel {
    # Cloudflare quick tunnels hold a route far longer than Serveo's free relay
    # and never show a browser interstitial. Serveo stays as the fallback for a
    # machine where the cloudflared binary is missing.
    $t = Start-CloudflareTunnel
    if ($t) { return $t }
    Log "cloudflare tunnel unavailable - falling back to serveo"
    return Start-ServeoTunnel
}

function Start-ServeoTunnel {
    if (-not (Test-Path $Ssh)) { Log "ssh.exe not found at $Ssh"; return $null }
    $out = Join-Path $LiveDir "serveo.out.log"
    $err = Join-Path $LiveDir "serveo.err.log"
    Set-Content -Path $out -Value "" -Encoding ASCII
    Set-Content -Path $err -Value "" -Encoding ASCII
    $a = @("-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=NUL",
           "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=2",
           "-o", "ConnectTimeout=10", "-o", "ExitOnForwardFailure=yes")
    if (Test-Path $SshKey) { $a += @("-i", $SshKey) }
    $a += @("-R", "80:127.0.0.1:$WebPort", "serveo.net")
    Log "opening serveo tunnel -> 127.0.0.1:$WebPort"
    $p = Start-Process -FilePath $Ssh -ArgumentList $a -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
    $url = $null
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        if ($p.HasExited) {
            $tail = (Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 1)
            Log "serveo ssh exited: $tail"
            return $null
        }
        $raw = Get-Content $out -Raw -ErrorAction SilentlyContinue
        if ($raw -and ($raw -match "https://[a-z0-9.-]+\.serveousercontent\.com")) { $url = $Matches[0]; break }
    }
    if (-not $url) {
        Log "serveo produced no URL in 20 s"
        try { if (-not $p.HasExited) { $p.Kill() } } catch { }
        return $null
    }
    # verify from the public side: API health must answer through the tunnel
    for ($i = 0; $i -lt 12; $i++) {
        $body = & curl.exe -s -m 20 -H "Accept: */*" "$url/api/health" 2>$null
        if ($body -match '"status"\s*:\s*"ok"') {
            Log "tunnel verified $url pid=$($p.Id) (serveo)"
            return @{ Url = $url; Pid = $p.Id; Kind = "serveo" }
        }
        Start-Sleep -Seconds 2
    }
    Log "serveo tunnel $url did not pass /api/health - closing"
    try { if (-not $p.HasExited) { $p.Kill() } } catch { }
    return $null
}

function Save-State($state) {
    try { $state | ConvertTo-Json | Set-Content -Path $StateFile -Encoding UTF8 } catch { }
}

function Update-LiveFiles([string]$url, [string]$kind) {
    $suffix = ""
    if ($kind -eq "serveo") { $suffix = "?serveo-skip-browser-warning=true" }
    $tunnelName = "Cloudflare"
    if ($kind -eq "serveo") { $tunnelName = "Serveo" }
    $stamp = Get-Date -Format "yyyy-MM-dd HH:mm"
    $pages = "https://kongu11345-design.github.io/planttwin-enterprise"
    $readme = Join-Path $Root "README.md"
    if (Test-Path $readme) {
        $text = Get-Content $readme -Raw -Encoding UTF8
        $block = @"
$MarkerStart
**Permanent live demo (opens independently, no tunnel required):** <$pages/>

**Full live backend via the current tunnel:** <$url/$suffix>

Quick links: [Dashboard]($pages/dashboard/) | [Live data]($pages/live-data/) | [3D Simulator]($pages/simulator/) | [3D Plant]($pages/plant/) | [Sensor health]($pages/sensor-health/) | [Settings]($pages/settings/) | [Live backend dashboard]($url/dashboard$suffix) | [API docs]($url/docs$suffix)

*The GitHub Pages demo is a static build with a browser-side 1 Hz telemetry engine and bundled API fixtures: it opens and keeps ticking on its own, and connects to the live FastAPI backend automatically whenever the tunnel below is reachable. The $tunnelName quick tunnel runs the full FastAPI + SQLite stack from the operator's workstation, verified $stamp; a watchdog (`keep-live.ps1`) restarts the API, web preview and tunnel if any of them stop, and rewrites this block + `gh-pages` `api-base.json` when the tunnel URL changes. The free $tunnelName quick-tunnel hostname rotates on restart; if the tunnel link is stale, use the permanent demo or open the repo README.*
$MarkerEnd
"@
        $block = $block -replace "`r`n", "`n"
        if ($text -match [regex]::Escape($MarkerStart) -and $text -match [regex]::Escape($MarkerEnd)) {
            $pattern = "(?s)" + [regex]::Escape($MarkerStart) + ".*?" + [regex]::Escape($MarkerEnd)
            $text = [regex]::Replace($text, $pattern, [System.Text.RegularExpressions.MatchEvaluator] { param($m) $block })
        } else {
            $text = $text + "`n`n" + $block + "`n"
        }
        Set-Content -Path $readme -Value $text -Encoding UTF8 -NoNewline
    }
    $serveoNote = ""
    if ($kind -eq "serveo") {
        $serveoNote = "- The Serveo free tunnel shows a browser warning page unless the bypass cookie is set. Every tunnel link above carries ?serveo-skip-browser-warning=true, which sets the cookie and redirects to the clean page. If you land on Serveo Browser Warning, click Continue to Site.`n"
    }
    $md = @"
# Live prototype

**Permanent live demo (GitHub Pages, opens independently, no tunnel required):** <$pages/>

**Full live backend via the current tunnel:** <$url/$suffix>

| page | permanent demo | live backend (current tunnel) |
| --- | --- | --- |
| Dashboard | <$pages/dashboard/> | <$url/dashboard$suffix> |
| Live data (all 34 instruments, 1 Hz) | <$pages/live-data/> | <$url/live-data$suffix> |
| 3D Process Simulator | <$pages/simulator/> | <$url/simulator$suffix> |
| 3D Plant (material replicas) | <$pages/plant/> | <$url/plant$suffix> |
| Sensor health audit | <$pages/sensor-health/> | <$url/sensor-health$suffix> |
| Settings (accent colour) | <$pages/settings/> | <$url/settings$suffix> |
| Landing page | <$pages/landing/> | <$url/landing$suffix> |
| API docs (Swagger) | - | <$url/docs$suffix> |

The GitHub Pages demo is a static build with a browser-side 1 Hz telemetry engine and bundled
API fixtures. It opens and keeps ticking with no backend attached, and connects to the live
FastAPI backend automatically whenever the tunnel below is reachable (it reads the current
tunnel URL from `gh-pages` `api-base.json`, which the watchdog updates on every rotation).

The full live backend is public via a $tunnelName quick tunnel from the operator's machine, last
verified $stamp. A resident watchdog (``keep-live.ps1``) restarts the API, the web preview and
the tunnel if any of them stop, and rewrites this file + the README block + ``gh-pages``
``api-base.json`` when the tunnel URL changes. The URL rotates when the tunnel restarts - check
the README for the current one.

Notes:

$serveoNote- The tunnel routes to the Vite preview server on port 4173, which proxies ``/api/*`` to the
  FastAPI process on port 8000 (``preview.proxy`` in ``apps/web/vite.config.ts``), so the UI
  and the API share one origin.
- The permanent demo is served from the ``gh-pages`` branch of
  ``kongu11345-design/planttwin-enterprise``, built with ``npm run build:static`` in
  ``apps/web`` (base ``/planttwin-enterprise/``, deep links via ``404.html`` and the 29
  published SPA route directories).
- Everything in the app is simulated data seeded on first start; do not enter real secrets on
  the public demo instance.
"@
    $md = $md -replace "`r`n", "`n"
    Set-Content -Path (Join-Path $Root "LIVE_DEMO.md") -Value $md -Encoding UTF8
}

function Update-PagesApiBase([string]$url) {
    # Keep the gh-pages static demo pointed at the current tunnel backend so it
    # uses the real FastAPI stack whenever the tunnel is reachable and falls
    # back to its in-browser engine when it is not.
    try {
        $cfg = $null
        if (Test-Path $ConfigFile) { try { $cfg = Get-Content $ConfigFile -Raw | ConvertFrom-Json } catch { } }
        $token = $null
        if ($cfg -and $cfg.githubToken) { $token = [string]$cfg.githubToken }
        if (-not $token -and $env:GITHUB_TOKEN) { $token = $env:GITHUB_TOKEN }
        if (-not $token) { return }
        $headers = @{ Authorization = "Bearer $token"; "User-Agent" = "planttwin-keep-live"; Accept = "application/vnd.github+json" }
        $apiBase = "https://api.github.com/repos/kongu11345-design/planttwin-enterprise/contents/api-base.json"
        $sha = $null
        try { $cur = Invoke-RestMethod -Uri "${apiBase}?ref=gh-pages" -Headers $headers -TimeoutSec 20; $sha = $cur.sha } catch { }
        $json = @{ url = $url } | ConvertTo-Json -Compress
        $body = @{
            message = "chore: point demo backend at current tunnel $url"
            content = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json + "`n"))
            branch  = "gh-pages"
        }
        if ($sha) { $body.sha = $sha }
        $payload = $body | ConvertTo-Json -Depth 4
        Invoke-RestMethod -Uri $apiBase -Method Put -Headers $headers -ContentType "application/json" -Body $payload -TimeoutSec 25 | Out-Null
        Log "updated gh-pages api-base.json -> $url"
    } catch { Log "api-base update failed: $($_.Exception.Message)" }
}

function Publish-Url([string]$url, [string]$kind) {
    try {
        Update-LiveFiles $url $kind
    } catch { Log "update files failed: $($_.Exception.Message)"; return }
    try { Update-PagesApiBase $url } catch { Log "pages api-base update failed: $($_.Exception.Message)" }
    $cfg = $null
    if (Test-Path $ConfigFile) { try { $cfg = Get-Content $ConfigFile -Raw | ConvertFrom-Json } catch { } }
    $token = $null
    if ($cfg -and $cfg.githubToken) { $token = [string]$cfg.githubToken }
    if (-not $token -and $env:GITHUB_TOKEN) { $token = $env:GITHUB_TOKEN }
    $branch = "main"
    if ($cfg -and $cfg.branch) { $branch = [string]$cfg.branch }

    # commit on the workspace branch
    Push-Location (Split-Path -Parent $Root)
    try {
        & git add "planttwin/README.md" "planttwin/LIVE_DEMO.md" 2>$null | Out-Null
        $status = (& git status --porcelain -- "planttwin/README.md" "planttwin/LIVE_DEMO.md" 2>$null | Out-String).Trim()
        if ($status) {
            $msg = "chore(planttwin): live tunnel url -> $url"
            & git commit -m $msg -- "planttwin/README.md" "planttwin/LIVE_DEMO.md" 2>&1 | Out-Null
            Log "committed README/LIVE_DEMO for $url"
        }
        if ($token) {
            & git branch -D planttwin-release 2>$null | Out-Null
            $split = (& git subtree split --prefix=planttwin -b planttwin-release 2>&1 | Select-Object -Last 1)
            if ($LASTEXITCODE -ne 0) { Log "subtree split failed: $split"; return }
            $pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$token"))
            $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
            $pushOut = (& git -c credential.helper= -c "http.extraHeader=Authorization: basic $pair" push origin "planttwin-release:$branch" 2>&1 | Out-String)
            $code = $LASTEXITCODE
            $ErrorActionPreference = $prev
            if ($code -eq 0) { Log "pushed $branch ($($split.ToString().Substring(0, [Math]::Min(7, $split.ToString().Length))))" }
            else { Log "push failed: $(($pushOut -split "`n" | Select-Object -Last 2) -join ' | ')" }
        } else {
            Log "no github token configured - files updated locally only"
        }
    } finally { Pop-Location }
}

# ---- main loop -------------------------------------------------------------------------

$state = @{ tunnelPid = $null; tunnelUrl = $null; publishedUrl = $null; tunnelKind = "cloudflare" }
if (Test-Path $StateFile) {
    try { $s = Get-Content $StateFile -Raw | ConvertFrom-Json; $state.tunnelPid = $s.tunnelPid; $state.tunnelUrl = $s.tunnelUrl; $state.publishedUrl = $s.publishedUrl; if ($s.tunnelKind) { $state.tunnelKind = $s.tunnelKind } } catch { }
}

function Test-TrackedTunnelAlive($st) {
    if (-not $st.tunnelPid) { return $false }
    return [bool](Get-Process -Id ([int]$st.tunnelPid) -ErrorAction SilentlyContinue)
}

function Try-AdoptCloudflare($st) {
    # A watchdog that was killed mid-start can leave a healthy cloudflared behind.
    # Adopt it (URL is in its own log) instead of tearing down a working tunnel.
    $procs = @(Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.ExecutablePath -and ($_.ExecutablePath -ieq $Cloudflared) } |
        Sort-Object CreationDate -Descending)
    if (-not $procs.Count) { return $null }
    $logs = @(Get-ChildItem -Path $LiveDir -Filter "cloudflared-*.err.log" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 3)
    foreach ($log in $logs) {
        $raw = Get-Content $log.FullName -Raw -ErrorAction SilentlyContinue
        if ($raw -and ($raw -match "https://[a-z0-9-]+\.trycloudflare\.com")) {
            $url = $Matches[0]
            $body = & curl.exe -s -m 12 "$url/api/health" 2>$null
            if ($body -match '"status"\s*:\s*"ok"') {
                $procId = [int]$procs[0].ProcessId
                Log "adopted running cloudflared pid=$procId $url"
                return @{ Url = $url; Pid = $procId; Kind = "cloudflare" }
            }
        }
    }
    return $null
}

Log "watchdog started (pid=$PID, root=$Root)"
if (-not (Test-TrackedTunnelAlive $state)) {
    $ad = Try-AdoptCloudflare $state
    if ($ad) {
        $state.tunnelUrl = $ad.Url
        $state.tunnelPid = $ad.Pid
        $state.tunnelKind = $ad.Kind
        Save-State $state
        if ($state.publishedUrl -ne $ad.Url) {
            Publish-Url $ad.Url $ad.Kind
            $state.publishedUrl = $ad.Url
            Save-State $state
        }
    }
}

# Ask Windows to stay out of idle sleep while the watchdog runs (ES_CONTINUOUS | ES_SYSTEM_REQUIRED).
# Display may still turn off. Does not override a manual Sleep or a closed laptop lid.
try {
    if (-not ("PtkKeepAwake" -as [type])) {
        Add-Type -Namespace "" -Name "PtkKeepAwake" -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
    }
} catch { Log "keep-awake helper failed to load: $($_.Exception.Message)" }

$tunnelFails = 0
$apiFails = 0
$webFails = 0

while ($true) {
    try {
        try { if ("PtkKeepAwake" -as [type]) { [void][PtkKeepAwake]::SetThreadExecutionState(0x80000001) } } catch { }
        # A single slow probe must not kill a healthy process: the API can be
        # busy for a few seconds under load (report build, Atlas spike, several
        # tabs polling). Require 3 consecutive local failures (~30-45 s) before
        # restarting; one success resets the count. Before this, one 6 s probe
        # miss killed a serving API and the tunnel showed a 502 for ~1 min.
        if (Test-Health "http://127.0.0.1:$ApiPort/api/health") {
            $apiFails = 0
        } else {
            $apiFails++
            Log "API health check failed ($apiFails/3)"
            if ($apiFails -ge 3) { Start-Api | Out-Null; $apiFails = 0 }
        }
        if (Test-Web) {
            $webFails = 0
        } else {
            $webFails++
            Log "web preview health check failed ($webFails/3)"
            if ($webFails -ge 3) { Start-Web | Out-Null; $webFails = 0 }
        }
        if ((Test-Path $Mongod) -and -not (Test-Mongo)) { Start-Mongo | Out-Null }

        # Tunnel health. The free tunnel drops to ~15 KB/s while a browser downloads the
        # bundle, so one slow answer is NOT a dead tunnel: require 3 consecutive failed
        # public health checks (or a dead ssh process) before rotating the URL.
        $tunnelAlive = $false
        if ($state.tunnelUrl -and $state.tunnelPid -and (Get-Process -Id ([int]$state.tunnelPid) -ErrorAction SilentlyContinue)) { $tunnelAlive = $true }
        $tunnelOk = $false
        if ($tunnelAlive) {
            $body = & curl.exe -s -m 30 -H "Accept: */*" "$($state.tunnelUrl)/api/health" 2>$null
            if ($body -match '"status"\s*:\s*"ok"') { $tunnelOk = $true }
        }
        if ($tunnelOk) {
            if ($tunnelFails -gt 0) { Log "tunnel healthy again" }
            $tunnelFails = 0
        } else {
            if (-not $tunnelAlive) {
                Log "tunnel process $($state.tunnelPid) is gone - restarting"
                $tunnelFails = 3
            } else {
                $tunnelFails++
                Log "tunnel public health check failed ($tunnelFails/3)"
            }
            if ($tunnelFails -ge 3) {
                Log "tunnel $($state.tunnelUrl) unhealthy - restarting"
                Stop-TrackedTunnel $state
                $t = Start-Tunnel
                if ($t) {
                    $state.tunnelUrl = $t.Url
                    $state.tunnelPid = $t.Pid
                    $state.tunnelKind = $t.Kind
                    Save-State $state
                    if ($state.publishedUrl -ne $t.Url) {
                        Publish-Url $t.Url $t.Kind
                        $state.publishedUrl = $t.Url
                    }
                    Save-State $state
                } else {
                    Start-Sleep -Seconds 10
                }
                $tunnelFails = 0
            }
        }
    } catch {
        Log "loop error: $($_.Exception.Message)"
    }
    Start-Sleep -Seconds 15
}
