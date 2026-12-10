$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = 'D:\WebGames\WILDLANDS'
$shots = Join-Path $root 'shots\ui_now'
$out = Join-Path $root '_mh_tools\ui_mockup_args3.json'

function Upload($p) {
  $r = & mcode-tools upload_temp_url $p 2>&1 | Out-String
  return ($r | ConvertFrom-Json).temp_url
}

$mbMenu = Upload (Join-Path $shots 'mb_08_smithy.png')
$pcMenu = Upload (Join-Path $shots 'pc_08_smithy.png')

$STYLE = @'
A premium fantasy adventure game menu interface with a "traveler's field journal" visual language: dark oiled leather backing plates, aged brass frames with visible rivets, hammered copper fittings, weathered parchment inserts, hand-stitched borders, subtle grain texture and worn bevels. Primary accent is warm amber-gold. Titles are engraved serif, numbers are clean sans-serif. Chamfered clipped corners, brass corner rivets, careful bevels and inner shadows. Nothing is a flat plain rectangle, nothing uses a default browser button, every element sits inside a framed, textured slot.
'@

$MOBILE_MENU = @"
Redesign the menu interface shown in Picture 1 (a landscape phone screenshot of a low-poly 3D fantasy game camp menu). Keep the 3D camp background, the lighting, the camera framing and the character illustration panel on the left exactly as they are. Replace only the menu interface on the right with a completely new, much higher-fidelity design.

$STYLE

This is a landscape phone, so the right-hand menu is a single column with large tap targets.

- A title plaque at the top in engraved serif on weathered parchment, framed in brass with rivets.
- A row of tab tags below the title, each a small brass-edged parchment tag; the active tag is larger and glows amber.
- A vertical list of item cards, each a leather-framed card with a parchment body: a title in serif, a row of small stat chips, a framed bar, and a square brass action button on the right.
- The selected card is outlined in amber and its action button is filled amber.
- A small row of framed icon buttons and a 返回 button in the top right corner.
- Everything stays legible at phone size.

Deliver one clean landscape phone screenshot of the redesigned camp menu.
"@

$PC_MENU = @"
Redesign the menu interface shown in Picture 1 (a 16:9 desktop screenshot of a low-poly 3D fantasy game camp menu). Keep the 3D camp background, the lighting, the camera framing and the character illustration panel on the left exactly as they are. Replace only the menu interface on the right with a completely new, much higher-fidelity design.

$STYLE

This is a desktop layout with a roomier information density.

- A title plaque at the top in engraved serif on weathered parchment, framed in brass with rivets and stitched leather edging.
- A row of tab tags below the title, each a brass-edged parchment tag; the active tag is larger and glows amber.
- A vertical list of wide item cards, each a leather-framed card with a parchment body: a title in serif, a left column of stat chips, a framed bar, a price in gold, and a square brass action button on the right.
- The selected card is outlined in amber and its action button is filled amber.
- A small row of framed icon buttons and a 返回 button in the top right corner.
- The whole right-hand menu sits on a large dark leather backing plate with visible stitching, rivets and a soft drop shadow onto the scene.

No default browser widgets, no flat plain rectangles. Deliver one clean 16:9 desktop screenshot of the redesigned camp menu.
"@

$requests = @(
  @{ prompt = $MOBILE_MENU; reference_images = @(@{ url = $mbMenu; mime_type = 'image/png' }); aspect_ratio = '20:9'; area = '2K'; output_file = 'ui_mock_mobile_menu'; output_format = 'jpeg' },
  @{ prompt = $PC_MENU;     reference_images = @(@{ url = $pcMenu; mime_type = 'image/png' }); aspect_ratio = '16:9'; area = '2K'; output_file = 'ui_mock_pc_menu';     output_format = 'jpeg' }
)

$args = @{ requests = $requests } | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($out, $args, (New-Object Text.UTF8Encoding($false)))
Write-Output ('args = ' + $out)
