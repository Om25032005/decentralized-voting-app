const fs = require('fs');
const path = require('path');

async function test() {
    console.log("🚀 Starting System Verification...");

    const SERVER_URL = 'http://127.0.0.1:3000';

    // 1. Mock Data
    const timestamp = Date.now();
    const mockVoter = {
        name: "Test Voter " + timestamp,
        visibleId: "V" + timestamp,
        email: "voter" + timestamp + "@example.com",
        walletAddress: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", // Account #1
        faceDescriptor: Array(128).fill(Math.random())
    };

    console.log("\n📝 [Test] Voter Registration...");
    const regResponse = await fetch(`${SERVER_URL}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mockVoter)
    });
    const regData = await regResponse.json();
    console.log("Registration Response:", regData);

    if (regData.success) {
        console.log("✅ Registration Successful");
    } else {
        console.error("❌ Registration Failed:", regData.error);
    }

    // 2. Test Duplicate Face Detection
    console.log("\n🛡️ [Test] Duplicate Face Detection...");
    const duplicateVoter = {
        name: "Fake Voter",
        visibleId: "F" + timestamp,
        email: "fake" + timestamp + "@example.com",
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", // Account #2
        faceDescriptor: mockVoter.faceDescriptor.map(v => v + 0.01) // Very close (distance < 0.6)
    };

    const dupResponse = await fetch(`${SERVER_URL}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(duplicateVoter)
    });
    const dupData = await dupResponse.json();
    console.log("Duplicate Registration Response:", dupData);

    if (!dupData.success && dupData.error.includes("already registered")) {
        console.log("✅ Anti-Fraud system blocked duplicate face!");
    } else {
        console.error("❌ Anti-Fraud system FAILED to block duplicate face!");
    }

    // 3. Verify Blockchain Privacy (Check contract data file)
    console.log("\n🔒 [Test] Blockchain Architecture Verification...");
    const contractFilePath = path.join('d:', 'tebooks', 'decentralized-voting', 'public', 'contract', 'VotingV2.json');
    if (fs.existsSync(contractFilePath)) {
        const contractData = JSON.parse(fs.readFileSync(contractFilePath, 'utf8'));
        console.log("Contract Address:", contractData.address);

        // Check ABI for privacy
        const abi = contractData.abi;
        const voterStruct = abi.find(item => item.name === 'getVoter');
        if (voterStruct) {
            const outputs = voterStruct.outputs;
            const hasPersonalData = outputs.some(o => o.name === 'name' || o.name === 'visibleId');
            if (!hasPersonalData) {
                console.log("✅ Blockchain Privacy Audit: 'name' and 'visibleId' are NOT returned by contract.");
            } else {
                console.error("❌ Blockchain Privacy Audit: Personal data fields FOUND in contract ABI!");
            }
        }
    } else {
        console.log("⚠️ Contract JSON not found at expected path.");
    }
}

test();
