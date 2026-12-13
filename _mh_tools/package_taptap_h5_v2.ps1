# 按 TapTap「H5 游戏包」规范打包（v2：就地覆盖，不依赖 Remove-Item）
#   · 仅 .zip
#   · 解压后只有一个文件夹，文件夹下是 index.html
#   · 不放 game.json（放了会被当成「Tap 小游戏包」）
#   · 打完后回读条目并比对 SHA256，确认包体和 dist/index.html 完全一致
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root    = Split-Path -Parent $PSScriptRoot
$dist    = Join-Path $root 'mh-wildlands\dist'
$outDir  = Join-Path $root 'taptap_build'
$pkgName = 'mh-wildlands'
$zipPath = Join-Path $outDir 'mh-wildlands-h5.zip'
$srcHtml = Join-Path $dist 'index.html'

if (-not (Test-Path $srcHtml)) { throw "找不到 $srcHtml，先跑 npm run build" }
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }

# 用 FileStream 以 Create 模式就地覆盖（不需要先删旧文件）
$fs = [System.IO.File]::Open($zipPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
$zip = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  $entry = $zip.CreateEntry("$pkgName/index.html", [System.IO.Compression.CompressionLevel]::Optimal)
  $dst = $entry.Open()
  try {
    $src = [System.IO.File]::OpenRead($srcHtml)
    try { $src.CopyTo($dst) } finally { $src.Dispose(); $dst.Dispose() }
  } catch { throw }
} finally {
  $zip.Dispose()
  $fs.Dispose()
}

# ---- 校验：条目、顶层目录、SHA256 与源文件一致 ----
$srcHash = (Get-FileHash -Algorithm SHA256 -Path $srcHtml).Hash
$z = $null
try {
  $z = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
  $names = @($z.Entries | ForEach-Object { $_.FullName })
  $top = @($names | ForEach-Object { ($_ -split '/')[0] } | Sort-Object -Unique)
  $entry = $z.Entries | Where-Object { $_.FullName -eq "$pkgName/index.html" }
  if (-not $entry) { throw "包体里没有 $pkgName/index.html" }
  $tmp = [System.IO.Path]::GetTempFileName()
  try {
    $out = [System.IO.File]::Open($tmp, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
    try {
      $in = $entry.Open()
      try { $in.CopyTo($out) } finally { $in.Dispose() }
    } finally { $out.Dispose() }
    $zipHash = (Get-FileHash -Algorithm SHA256 -Path $tmp).Hash
  } finally {
    [System.IO.File]::Delete($tmp)
  }
} finally {
  if ($z) { $z.Dispose() }
}

$mb = [math]::Round((Get-Item $zipPath).Length / 1MB, 2)
Write-Output "条目数        = $($names.Count)"
Write-Output "条目          = $($names -join ', ')"
Write-Output "顶层文件夹    = $($top -join ', ') (数量 $($top.Count))"
Write-Output "含 game.json  = $([bool]($names -match 'game\.json'))"
Write-Output "含 index.html = $([bool]($names -match '(^|/)index\.html$'))"
Write-Output "SHA256 一致   = $($srcHash -eq $zipHash)  ($zipHash)"
Write-Output "zip 大小      = $mb MB (上限 300 MB)"
Write-Output "输出          = $zipPath"

if ($names.Count -ne 1) { throw "包体条目数不对：$($names.Count)" }
if ($top.Count -ne 1 -or $top[0] -ne $pkgName) { throw "顶层目录不对：$($top -join ',')" }
if ($srcHash -ne $zipHash) { throw "包内 index.html 与 dist 不一致" }
Write-Output "校验通过"
