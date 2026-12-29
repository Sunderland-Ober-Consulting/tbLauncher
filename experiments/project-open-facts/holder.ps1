# What plan/PLAN-project-open.md's facts need done to a file from outside the IDE. Started by facts.mjs for the time of one
# run, and ended by it. It looks every 100 ms for files the script writes in -Dir, each holding a file's path:
#   hold-<key>      the file opened with no sharing, then held-<key> written; until release-<key>
#   readonly-<key>  the read-only attribute set, then set-<key> written; writable-<key> clears it, then cleared-<key>
#   free-<key>      tried every 100 ms until it opens with no sharing, then isfree-<key> written with the milliseconds taken
param([string]$Dir)
$ErrorActionPreference = 'Stop'
$held = @{}
$waiting = @{}
$done = @{}
function Read-Request($f) {
  try { $t = [IO.File]::ReadAllText($f.FullName) } catch { return $null }
  if ($t.Length -eq 0) { return $null }
  return $t
}
while ($true) {
  foreach ($f in @(Get-ChildItem -LiteralPath $Dir -File)) {
    if ($done[$f.Name] -or $f.Name -notmatch '^(hold|release|readonly|writable|free)-(\w+)$') { continue }
    $verb = $Matches[1]; $key = $Matches[2]
    $path = Read-Request $f
    if ($null -eq $path) { continue }
    $answer = $null
    switch ($verb) {
      'hold' { $held[$key] = [IO.File]::Open($path, 'Open', 'ReadWrite', 'None'); $answer = 'held' }
      'release' { $held[$key].Close(); $answer = 'released' }
      'readonly' { Set-ItemProperty -LiteralPath $path -Name IsReadOnly -Value $true; $answer = 'set' }
      'writable' { Set-ItemProperty -LiteralPath $path -Name IsReadOnly -Value $false; $answer = 'cleared' }
      'free' { $waiting[$key] = @{ path = $path; from = $f.LastWriteTimeUtc } }
    }
    $done[$f.Name] = $true
    if ($answer) { [IO.File]::WriteAllText((Join-Path $Dir "$answer-$key"), 'ok') }
  }
  foreach ($key in @($waiting.Keys)) {
    try { [IO.File]::Open($waiting[$key].path, 'Open', 'ReadWrite', 'None').Close() } catch { continue }
    $ms = [int]([DateTime]::UtcNow - $waiting[$key].from).TotalMilliseconds
    $waiting.Remove($key)
    [IO.File]::WriteAllText((Join-Path $Dir "isfree-$key"), "$ms")
  }
  Start-Sleep -Milliseconds 100
}
