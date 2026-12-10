$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = 'D:\WebGames\WILDLANDS'
$shots = Join-Path $root 'shots\ui_now'
$out = Join-Path $root '_mh_tools\ui_mockup_args.json'

function Upload($p) {
  $r = & mcode-tools upload_temp_url $p 2>&1 | Out-String
  $u = $r | ConvertFrom-Json
  return $u.temp_url
}

$mbHunt = Upload (Join-Path $shots 'mb_04_hunt_lock.png')
$pcHunt = Upload (Join-Path $shots 'pc_04_hunt_lock.png')
$mbBoard = Upload (Join-Path $shots 'mb_02_board.png')
$pcBoard = Upload (Join-Path $shots 'pc_02_board.png')

$STYLE = @'
A single premium fantasy hunting-game user interface with a "hunter's equipment" visual language: dark oiled leather panels, aged brass frames with visible rivets, hammered copper fittings, weathered parchment inserts, hand-stitched borders, subtle grain texture and worn bevels. Primary accent is warm amber-gold; health is deep crimson; stamina is amber; weapon sharpness is pale steel. Titles are engraved serif, numbers are clean sans-serif. Chamfered clipped corners, brass corner rivets, careful bevels and inner shadows. Nothing is a flat plain rectangle, nothing uses a default browser button, every bar sits in a framed slot, every button has an engraved icon.
'@

$MOBILE_HUD = @"
Redesign the on-screen HUD overlay of Picture 1 (a landscape phone screenshot of a low-poly 3D hunting action game). Keep the 3D scene, the hunter, the green monster, the lighting, the camera angle and the whole background exactly as they are. Replace only the on-screen interface overlay with a completely new, much higher-fidelity HUD.

$STYLE

This is a landscape phone, so the layout is built for thumbs and never covers the monster in the centre.

- Bottom-left: a large circular virtual joystick made of two concentric rings — an outer thin brass ring engraved with compass tick marks and a faint amber glow, and an inner dark leather disc with a worn metal hub in the middle.
- Bottom-right: a thumb-arc cluster of round action buttons with brushed bronze rims and dark glass faces — one large primary attack button with an engraved broadsword icon and the label 攻击, plus three smaller buttons around it for 特殊, 翻滚 and 锁定, each with a small crisp engraved icon. A pressed state reads as a dimmer inner ring.
- Bottom-centre: one horizontal row of six compact item slots in chamfered brass frames, each with a small item icon and a count; the first slot is selected and glows amber.
- Top-left: a compact hunter status block of three short framed gauges — life, stamina and weapon sharpness — each with a tiny engraved icon, a short bar and a numeric value.
- Top-centre: a monster nameplate for 翠牙龙 set in an engraved brass plate, with a long health bar in a brass frame filled with segmented crimson, and two small status icons beside it.
- Top-right: a small octagonal minimap with a brass rim, carved terrain, a compass rose and a tiny gear settings button.
- Centre: the warning 翠牙龙 发现了你 rendered as a tasteful parchment ribbon banner, not plain red text.

The result must stay legible at phone size, with a clear hierarchy and generous negative space. Deliver one clean landscape phone screenshot.
"@

$PC_HUD = @"
Redesign the on-screen HUD overlay of Picture 1 (a 16:9 desktop screenshot of a low-poly 3D hunting action game). Keep the 3D scene, the hunter, the green monster, the forest, the lighting and the camera angle exactly as they are. Replace only the on-screen interface overlay with a completely new, much higher-fidelity HUD.

$STYLE

This is a desktop layout with four corner zones and a clean bottom bar; the centre of the screen stays completely clear for combat.

- Top-centre: a monster nameplate for 翠牙龙 in an engraved brass plate with a long framed health bar filled with segmented crimson and two small status icons for part-break and exhaustion.
- Top-left: a compact quest objective card with the hunt timer, the hunt target and the 3-faint counter.
- Top-right: a square minimap in a brass riveted frame with a compass rose and a small settings gear.
- Bottom-left: a hunter vitals stack inside a leather card — life, stamina and weapon sharpness, each an icon, a name, a framed bar and a numeric value.
- Bottom-centre: a horizontal item quick bar of six chamfered brass slots showing the number keys 1 to 6, an item icon and a count, with the first slot glowing amber.
- Bottom-right: a weapon state card showing the equipped weapon name, the sharpness value and three small round gauges for the spirit-blade levels in cyan, yellow and red.
- The wall of raw keyboard hint text is gone; it is replaced by one small round question-mark button.

No default browser widgets, no bare coloured rectangles, everything is framed, bevelled and textured. Deliver one clean 16:9 desktop screenshot.
"@

$MOBILE_BOARD = @"
Redesign the menu panel shown in Picture 1 (a landscape phone screenshot of a low-poly 3D hunting game's quest board). Keep the 3D camp background, the lighting and the framing exactly as they are. Replace only the menu interface with a completely new, much higher-fidelity design.

$STYLE

This is a landscape phone: a single-column, thumb-friendly quest list.

- A wide title plaque reading 任务板 in engraved serif on weathered parchment, framed in brass with rivets.
- Under it, a hunter status line with hunts completed, total time, gold and a small portrait plaque.
- A vertical list of quest cards, each a leather-framed card with a parchment body: a large engraved quest number, the quest name in serif, a short description paragraph, a reward line with small monster-part icons, and a status stamp on the right such as 可承接 or 未解锁.
- The selected quest card is lifted slightly, outlined in amber and shows a 接取 button.
- A vertical strip of tab tags on the left edge acting as menu entries, and a compact row of square icon buttons at the top right.
- Everything must stay legible at phone size with large tap targets.

Deliver one clean landscape phone screenshot of the redesigned quest board.
"@

$PC_BOARD = @"
Redesign the menu panel shown in Picture 1 (a 16:9 desktop screenshot of a low-poly 3D hunting game's quest board). Keep the 3D camp background, the lighting and the framing exactly as they are. Replace only the menu interface with a completely new, much higher-fidelity design.

$STYLE

This is a desktop layout: a centred wide window with a two-column quest list.

- A large title plaque reading 任务板 in engraved serif on weathered parchment, framed in brass with rivets and stitched leather edging.
- A hunter status strip with hunts completed, total time, gold and a small portrait plaque.
- A two-column grid of quest cards, each a leather-framed card with a parchment body: a large engraved quest number, the quest name in serif, a short description paragraph, a reward line with small monster-part icons, and a status stamp such as 可承接 or 未解锁. The selected card is outlined in amber and shows a 接取 button.
- A vertical column of tab tags on the left edge acting as menu entries, and a row of framed icon buttons on the top right.
- Everything sits on a large dark leather backing plate with visible stitching and rivets, and the whole window has a soft drop shadow onto the scene.

No default browser widgets, no flat plain rectangles. Deliver one clean 16:9 desktop screenshot of the redesigned quest board.
"@

$requests = @(
  @{ prompt = $MOBILE_HUD;     reference_images = @(@{ url = $mbHunt;   mime_type = 'image/png' }); aspect_ratio = '20:9'; area = '2K'; output_file = 'ui_mock_mobile_hud';   output_format = 'jpeg' },
  @{ prompt = $PC_HUD;         reference_images = @(@{ url = $pcHunt;   mime_type = 'image/png' }); aspect_ratio = '16:9'; area = '2K'; output_file = 'ui_mock_pc_hud';       output_format = 'jpeg' },
  @{ prompt = $MOBILE_BOARD;   reference_images = @(@{ url = $mbBoard;  mime_type = 'image/png' }); aspect_ratio = '20:9'; area = '2K'; output_file = 'ui_mock_mobile_board'; output_format = 'jpeg' },
  @{ prompt = $PC_BOARD;       reference_images = @(@{ url = $pcBoard;  mime_type = 'image/png' }); aspect_ratio = '16:9'; area = '2K'; output_file = 'ui_mock_pc_board';     output_format = 'jpeg' }
)

$args = @{ requests = $requests } | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($out, $args, (New-Object Text.UTF8Encoding($false)))
Write-Output ('args 文件 = ' + $out)
Write-Output ('请求数 = ' + $requests.Count)
