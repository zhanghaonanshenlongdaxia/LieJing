# 把游戏代码推到已建好的 GitHub 仓库，并验证热更新 raw 链接
#
# 用法（不要把 token 贴在聊天里）：
#   设置环境变量 GITHUB_TOKEN（GitHub classic PAT，勾选 repo 权限），然后运行本脚本
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'

$root       = 'D:\WebGames\WILDLANDS'
$api        = 'https://api.github.com'
$repoName   = 'LieJing'
$cfgPath    = 'taptap_assets/config.json'
$resultFile = Join-Path $root '_mh_tools\_gh_setup_result.json'

$result = [ordered]@{ ok = $false; login = ''; repo = ''; rawUrl = ''; rawReachable = $false; rawMatches = $false; pushed = $false; steps = @(); errors = @() }
function Step($m) { $result.steps += $m; Write-Output ('· ' + $m) }
function Fail($m) { $result.errors += $m; Write-Output ('✗ ' + $m) }

if (-not $env:GITHUB_TOKEN) { throw '缺少环境变量 GITHUB_TOKEN' }
if (-not (Test-Path $root)) { throw "找不到工作目录 $root" }

# ---------------------------------------------------------------- GitHub API
function Invoke-GhApi {
  param([string]$Path, [string]$Method = 'GET', [string]$Body = '')
  $curlArgs = @(
    '-sS', '-X', $Method, ($api + $Path),
    '-H', 'Accept: application/vnd.github+json',
    '-H', 'X-GitHub-Api-Version: 2022-11-28'
  )
  $dataFile = $null
  $outFile  = [System.IO.Path]::GetTempFileName()
  $hdrFile  = [System.IO.Path]::GetTempFileName()
  try {
    if ($Body) {
      $dataFile = [System.IO.Path]::GetTempFileName()
      [System.IO.File]::WriteAllText($dataFile, $Body, (New-Object Text.UTF8Encoding($false)))
      $curlArgs += @('--data-binary', ('@' + $dataFile))
    }
    # token 不进 argv：写进临时 header 文件，curl 用 --header @file 读
    [System.IO.File]::WriteAllText($hdrFile, ('Authorization: Bearer ' + $env:GITHUB_TOKEN), (New-Object Text.UTF8Encoding($false)))
    $code = & curl.exe @curlArgs --header ('@' + $hdrFile) --output $outFile --write-out '%{http_code}'
    $code = (($code | Select-Object -Last 1) | Out-String).Trim()
    $text = [System.IO.File]::ReadAllText($outFile)
    $json = $null
    try { $json = $text | ConvertFrom-Json } catch { $json = $null }
    return [ordered]@{ code = $code; text = $text; json = $json }
  } finally {
    foreach ($f in @($dataFile, $outFile, $hdrFile)) {
      if ($f -and (Test-Path $f)) { try { [System.IO.File]::Delete($f) } catch { } }
    }
  }
}

# ---------------------------------------------------------------- 1. 身份 + 仓库
$me = Invoke-GhApi '/user'
if ($me.code -ne '200') { throw "GitHub 鉴权失败（HTTP $($me.code)）：$($me.text)" }
$login = [string]$me.json.login
$result.login = $login
Step "GitHub 账号：$login"

$repo = Invoke-GhApi ("/repos/" + $login + "/" + $repoName)
if ($repo.code -ne '200') { throw "仓库 $login/$repoName 不存在或无权访问（HTTP $($repo.code)）" }
Step ("仓库：" + $repo.json.full_name + "（" + $repo.json.visibility + "）")

$result.repo = "https://github.com/" + $login + "/" + $repoName
$result.rawUrl = "https://raw.githubusercontent.com/" + $login + "/" + $repoName + "/main/" + $cfgPath

# ---------------------------------------------------------------- 2. 凭据入库
git config --global credential.https://github.com.provider generic
$cred = "protocol=https`nhost=github.com`nusername=$login`npassword=$env:GITHUB_TOKEN`n`n"
$cred | & git credential approve
Step 'git 凭据已写入系统凭据管理器'

# ---------------------------------------------------------------- 3. 推代码
Push-Location $root
try {
  $remotes = (& git remote) -join "`n"
  if ($remotes -notmatch '(?m)^origin$') {
    & git remote add origin ("https://github.com/" + $login + "/" + $repoName + ".git")
    Step '已添加远端 origin'
  } else {
    & git remote set-url origin ("https://github.com/" + $login + "/" + $repoName + ".git")
    Step '已更新远端 origin'
  }
  Write-Output '正在推送（首次推送约 150MB，请耐心等）…'
  & git push -u origin main
  if ($LASTEXITCODE -ne 0) { throw "推送失败（exit $LASTEXITCODE）" }
  $result.pushed = $true
  Step '代码已推送'
} finally { Pop-Location }

# ---------------------------------------------------------------- 4. 验证 raw 链接
$rawCode = ((& curl.exe -sS -o NUL -w '%{http_code}' -H 'Origin: https://example.com' $result.rawUrl) | Out-String).Trim()
$result.rawReachable = ($rawCode -eq '200')
if ($result.rawReachable) {
  Step "raw 链接可访问（HTTP 200）：$($result.rawUrl)"
  $tmpRaw = [System.IO.Path]::GetTempFileName()
  try {
    & curl.exe -sS -o $tmpRaw $result.rawUrl
    $local = Join-Path $root ($cfgPath -replace '/', '\')
    if (Test-Path $local) {
      $h1 = (Get-FileHash -Algorithm SHA256 -Path $local).Hash
      $h2 = (Get-FileHash -Algorithm SHA256 -Path $tmpRaw).Hash
      $result.rawMatches = ($h1 -eq $h2)
      if ($result.rawMatches) { Step 'raw 内容与本地 config.json 完全一致' }
      else { Fail 'raw 内容与本地 config.json 不一致' }
    }
  } finally {
    try { [System.IO.File]::Delete($tmpRaw) } catch { }
  }
} else {
  Fail "raw 链接返回 HTTP $rawCode（仓库刚推完，等几秒重试）"
}

$result.ok = ($result.errors.Count -eq 0)
[System.IO.File]::WriteAllText($resultFile, ($result | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))

Write-Output ''
Write-Output '================ 结果 ================'
Write-Output ("账号        = " + $login)
Write-Output ("仓库        = " + $result.repo)
Write-Output ("热更新地址  = " + $result.rawUrl)
Write-Output ("raw 可访问  = " + $result.rawReachable)
Write-Output ("内容一致    = " + $result.rawMatches)
Write-Output ("结果文件    = " + $resultFile)
if (-not $result.ok) { Write-Output ('错误：' + ($result.errors -join ' / ')) }
