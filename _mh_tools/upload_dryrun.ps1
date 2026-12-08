# 上传前预览：所有素材先 --dry-run，只打印结论
$ErrorActionPreference = 'Continue'
$DEV = 58792
$APP = 1144069
$root = 'D:\WebGames\WILDLANDS'

$imgs = @(
  @{ f = 'taptap_assets\icon_512.png';             k = 'image-icon-1' },
  @{ f = 'taptap_assets\promo_1920x1080.jpg';       k = 'image-banner-4-1' },
  @{ f = 'taptap_assets\square_promo_1440.jpg';     k = 'image-square-promo-1' },
  @{ f = 'taptap_assets\screenshots\01_title.png';   k = 'image-shot-01' },
  @{ f = 'taptap_assets\screenshots\02_board.png';   k = 'image-shot-02' },
  @{ f = 'taptap_assets\screenshots\03_smithy.png';  k = 'image-shot-03' },
  @{ f = 'taptap_assets\screenshots\04_vault.png';   k = 'image-shot-04' },
  @{ f = 'taptap_assets\screenshots\05_hunt.png';    k = 'image-shot-05' },
  @{ f = 'taptap_assets\screenshots\06_lockon.png';  k = 'image-shot-06' },
  @{ f = 'taptap_assets\screenshots\07_attack.png';  k = 'image-shot-07' },
  @{ f = 'taptap_assets\screenshots\08_hit.png';     k = 'image-shot-08' },
  @{ f = 'taptap_assets\screenshots\09_settings.png';k = 'image-shot-09' },
  @{ f = 'taptap_assets\screenshots\10_mobile_touch.png'; k = 'image-shot-10' }
)

function Summarize($raw, $label) {
  try {
    $d = $raw | ConvertFrom-Json
    if ($d.ok -eq $true) {
      $warn = @()
      $data = $d.data
      if ($data.warnings) { $warn += ($data.warnings -join '; ') }
      if ($data.violations) { $warn += ('violations: ' + ($data.violations -join '; ')) }
      if ($data.archive_preflight) { $warn += ('preflight: ' + ($data.archive_preflight | ConvertTo-Json -Compress)) }
      Write-Output ("[OK ] {0} {1}" -f $label, ($warn -join ' | '))
    } else {
      $e = $d.error
      Write-Output ("[ERR] {0} {1} / {2}" -f $label, $e.type, $e.message)
    }
  } catch {
    Write-Output ("[RAW] {0} {1}" -f $label, ($raw | Out-String).Trim().Substring(0, [Math]::Min(200, ($raw | Out-String).Trim().Length)))
  }
}

Write-Output '===== 图片 ====='
foreach ($i in $imgs) {
  $out = taptap-cli upload $i.f --app-id $APP --dev-id $DEV --idempotency-key $i.k --dry-run 2>&1 | Out-String
  Summarize $out $i.f
}

Write-Output '===== 视频 ====='
$vids = @(
  @{ f = 'taptap_assets\trailer_720p.mp4';  s = 'trailer' },
  @{ f = 'taptap_assets\gameplay_720p.mp4'; s = 'gameplay_demo_video' }
)
foreach ($v in $vids) {
  $out = taptap-cli upload-video $v.f --scene $v.s --app-id $APP --dev-id $DEV --dry-run 2>&1 | Out-String
  Summarize $out ("$($v.f) [$($v.s)]")
}

Write-Output '===== H5 包体 ====='
$out = taptap-cli upload-h5-package 'taptap_build\mh-wildlands-h5.zip' --app-id $APP --dev-id $DEV --screen-orientation 0 --dry-run 2>&1 | Out-String
Summarize $out 'mh-wildlands-h5.zip'
