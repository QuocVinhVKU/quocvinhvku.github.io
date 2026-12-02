# Resolve a working interpreter, including Codex's versioned bundled runtime.
$ErrorActionPreference = 'SilentlyContinue'
$candidates = [System.Collections.Generic.List[string]]::new()
foreach ($name in @('py.exe', 'python.exe', 'python3.exe')) {
    foreach ($command in Get-Command $name -All) {
        # Windows Store aliases open an installer instead of running Python.
        if ($command.Source -notmatch '\\Microsoft\\WindowsApps\\') {
            $candidates.Add($command.Source)
        }
    }
}
foreach ($command in Get-Command node.exe -All) {
    $directory = Split-Path $command.Source
    for ($i = 0; $i -lt 4 -and $directory; $i++) {
        $candidates.Add((Join-Path $directory 'dependencies\python\python.exe'))
        $directory = Split-Path $directory
    }
}
foreach ($package in Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*') {
    $candidates.Add((Join-Path $package.InstallLocation 'dependencies\python\python.exe'))
}
$candidates.Add((Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'))
foreach ($path in $candidates | Select-Object -Unique) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { continue }
    & $path -c 'import http.server' 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-Output $path
        exit 0
    }
}
exit 1
