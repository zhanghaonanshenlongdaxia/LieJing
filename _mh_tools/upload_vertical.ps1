# 补上传竖版封面 / 无 Logo 竖版图，并合并进句柄文件
$ErrorActionPreference = 'Continue'
$DEV = 58792
$APP = 1144069
$TOOLS = 'D:\WebGames\WILDLANDS\_mh_tools'

$new = @(
  @{ id = 'cover_vertical';         f = 'taptap_assets\cover_vertical_1200x1800.jpg';  k = 'image-cover-vertical-1' },
  @{ id = 'logoless_vertical_banner'; f = 'taptap_assets\logoless_vertical_1080x1620.jpg'; k = 'image-logoless-vertical-1' }
)

$res = @{}
foreach ($i in $new) {
  $raw = taptap-cli upload $i.f --app-id $APP --dev-id $DEV --idempotency-key $i.k --yes 2>&1 | Out-String
  $d = $raw | ConvertFrom-Json
  if ($d.ok -eq $true) {
    $res[$i.id] = @{ url = $d.data.url; info = $d.data.info; assetId = $d.data.assetId }
    Write-Output ("[OK ] {0} {1}" -f $i.id, $d.data.url)
  } else {
    Write-Output ("[ERR] {0} {1}" -f $i.id, $d.error.message)
  }
}

$old = Get-Content "$TOOLS\_asset_handles.json" -Raw | ConvertFrom-Json
$merged = @{}
foreach ($p in $old.PSObject.Properties) { $merged[$p.Name] = $p.Value }
foreach ($p in $res.PSObject.Properties) { $merged[$p.Name] = $p.Value }
$merged | ConvertTo-Json -Depth 8 | Out-File -Encoding utf8 "$TOOLS\_asset_handles.json"
Write-Output ('句柄数 = ' + $merged.PSObject.Properties.Count)
