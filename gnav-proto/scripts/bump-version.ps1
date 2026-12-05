param(
    [string]$ProjectFile = "GNav.Protos.Both.csproj"
)

Write-Host "Using project file: $ProjectFile"

if (-not (Test-Path $ProjectFile)) {
    Write-Error "Project file '$ProjectFile' not found."
    exit 1
}

# Load the .csproj as XML
[xml]$xml = Get-Content $ProjectFile

# Find the first PropertyGroup that has a Version node
$propertyGroup = $xml.Project.PropertyGroup | Where-Object { $_.Version } | Select-Object -First 1
if (-not $propertyGroup) {
    Write-Error "No <Version> element found in $ProjectFile"
    exit 1
}

$currentVersionString = $propertyGroup.Version

try {
    $current = [version]$currentVersionString
} catch {
    Write-Error "Existing version '$currentVersionString' in $ProjectFile is not a valid version."
    exit 1
}

$major = $current.Major
$minor = $current.Minor
$patch = $current.Build

# Increment with constraints: minor <= 9, patch <= 99
$patch++
if ($patch -gt 99) {
    $patch = 0
    $minor++
}

if ($minor -gt 9) {
    $minor = 0
    $major++
}

$newVersion = "{0}.{1}.{2}" -f $major, $minor, $patch

Write-Host "Bumping version $currentVersionString -> $newVersion"
$propertyGroup.Version = $newVersion

# Save the updated .csproj
$xml.Save($ProjectFile)

