# 正式上传：与 dry-run 完全相同的文件、scope、幂等键，只把 --dry-run 换成 --yes
$ErrorActionPreference = 'Continue'
$DEV = 58792
$APP = 1144069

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

function Line($raw, $label) {
  try {
    $d = $raw | ConvertFrom-Json
    if ($d.ok -eq $true) {
      $r = $d.data.result
      $url = $r.url; if (-not $url) { $url = $r.info.url }
      $id  = $r.asset_id; if (-not $id) { $id = $r.id }
      Write-Output ("[OK ] {0} id={1} url={2}" -f $label, $id, ($url -replace '\?.*',''))
    } else {
      Write-Output ("[ERR] {0} {1} {2}" -f $label, $d.error.type, $d.error.message)
    }
  } catch { Write-Output ("[RAW] {0} {1}" -f $label, ($raw | Out-String).Trim()) }
}

foreach ($i in $imgs) {
  $out = taptap-cli upload $i.f --app-id $APP --dev-id $DEV --idempotency-key $i.k --yes 2>&1 | Out-String
  Line $out $i.f
}

foreach ($v in @(
  @{ f = 'taptap_assets\trailer_720p.mp4';  s = 'trailer' },
  @{ f = 'taptap_assets\gameplay_720p.mp4'; s = 'gameplay_demo_video' }
)) {
  $out = taptap-cli upload-video $v.f --scene $v.s --app-id $APP --dev-id $DEV --yes 2>&1 | Out-String
  Line $out ("$($v.f) [$($v.s)]")
}
