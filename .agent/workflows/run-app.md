---
description: how to run the production-ready decentralized voting application
---

To run the application, you need to start the blockchain node, deploy the contract, and then start the backend server.

### 1. Start the Local Blockchain Node
// turbo
```powershell
npx hardhat node
```
*Note: Keep this running in its own terminal.*

### 2. Deploy the Smart Contract
// turbo
```powershell
npx hardhat run scripts/deploy.js --network localhost
```
*Note: Run this in a new terminal once the node is started.*

### 3. Start the Backend Server
// turbo
```powershell
node server.js
```
*Note: Keep this running in its own terminal.*

### 4. Access the Application
Open your browser and navigate to:
[http://localhost:3000](http://localhost:3000)

### Troubleshooting
- If you see a "Port already in use" error, run:
  `Get-NetTCPConnection -LocalPort 3000, 8545 | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`
- Ensure you have your `.env` file configured with the correct secrets (see `.env.example`).
