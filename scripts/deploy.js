const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
    const [deployer] = await hre.ethers.getSigners();
    console.log(`\n🚀 Deploying VotingV2 contract...`);
    console.log(`   Deployer: ${deployer.address}`);

    // Deploy VotingV2
    const VotingV2 = await hre.ethers.getContractFactory("VotingV2");
    const voting = await VotingV2.deploy();
    await voting.waitForDeployment();
    const contractAddress = await voting.getAddress();

    console.log(`   ✅ VotingV2 deployed to: ${contractAddress}`);

    // Save contract data for frontend
    const outputDir = path.join(__dirname, "..", "public", "contract");
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    // Get ABI from compiled artifacts
    const artifact = await hre.artifacts.readArtifact("VotingV2");

    const contractData = {
        address: contractAddress,
        abi: artifact.abi,
        deployer: deployer.address,
        network: hre.network.name,
        chainId: hre.network.config.chainId,
        deployedAt: new Date().toISOString()
    };

    fs.writeFileSync(
        path.join(outputDir, "VotingV2.json"),
        JSON.stringify(contractData, null, 2)
    );
    console.log(`   📄 Contract data saved to public/contract/VotingV2.json`);

    // ===== Create Demo Data =====
    console.log(`\n📊 Setting up demo data...`);

    // Create a demo election
    const now = Math.floor(Date.now() / 1000);
    const startTime = now + 10; // starts in 10 seconds
    const endTime = now + (7 * 24 * 60 * 60); // 7 days

    // Create election (with category and whitelist flag)
    const tx1 = await voting.createElection(
        "Student Council President 2026",
        "Vote for your student council president. Choose the candidate who best represents your values and vision for the campus community.",
        0, // ElectionCategory.Local
        startTime,
        endTime,
        false // no whitelist required
    );
    await tx1.wait();
    console.log(`   ✅ Demo election created`);

    // Add candidates with party info
    const candidateData = [
        {
            name: "Aarav Sharma",
            desc: "Promises to improve campus facilities, expand scholarship programs, and create more inclusive social events.",
            party: "Progressive Alliance"
        },
        {
            name: "Priya Patel",
            desc: "Focuses on academic excellence, research funding, and strengthening industry partnerships for better placements.",
            party: "Future Forward"
        },
        {
            name: "Rahul Verma",
            desc: "Advocates for mental health resources, student welfare, and transparency in college administration decisions.",
            party: "Student Welfare Party"
        }
    ];

    for (const c of candidateData) {
        const tx = await voting.addCandidate(1, c.name, c.desc, "", c.party);
        await tx.wait();
        console.log(`   ✅ Candidate added: ${c.name} (${c.party})`);
    }

    // Set election to Voting phase
    const tx2 = await voting.setElectionPhase(1, 1); // ElectionPhase.Voting
    await tx2.wait();
    console.log(`   ✅ Election set to Voting phase`);

    console.log(`
╔══════════════════════════════════════════════════════╗
║   ✅ Deployment Complete!                            ║
║   📍 Contract: ${contractAddress}  ║
║   👤 Admin: ${deployer.address}  ║
║   🗳️  1 election + 3 candidates created             ║
║                                                      ║
║   Run 'node server.js' to launch the app.            ║
╚══════════════════════════════════════════════════════╝
    `);
}

main().catch((error) => {
    console.error("❌ Deployment failed:", error);
    process.exitCode = 1;
});
