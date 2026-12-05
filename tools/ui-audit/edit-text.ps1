# Dot-source: . edit-text.ps1 ; then Edit-Text <absolute-or-relative path> { param($t) $t -replace ... }
# Writes UTF-8 without BOM, and fails when nothing changed.
$script:Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
function Edit-Text([string]$path, [scriptblock]$fn) {
    $full = (Resolve-Path -LiteralPath $path).ProviderPath
    $t = [IO.File]::ReadAllText($full)
    $n = & $fn $t
    if ($n -ceq $t) { throw "no change in $path" }
    [IO.File]::WriteAllText($full, $n, $script:Utf8NoBom)
}
