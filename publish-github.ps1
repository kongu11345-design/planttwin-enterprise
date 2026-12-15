# publish-github.ps1 - publish the PlantTwin Enterprise 3.0 prototype to GitHub.
#
# Publishes ONLY the PlantTwin project. When this script lives inside the larger
# workspace git repo, it first creates a standalone history with
#   git subtree split --prefix=planttwin -b planttwin-release
# so unrelated projects in the parent repo are never uploaded.
#
# Account: kongu11345@gmail.com (the GitHub login is resolved from the token via
# GET /user, so the username does not have to be guessed).
#
# Usage (from anywhere):
#   powershell -ExecutionPolicy Bypass -File planttwin\publish-github.ps1
#   powershell -ExecutionPolicy Bypass -File planttwin\publish-github.ps1 -RepoName planttwin-enterprise
#   powershell -ExecutionPolicy Bypass -File planttwin\publish-github.ps1 -Token ghp_xxx
#   powershell -ExecutionPolicy Bypass -File planttwin\publish-github.ps1 -RepoName planttwin-enterprise -Private
#
# Auth order:
#   1. -Token parameter
#   2. $env:GITHUB_TOKEN or $env:GH_TOKEN
#   3. Hidden prompt for a Personal Access Token (classic, scope "repo", or
#      fine-grained with Administration: Read+Write on the target repo)
#   4. Blank token -> Git Credential Manager browser sign-in. In that mode the
#      repository must already exist on GitHub (the script opens the new-repo
#      page and waits for Enter before pushing).

[CmdletBinding()]
param(
    [string]$RepoName = "planttwin-enterprise",
    [string]$Token = "",
    [switch]$Private,
    [switch]$SkipSplit
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version 2.0

function Fail([string]$msg) {
    Write-Host ""
    Write-Host "PUBLISH FAILED: $msg" -ForegroundColor Red
    exit 1
}

# Native commands (git) write progress to stderr; with ErrorActionPreference=Stop
# PowerShell 5.1 turns that into a terminating error. This helper captures git
# output and the real exit code without that trap.
function Invoke-GitCapture([string]$dir, [string[]]$gitArgs) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $out = & git -C $dir @gitArgs 2>&1 | ForEach-Object { "$_" }
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
    return @{ Code = $code; Out = @($out) }
}

$g = Get-Command git -ErrorAction SilentlyContinue
if (-not $g) { Fail "git is not on PATH." }

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootRes = Invoke-GitCapture $scriptDir @("rev-parse", "--show-toplevel")
if ($rootRes.Code -ne 0 -or -not $rootRes.Out) { Fail "This script must be run inside a git working tree." }
$root = ($rootRes.Out | Select-Object -First 1).Trim()
$rootNorm = $root.Replace("/", "\").TrimEnd("\")
$scriptDirNorm = $scriptDir.Replace("/", "\").TrimEnd("\")

# Is this the parent workspace repo (planttwin is a subfolder) or the standalone
# publish repo (planttwin files sit at the root)?
$isSubfolder = ($rootNorm -ne $scriptDirNorm) -and (Test-Path (Join-Path $rootNorm "planttwin\.gitignore"))

$branch = "planttwin-release"
if ($isSubfolder -and -not $SkipSplit) {
    Write-Host "== Building standalone PlantTwin history (git subtree split) =="
    $dirtyRes = Invoke-GitCapture $rootNorm @("status", "--porcelain", "--", "planttwin")
    if ($dirtyRes.Out.Count -gt 0) {
        Write-Host "WARNING: uncommitted PlantTwin changes are NOT included in the published history:" -ForegroundColor Yellow
        $dirtyRes.Out | ForEach-Object { Write-Host "  $_" }
    }
    Invoke-GitCapture $rootNorm @("branch", "-D", $branch) | Out-Null
    $split = Invoke-GitCapture $rootNorm @("subtree", "split", "--prefix=planttwin", "-b", $branch)
    if ($split.Code -ne 0) { Fail ("git subtree split failed: " + ($split.Out -join " | ")) }
    Write-Host "standalone branch $branch at $(($split.Out | Select-Object -Last 1).Trim())"
} elseif ($isSubfolder -and $SkipSplit) {
    $has = Invoke-GitCapture $rootNorm @("rev-parse", "--verify", $branch)
    if ($has.Code -ne 0) { Fail "branch $branch missing and -SkipSplit was set." }
} else {
    $cur = Invoke-GitCapture $rootNorm @("rev-parse", "--abbrev-ref", "HEAD")
    $branch = ($cur.Out | Select-Object -First 1).Trim()
    Write-Host "Standalone repository detected - publishing branch $branch"
}

# ---------------------------------------------------------------------------
# Token resolution
# ---------------------------------------------------------------------------
if (-not $Token) {
    if ($env:GITHUB_TOKEN) { $Token = $env:GITHUB_TOKEN }
    elseif ($env:GH_TOKEN) { $Token = $env:GH_TOKEN }
}
if (-not $Token) {
    Write-Host ""
    Write-Host "No token found in -Token, GITHUB_TOKEN or GH_TOKEN."
    Write-Host "Create a classic PAT (scope: repo) while signed in as kongu11345@gmail.com:"
    Write-Host "  https://github.com/settings/tokens/new?scopes=repo&description=planttwin-publish"
    $sec = Read-Host "Paste PAT now (input hidden). Leave blank to use Git Credential Manager browser sign-in" -AsSecureString
    if ($sec -and $sec.Length -gt 0) {
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
        try { $Token = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
        $Token = $Token.Trim()
    }
}

# ---------------------------------------------------------------------------
# Path A - token: create repo through the API, push with an auth header so the
# token is never written to .git/config.
# ---------------------------------------------------------------------------
if ($Token) {
    $headers = @{
        Authorization          = "token $Token"
        "User-Agent"           = "planttwin-publish"
        Accept                 = "application/vnd.github+json"
        "X-GitHub-Api-Version" = "2022-11-28"
    }
    try {
        $me = Invoke-RestMethod -Uri "https://api.github.com/user" -Headers $headers -Method Get -TimeoutSec 30
    } catch {
        Fail "GitHub rejected the token (GET /user): $($_.Exception.Message)"
    }
    $login = $me.login
    Write-Host "Authenticated as GitHub user: $login"

    $repoExists = $true
    try {
        Invoke-RestMethod -Uri "https://api.github.com/repos/$login/$RepoName" -Headers $headers -Method Get -TimeoutSec 30 | Out-Null
    } catch {
        $repoExists = $false
    }
    if (-not $repoExists) {
        $body = @{
            name        = $RepoName
            description = "PlantTwin Enterprise - P&ID Intelligence 3.0 (Infriqa hackathon prototype)"
            private     = [bool]$Private
            has_issues  = $true
            auto_init   = $false
        } | ConvertTo-Json
        try {
            Invoke-RestMethod -Uri "https://api.github.com/user/repos" -Headers $headers -Method Post `
                -Body $body -ContentType "application/json" -TimeoutSec 30 | Out-Null
        } catch {
            Fail "Could not create repository $login/$RepoName : $($_.Exception.Message)"
        }
        Write-Host "Created repository $login/$RepoName"
    } else {
        Write-Host "Repository $login/$RepoName already exists - pushing to main"
    }

    $pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$Token"))
    $url = "https://github.com/$login/$RepoName.git"
    Write-Host "== Pushing $branch -> main =="
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & git -C $rootNorm -c credential.helper= -c "http.extraHeader=Authorization: basic $pair" push $url "${branch}:main"
        $pushCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
    if ($pushCode -ne 0) { Fail "git push failed. Does the token have 'repo' (or Contents: write + Administration: write) permission?" }

    $remRes = Invoke-GitCapture $rootNorm @("remote")
    if ($remRes.Out -notcontains "origin") {
        Invoke-GitCapture $rootNorm @("remote", "add", "origin", $url) | Out-Null
        Write-Host "Added remote 'origin' -> https://github.com/$login/$RepoName.git"
    } else {
        $curRes = Invoke-GitCapture $rootNorm @("remote", "get-url", "origin")
        $curUrl = ($curRes.Out | Select-Object -First 1)
        if ($curUrl -and ($curUrl -notmatch [regex]::Escape("$login/$RepoName"))) {
            Write-Host "NOTE: existing remote 'origin' points at $curUrl (left unchanged)." -ForegroundColor Yellow
        }
    }

    Write-Host ""
    Write-Host "PUBLISHED: https://github.com/$login/$RepoName" -ForegroundColor Green
    exit 0
}

# ---------------------------------------------------------------------------
# Path B - Git Credential Manager browser sign-in (interactive desktop session)
# ---------------------------------------------------------------------------
$defaultLogin = "kongu11345"
$login = Read-Host "GitHub username [$defaultLogin]"
if (-not $login) { $login = $defaultLogin }

$repoExists = $false
try {
    Invoke-RestMethod -Uri "https://api.github.com/repos/$login/$RepoName" -Headers @{ "User-Agent" = "planttwin-publish" } -Method Get -TimeoutSec 20 | Out-Null
    $repoExists = $true
} catch {
    $repoExists = $false
}
if (-not $repoExists) {
    Write-Host ""
    Write-Host "Repository $login/$RepoName does not exist yet."
    Write-Host "Open the page below while signed in as kongu11345@gmail.com, create the EMPTY repo (no README), then press Enter:"
    Write-Host "  https://github.com/new?name=$RepoName"
    try { Start-Process "https://github.com/new?name=$RepoName" } catch { }
    Read-Host "Press Enter once the repository exists" | Out-Null
}

$url = "https://github.com/$login/$RepoName.git"
$remRes = Invoke-GitCapture $rootNorm @("remote")
if ($remRes.Out -notcontains "origin") {
    Invoke-GitCapture $rootNorm @("remote", "add", "origin", $url) | Out-Null
    Write-Host "Added remote 'origin' -> $url"
}

Write-Host ""
Write-Host "Git Credential Manager will now ask you to sign in (browser window)."
Write-Host "Sign in with kongu11345@gmail.com and approve access for Git."
Write-Host "== Pushing $branch -> main =="
$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
    & git -C $rootNorm push -u origin "${branch}:main"
    $pushCode = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $prev
}
if ($pushCode -ne 0) {
    Fail "git push failed. Sign in through the browser prompt, or re-run with -Token <PAT>."
}

Write-Host ""
Write-Host "PUBLISHED: https://github.com/$login/$RepoName" -ForegroundColor Green
