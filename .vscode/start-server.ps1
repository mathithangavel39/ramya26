$ErrorActionPreference = 'Stop'
$port = 8080
$client = New-Object System.Net.Sockets.TcpClient
$serverRunning = $false

try {
    $client.Connect('127.0.0.1', $port)
    $serverRunning = $true
}
catch {
}
finally {
    $client.Close()
}

if (-not $serverRunning) {
    $serverPath = Join-Path $PSScriptRoot 'serve.ps1'
    Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') `
        -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$serverPath`"") `
        -WindowStyle Hidden
}

$url = "http://localhost:$port/"
$deadline = (Get-Date).AddSeconds(10)
while ((Get-Date) -lt $deadline) {
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
        if ($response.StatusCode -eq 200 -and $response.Content -match 'A Special Gift For You') {
            Write-Output "Project server ready at $url"
            exit 0
        }
    }
    catch {
        Start-Sleep -Milliseconds 500
    }
}

throw "The project server did not start at $url. Check whether port $port is already in use."
