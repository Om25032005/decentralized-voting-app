const ethers = require('ethers');
const fs = require('fs');
const path = require('path');

const HARDHAT_URL = 'http://127.0.0.1:8545';
const SERVER_URL = 'http://127.0.0.1:3000';

async function runTest() {
    console.log("🧪 Starting Approval Synchronization Test...");

    // 1. Load Contract Data
    const contractPath = path.join(__dirname, '..', 'public', 'contract', 'VotingV2.json');
    if (!fs.existsSync(contractPath)) {
        console.error("❌ Contract JSON not found. Deploy first.");
        return;
    }
    const contractData = JSON.parse(fs.readFileSync(contractPath, 'utf8'));

    const provider = new ethers.JsonRpcProvider(HARDHAT_URL);
    const adminSigner = await provider.getSigner(0); // Account #0 (Admin)
    const voterSigner = await provider.getSigner(1); // Account #1 (Voter)
    const voterAddress = await voterSigner.getAddress();

    const contract = new ethers.Contract(contractData.address, contractData.abi, adminSigner);
    const voterContract = contract.connect(voterSigner);

    console.log(`Admin Status: Connected (${await adminSigner.getAddress()})`);
    console.log(`Voter Status: Connected (${voterAddress})`);

    // 2. Register via API only (Server vs Blockchain mismatch simulation)
    console.log("\nStep 1: Registering voter via API only...");
    const timestamp = Date.now();
    const regPayload = {
        name: "Sync Test Voter " + timestamp,
        visibleId: "S" + timestamp,
        email: `sync${timestamp}@example.com`,
        walletAddress: voterAddress,
        faceDescriptor: Array(128).fill(Math.random())
    };

    const response = await fetch(`${SERVER_URL}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(regPayload)
    });
    const data = await response.json();
    console.log("API Response:", data.success ? "✅ Success" : "❌ Failed: " + data.error);

    // 3. Verify Blockchain State (Expect: Not Registered)
    console.log("\nStep 2: Checking On-Chain state (Expecting NOT registered)...");
    const onChainVoter = await contract.getVoter(voterAddress);
    console.log(`On-Chain - isRegistered: ${onChainVoter.isRegistered}, isApproved: ${onChainVoter.isApproved}`);

    if (!onChainVoter.isRegistered) {
        console.log("✅ SUCCESS: Voter exists in database but NOT on-chain (Simulating the 'Gap')");
    } else {
        console.warn("⚠️ Voter already found on-chain. Test may be running on a dirty state.");
    }

    // 4. Register On-Chain
    console.log("\nStep 3: Performing On-Chain registration...");
    const regTx = await voterContract.registerVoter();
    await regTx.wait();
    console.log("✅ On-Chain registration complete.");

    // 5. Verify Blockchain State (Expect: Registered but NOT Approved)
    const onChainVoter2 = await contract.getVoter(voterAddress);
    console.log(`On-Chain - isRegistered: ${onChainVoter2.isRegistered}, isApproved: ${onChainVoter2.isApproved}`);
    if (onChainVoter2.isRegistered && !onChainVoter2.isApproved) {
        console.log("✅ SUCCESS: Voter is registered but pending admin approval.");
    }

    // 6. Perform Admin Approval On-Chain
    console.log("\nStep 4: Performing On-Chain approval...");
    const approveTx = await contract.approveVoter(voterAddress);
    await approveTx.wait();
    console.log("✅ On-Chain approval complete.");

    // 7. Final Verification
    const onChainVoter3 = await contract.getVoter(voterAddress);
    console.log(`On-Chain - isRegistered: ${onChainVoter3.isRegistered}, isApproved: ${onChainVoter3.isApproved}`);
    if (onChainVoter3.isApproved) {
        console.log("✅ SUCCESS: Full synchronization achieved!");
    } else {
        console.error("❌ FAILURE: Approval did not persist.");
    }
}

runTest().catch(err => {
    console.error("❌ Test Script Error:", err);
});
