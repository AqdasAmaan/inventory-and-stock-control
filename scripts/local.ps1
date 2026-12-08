# Prepare an isolated PostgreSQL cluster and local-only demo credentials on Windows.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dir = Join-Path (Get-Location) '.local'
$clusterName = if (Test-Path "$dir/cluster-name") { (Get-Content "$dir/cluster-name" -TotalCount 1).Trim() } else { 'postgres' }
if ($clusterName -notmatch '^[a-zA-Z0-9_-]+$') { throw 'Invalid local cluster name' }
$cluster = Join-Path $dir $clusterName
New-Item -ItemType Directory -Path $dir -Force | Out-Null
if (-not (Test-Path '.env.local')) {
    $password = [guid]::NewGuid().ToString('N')
    Set-Content "$dir/pg-password" $password -Encoding ascii
    @(
        "DATABASE_URL=postgresql://inventory:$password@127.0.0.1:55432/postgres"
        'AUTH_MODE=local'
        "DEMO_MANAGER_PASSWORD=$([guid]::NewGuid().ToString('N'))"
        "DEMO_STAFF_PASSWORD=$([guid]::NewGuid().ToString('N'))"
    ) | Set-Content '.env.local' -Encoding ascii
}
if (-not (Test-Path "$dir/pg-password")) { throw 'Existing environment belongs to another database. Use npm run setup with that configuration.' }
$connection = (Get-Content '.env.local' | Where-Object { $_ -match '^DATABASE_URL=' }) -replace '^DATABASE_URL=', ''
$uri = [uri]$connection
if ($uri.Host -ne '127.0.0.1' -or $uri.Port -lt 1) { throw 'Use npm run setup directly for an externally managed database.' }
$port = $uri.Port
if (-not (Test-Path "$cluster/PG_VERSION")) {
    initdb -D $cluster -U inventory -A scram-sha-256 --pwfile="$dir/pg-password" -E UTF8 --locale=C
    if ($LASTEXITCODE) { throw 'Cluster initialization failed' }
}
pg_ctl status -D $cluster | Out-Null
if ($LASTEXITCODE) {
    pg_ctl start -D $cluster -l "$dir/postgres.log" -o "-p $port -h 127.0.0.1" -w
    if ($LASTEXITCODE) { throw 'PostgreSQL startup failed' }
}
