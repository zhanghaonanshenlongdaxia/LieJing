$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = 'D:\WebGames\WILDLANDS'
$shots = Join-Path $root 'shots\ui_now'
$out = Join-Path $root '_mh_tools\ui_mockup_args2.json'

function Upload($p) {
  $r = & mcode-tools upload_temp_url $p 2>&1 | Out-String
  return ($r | ConvertFrom-Json).temp_url
}

$mbBoard = Upload (Join-Path $shots 'mb_02_board.png')
$pcBoard = Upload (Join-Path $shots 'pc_02_board.png')

$STYLE = @'
A premium fantasy adventure game menu interface with a "traveler's field journal" visual language: dark oiled leather backing plates, aged brass frames with visible rivets, hammered copper fittings, weathered parchment inserts, hand-stitched borders, subtle grain texture and worn bevels. Primary accent is warm amber-gold. Titles are engraved serif, numbers are clean sans-serif. Chamfered clipped corners, brass corner rivets, careful bevels and inner shadows. Nothing is a flat plain rectangle, nothing uses a default browser button, every element sits inside a framed, textured slot.
'@

$MOBILE_BOARD = @"
Redesign the menu panel shown in Picture 1 (a landscape phone screenshot of a low-poly 3D fantasy game menu). Keep the 3D outdoor camp background, the lighting and the framing exactly as they are. Replace only the menu interface with a completely new, much higher-fidelity design.

$STYLE

This is a landscape phone: a single-column, thumb-friendly list of mission cards.

- A wide title plaque reading 任务板 in engraved serif on weathered parchment, framed in brass with rivets.
- Under it, a short status line with a small portrait plaque and a few figures.
- A vertical list of mission cards, each a leather-framed card with a parchment body: a large engraved number, a title in serif, a two-line description paragraph, a row of small reward chips with tiny icons, and a small status badge on the right.
- The selected card is lifted slightly, outlined in amber, and shows a filled amber button.
- A vertical strip of tab tags on the left edge acting as menu entries, and a compact row of square icon buttons at the top right.
- Everything stays legible at phone size with large tap targets.

Deliver one clean landscape phone screenshot of the redesigned menu.
"@

$PC_BOARD = @"
Redesign the menu panel shown in Picture 1 (a 16:9 desktop screenshot of a low-poly 3D fantasy game menu). Keep the 3D outdoor camp background, the lighting and the framing exactly as they are. Replace only the menu interface with a completely new, much higher-fidelity design.

$STYLE

This is a desktop layout: a centred wide window with a two-column card list.

- A large title plaque reading 任务板 in engraved serif on weathered parchment, framed in brass with rivets and stitched leather edging.
- A status strip with a small portrait plaque and a few figures.
- A two-column grid of mission cards, each a leather-framed card with a parchment body: a large engraved number, a title in serif, a two-line description paragraph, a row of small reward chips with tiny icons, and a small status badge on the right. The selected card is outlined in amber and shows a filled amber button.
- A vertical column of tab tags on the left edge acting as menu entries, and a row of framed icon buttons on the top right.
- The whole window sits on a large dark leather backing plate with visible stitching and rivets, casting a soft drop shadow onto the scene.

No default browser widgets, no flat plain rectangles. Deliver one clean 16:9 desktop screenshot of the redesigned menu.
"@

$requests = @(
  @{ prompt = $MOBILE_BOARD; reference_images = @(@{ url = $mbBoard; mime_type = 'image/png' }); aspect_ratio = '20:9'; area = '2K'; output_file = 'ui_mock_mobile_board'; output_format = 'jpeg' },
  @{ prompt = $PC_BOARD;     reference_images = @(@{ url = $pcBoard; mime_type = 'image/png' }); aspect_ratio = '16:9'; area = '2K'; output_file = 'ui_mock_pc_board';     output_format = 'jpeg' }
)

$args = @{ requests = $requests } | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($out, $args, (New-Object Text.UTF8Encoding($false)))
Write-Output ('args = ' + $out)
