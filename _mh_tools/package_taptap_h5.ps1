# 按 TapTap「H5 游戏包」规范打包：
#   · 仅 .zip
#   · 解压后必须只有一个文件夹，且该文件夹下包含 index.html
#   · 不放 game.json（放了就会被当成「Tap 小游戏包」）
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root    = 'D:\WebGames\WILDLANDS'
$dist    = Join-Path $root 'mh-wildlands\dist'
$outDir  = Join-Path $root 'taptap_build'
$pkgName = 'mh-wildlands'
$stage   = Join-Path $outDir $pkgName
$zipPath = Join-Path $outDir 'mh-wildlands-h5.zip'

if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
Copy-Item (Join-Path $dist 'index.html') (Join-Path $stage 'index.html') -Force

if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  # 顶层只有 mh-wildlands/ 这一个文件夹，里面是 index.html
  $entry = $zip.CreateEntry("$pkgName/index.html", [System.IO.Compression.CompressionLevel]::Optimal)
  $src = [System.IO.File]::OpenRead((Join-Path $stage 'index.html'))
  $dst = $entry.Open()
  try { $src.CopyTo($dst) } finally { $dst.Dispose(); $src.Dispose() }
} finally { $zip.Dispose() }

# 校验：条目列表、顶层目录数、大小
$z = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  $names = $z.Entries | ForEach-Object { $_.FullName }
  $top = $names | ForEach-Object { ($_ -split '/')[0] } | Sort-Object -Unique
  Write-Output "条目数        = $($names.Count)"
  Write-Output "条目          = $($names -join ', ')"
  Write-Output "顶层文件夹    = $($top -join ', ') (数量 $($top.Count))"
  Write-Output "含 game.json  = $([bool]($names -match 'game\.json'))"
  Write-Output "含 index.html = $([bool]($names -match '(^|/)index\.html$'))"
} finally { $z.Dispose() }
$mb = [math]::Round((Get-Item $zipPath).Length / 1MB, 2)
Write-Output "zip 大小      = $mb MB (上限 300 MB)"
Write-Output "输出          = $zipPath"
