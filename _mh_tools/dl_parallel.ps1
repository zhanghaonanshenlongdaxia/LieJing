# Parallel range download (hf-mirror throttles per connection: ~50 KB/s single, MB/s with many)
# Usage: powershell -ExecutionPolicy Bypass -File dl_parallel.ps1 -Url <url> -Out <file> [-Conns 32]
param(
    [Parameter(Mandatory = $true)][string]$Url,
    [Parameter(Mandatory = $true)][string]$Out,
    [int]$Conns = 32
)
$ErrorActionPreference = 'Stop'

# 1) total size from a 0-0 range request
$hdr = & curl.exe -sL -A 'Mozilla/5.0' -r '0-0' -D - -o NUL $Url
$cr = ($hdr | Select-String -Pattern '^content-range:' -CaseSensitive:$false | Select-Object -Last 1)
if (-not $cr) { throw 'no Content-Range header' }
$total = [long](($cr.ToString() -split '/')[-1].Trim())
Write-Host ("total {0:N0} MB in {1} parts" -f ($total / 1MB), $Conns)

$dir = Split-Path -Parent $Out
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$chunk = [long][math]::Ceiling($total / $Conns)
$procs = @()
$parts = @()
for ($i = 0; $i -lt $Conns; $i++) {
    $s = $i * $chunk
    $e = [math]::Min($s + $chunk - 1, $total - 1)
    if ($s -gt $e) { break }
    $p = $Out + '.part' + $i
    $parts += [pscustomobject]@{ Path = $p; Start = $s; End = $e }
    $want = $e - $s + 1
    if ((Test-Path $p) -and ((Get-Item $p).Length -eq $want)) { continue }  # already done, skip
    $procs += Start-Process curl.exe -ArgumentList @('-L', '-A', 'Mozilla/5.0', '-s', '-S', '--connect-timeout', '30', '--retry', '20', '--retry-delay', '5', '--retry-all-errors', '-r', "$s-$e", '-o', $p, $Url) -PassThru -WindowStyle Hidden
}
Write-Host ("started {0} curl process(es)" -f $procs.Count)
if ($procs.Count -gt 0) { $procs | Wait-Process -Timeout 7200 | Out-Null }

# 2) verify each part
$bad = 0
foreach ($p in $parts) {
    $want = $p.End - $p.Start + 1
    $have = 0
    if (Test-Path $p.Path) { $have = (Get-Item $p.Path).Length }
    if ($have -ne $want) { Write-Host ("part {0} size mismatch: {1} / {2}" -f $p.Path, $have, $want); $bad++ }
}
if ($bad -gt 0) { throw "$bad part(s) incomplete" }

# 3) concatenate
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
