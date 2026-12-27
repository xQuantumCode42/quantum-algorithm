param([switch]$PackageOnly)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
if (-not $PackageOnly) {
    Push-Location -LiteralPath $root
    try {
        npm.cmd run typecheck
        if ($LASTEXITCODE -ne 0) { throw 'TypeScript type check failed.' }
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
        cargo build --locked --release --manifest-path src-tauri/Cargo.toml
        if ($LASTEXITCODE -ne 0) { throw 'Windows release build failed.' }
    } finally {
        Pop-Location
    }
}

$config = Get-Content -LiteralPath (Join-Path $root 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
$version = $config.version
$binary = Get-Item -LiteralPath (Join-Path $root 'src-tauri/target/release/quantum-algorithm.exe')
if ($binary.VersionInfo.FileVersion -notmatch "^$([regex]::Escape($version))(\.0)?$") {
    throw "Expected version $version, found $($binary.VersionInfo.FileVersion). Rebuild the release first."
}

$reader = [IO.BinaryReader]::new([IO.File]::OpenRead($binary.FullName))
try {
    $reader.BaseStream.Position = 0x3c
    $reader.BaseStream.Position = $reader.ReadInt32()
    if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne 0x8664) {
        throw 'Expected a Windows x64 executable.'
    }
} finally {
    $reader.Dispose()
}

$output = Join-Path $root "release/$version"
$baseName = "Quantum-Algorithm-$version-windows-x64"
$exeName = "$baseName.exe"
$webName = "$baseName-Web.exe"
$zipName = "$baseName.zip"
New-Item -ItemType Directory -Path $output -Force | Out-Null
$exePath = Join-Path $output $exeName
$zipPath = Join-Path $output $zipName

Copy-Item -LiteralPath $binary.FullName -Destination $exePath -Force
Copy-Item -LiteralPath $exePath -Destination (Join-Path $output $webName) -Force
Compress-Archive -LiteralPath $exePath -DestinationPath $zipPath -Force
$checksums = foreach ($name in $exeName, $webName, $zipName) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $output $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $name"
}
[IO.File]::WriteAllText((Join-Path $output 'SHA256SUMS.txt'), ($checksums -join "`n") + "`n")
Get-ChildItem -LiteralPath $output -File | Select-Object Name, Length
