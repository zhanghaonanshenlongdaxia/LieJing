# Finish a partially downloaded file: fetch each incomplete part sequentially (with retries), then merge.
# Usage: powershell -ExecutionPolicy Bypass -File dl_finish.ps1 -Url <url> -Out <file> [-Conns 32]
param(
    [Parameter(Mandatory = $true)][string]$Url,
    [Parameter(Mandatory = $true)][string]$Out,
    [int]$Conns = 32
)
$ErrorActionPreference = 'Stop'

$hdr = & curl.exe -sL -A 'Mozilla/5.0' -r '0-0' -D - -o NUL $Url
$cr = ($hdr | Select-String -Pattern '^content-range:' -CaseSensitive:$false | Select-Object -Last 1)
if (-not $cr) { throw 'no Content-Range header' }
$total = [long](($cr.ToString() -split '/')[-1].Trim())
$chunk = [long][math]::Ceiling($total / $Conns)
Write-Host ("total {0:N0} MB" -f ($total / 1MB))

$parts = @()
for ($i = 0; $i -lt $Conns; $i++) {
    $s = $i * $chunk
    $e = [math]::Min($s + $chunk - 1, $total - 1)
    if ($s -gt $e) { break }
    $parts += [pscustomobject]@{ Path = ($Out + '.part' + $i); Start = $s; End = $e }
}

foreach ($p in $parts) {
    $want = $p.End - $p.Start + 1
    for ($try = 1; $try -le 12; $try++) {
        $have = 0
        if (Test-Path $p.Path) { $have = (Get-Item $p.Path).Length }
        if ($have -eq $want) { break }
        Write-Host ("part {0}: {1:N0} / {2:N0} MB (try {3})" -f $p.Path, ($have / 1MB), ($want / 1MB), $try)
        # --speed-limit/--speed-time: a stalled connection is aborted after 45 s instead of hanging
        & curl.exe -sL -A 'Mozilla/5.0' --connect-timeout 20 --speed-limit 20000 --speed-time 45 `
            -r ("{0}-{1}" -f $p.Start, $p.End) -o $p.Path --max-time 1800 $Url
        Start-Sleep -Seconds 5
    }
}

$bad = 0
foreach ($p in $parts) {
    $want = $p.End - $p.Start + 1
    $have = 0
    if (Test-Path $p.Path) { $have = (Get-Item $p.Path).Length }
    if ($have -ne $want) { Write-Host ("part {0} incomplete: {1} / {2}" -f $p.Path, $have, $want); $bad++ }
}
if ($bad -gt 0) { throw "$bad part(s) still incomplete" }

$fs = [System.IO.File]::Open($Out, 'Create', 'Write')
try {
    foreach ($p in $parts) {
        $bytes = [System.IO.File]::ReadAllBytes($p.Path)
        $fs.Write($bytes, 0, $bytes.Length)
    }
} finally { $fs.Close() }
$final = (Get-Item $Out).Length
if ($final -ne $total) { throw "merged size mismatch: $final / $total" }
Write-Host ("done {0}  {1:N0} MB" -f $Out, ($final / 1MB))
