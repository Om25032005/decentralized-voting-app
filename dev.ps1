# Automation Script for Decentralized Voting App (ASCII version)

Write-Host "Starting D-Vote Automation..." -ForegroundColor Cyan

# 1. Cleanup existing processes
Write-Host "Cleaning up ports 3000 and 8545..." -ForegroundColor Yellow
$ports = @(3000, 8545)
foreach ($port in $ports) {
    $connections = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
    if ($connections) {
        foreach ($conn in $connections) {
            try {
                Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
                Write-Host "Stopped process $($conn.OwningProcess) on port $port"
            } catch {}
        }
    }
}

# 2. Start Hardhat Node in background
Write-Host "Starting Hardhat Node..." -ForegroundColor Yellow
# Using npx hardhat node directly
Start-Process powershell -ArgumentList "-NoExit", "-Command", "npx hardhat node" -WindowStyle Minimized

# Wait for node to be ready (max 30 seconds)
Write-Host "Waiting for blockchain node to listen on port 8545..." -ForegroundColor White
$maxRetries = 15
$retryCount = 0
$nodeReady = $false

while ($retryCount -lt $maxRetries) {
    $check = Test-NetConnection -ComputerName 127.0.0.1 -Port 8545 -InformationLevel Quiet
    if ($check) {
        Write-Host "Blockchain node is ready!" -ForegroundColor Green
        $nodeReady = $true
        break
    }
    Write-Host "." -NoNewline
    Start-Sleep -Seconds 2
    $retryCount++
}

if (-not $nodeReady) {
    Write-Host "`nBlockchain node timed out!" -ForegroundColor Red
    exit 1
}

# 3. Deploy Smart Contract
Write-Host "Deploying Smart Contract V2..." -ForegroundColor Yellow
npx hardhat run scripts/deploy.js --network localhost

if ($LASTEXITCODE -ne 0) {
    Write-Host "Deployment failed! Please ensure Hardhat node is running and visible at http://127.0.0.1:8545" -ForegroundColor Red
    exit $LASTEXITCODE
}

# 4. Start Backend Server
Write-Host "Starting Backend Server..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "node server.js"
Write-Host "Application is running!" -ForegroundColor Green
Write-Host "Access it at: http://localhost:3000" -ForegroundColor Cyan
Write-Host "Press any key to close this window..." -ForegroundColor White
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
