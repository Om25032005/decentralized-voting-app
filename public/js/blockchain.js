// ===== Blockchain Module =====
// Handles Ethereum blockchain interactions via Ethers.js
// Supports MetaMask (if installed) with Hardhat fallback
// Compatible with VotingV2 contract

const BlockchainModule = (() => {
    let provider = null;
    let signer = null;
    let contract = null;
    let contractData = null;
    let currentAccount = null;
    let isConnected = false;
    let connectionMode = null; // 'metamask' or 'hardhat'

    // Hardhat local network config
    const HARDHAT_URL = 'http://127.0.0.1:8545';
    const HARDHAT_CHAIN_ID = 31337;
    const HARDHAT_CHAIN_ID_HEX = '0x7A69';
    const HARDHAT_NETWORK = {
        chainId: HARDHAT_CHAIN_ID_HEX,
        chainName: 'Hardhat Local',
        rpcUrls: [HARDHAT_URL],
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }
    };

    // Election phase enum mapping
    const PHASES = ['Registration', 'Voting', 'Ended', 'Certified'];
    const CATEGORIES = ['Local', 'State', 'National', 'Organization'];

    function hasMetaMask() {
        return typeof window.ethereum !== 'undefined' && window.ethereum.isMetaMask;
    }

    async function init() {
        try {
            // Try VotingV2 first, fallback to V1
            let response = await fetch('/contract/VotingV2.json');
            if (!response.ok) {
                response = await fetch('/contract/Voting.json');
            }
            if (!response.ok) {
                console.warn('Contract data not found. Deploy the contract first.');
                return false;
            }
            contractData = await response.json();
            console.log('📄 Contract data loaded:', contractData.address);

            if (hasMetaMask()) {
                window.ethereum.on('accountsChanged', handleAccountsChanged);
                window.ethereum.on('chainChanged', () => window.location.reload());
                console.log('🦊 MetaMask detected');
            }

            // AUTO-CONNECT: Set up a read-only provider for initial data loading
            try {
                provider = new ethers.JsonRpcProvider(HARDHAT_URL);
                contract = new ethers.Contract(contractData.address, contractData.abi, provider);
                console.log('⛏️ Initialized with read-only provider (Hardhat)');
            } catch (err) {
                console.warn('Could not connect to read-only provider:', err.message);
            }

            return true;
        } catch (err) {
            console.warn('Could not load contract data:', err.message);
            return false;
        }
    }

    function handleAccountsChanged(accounts) {
        if (accounts.length === 0) {
            isConnected = false;
            currentAccount = null;
            contract = null;
            signer = null;
            showToast('MetaMask disconnected', 'warning');
            updateWalletUI(false);
        } else if (accounts[0] !== currentAccount) {
            currentAccount = accounts[0];
            showToast(`Account changed to ${formatAddress(currentAccount)}`, 'info');
            initContract();
            updateWalletUI(true);
        }
    }

    async function initContract() {
        if (contractData && signer) {
            contract = new ethers.Contract(contractData.address, contractData.abi, signer);
        }
    }

    function updateWalletUI(connected) {
        const walletStatus = document.getElementById('walletStatus');
        if (!walletStatus) return;
        if (connected) {
            const modeIcon = connectionMode === 'metamask' ? '🦊' : '⛏️';
            walletStatus.classList.add('connected');
            walletStatus.innerHTML = `<div class="wallet-dot"></div><span>${modeIcon} ${formatAddress(currentAccount)}</span>`;
        } else {
            walletStatus.classList.remove('connected');
            walletStatus.innerHTML = `<div class="wallet-dot"></div><span>Connect Wallet</span>`;
        }
    }

    // ===== CONNECTION METHODS =====

    // Internal helper to get a specific signer based on role
    async function getSignerForAction(isVoter = false) {
        if (isVoter) {
            if (!hasMetaMask()) throw new Error('Voter actions require MetaMask. Please install MetaMask extension.');
            if (connectionMode !== 'metamask') {
                const conn = await connectMetaMask();
                if (!conn.success) throw new Error(`Voter connection failed: ${conn.error}`);
            }
            return signer;
        } else {
            // Admin action: always ensure Hardhat Account #0
            if (connectionMode !== 'hardhat' || currentAccount !== (await (await new ethers.JsonRpcProvider(HARDHAT_URL).listAccounts())[0].getAddress())) {
                const conn = await connectHardhat(0);
                if (!conn.success) throw new Error(`Admin connection failed: ${conn.error}`);
            }
            return signer;
        }
    }

    async function connectMetaMask() {
        try {
            if (!hasMetaMask()) {
                throw new Error('MetaMask not installed.');
            }
            const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
            if (accounts.length === 0) throw new Error('No accounts found.');

            const chainId = await window.ethereum.request({ method: 'eth_chainId' });
            if (chainId !== HARDHAT_CHAIN_ID_HEX) {
                try {
                    await window.ethereum.request({
                        method: 'wallet_switchEthereumChain',
                        params: [{ chainId: HARDHAT_CHAIN_ID_HEX }]
                    });
                } catch (switchError) {
                    if (switchError.code === 4902) {
                        await window.ethereum.request({
                            method: 'wallet_addEthereumChain',
                            params: [HARDHAT_NETWORK]
                        });
                    } else {
                        throw switchError;
                    }
                }
            }

            provider = new ethers.BrowserProvider(window.ethereum);
            signer = await provider.getSigner();
            currentAccount = await signer.getAddress();
            isConnected = true;
            connectionMode = 'metamask';
            await initContract();

            console.log(`🦊 MetaMask connected: ${currentAccount}`);
            return { success: true, address: currentAccount, mode: 'metamask' };
        } catch (err) {
            console.error('MetaMask error:', err);
            return { success: false, error: err.code === 4001 ? 'Connection rejected in MetaMask.' : err.message };
        }
    }

    async function connectHardhat(accountIndex = 0) {
        try {
            provider = new ethers.JsonRpcProvider(HARDHAT_URL);
            const accounts = await provider.listAccounts();
            if (accounts.length === 0) throw new Error('No accounts. Is Hardhat running?');

            signer = accounts[accountIndex];
            currentAccount = await signer.getAddress();
            isConnected = true;
            connectionMode = 'hardhat';
            await initContract();

            console.log(`⛏️ Hardhat connected (Account #${accountIndex}): ${currentAccount}`);
            return { success: true, address: currentAccount, mode: 'hardhat' };
        } catch (err) {
            console.error('Hardhat error:', err);
            return { success: false, error: err.message };
        }
    }

    async function connectWallet(accountIndex = 0) {
        // Legacy support - defaults to Hardhat for Admin (0) and tries MetaMask for others
        if (hasMetaMask() && accountIndex !== 0) {
            const result = await connectMetaMask();
            if (result.success) { updateWalletUI(true); return result; }
        }
        const result = await connectHardhat(accountIndex);
        if (result.success) updateWalletUI(true);
        return result;
    }

    // ===== VotingV2 CONTRACT FUNCTIONS =====

    async function createElection(title, description, category, startTime, endTime, requiresWhitelist = false) {
        try {
            const activeSigner = await getSignerForAction(false); // Force Admin Signer
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            showToast('Creating election via Hardhat (Admin)...', 'info');
            const tx = await activeContract.createElection(title, description, category, startTime, endTime, requiresWhitelist);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function addCandidate(electionId, name, description, imageUrl = '', party = '') {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            showToast('Adding candidate via Hardhat...', 'info');
            const tx = await activeContract.addCandidate(electionId, name, description, imageUrl, party);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function registerVoter() {
        try {
            const activeSigner = await getSignerForAction(true); // Force Voter Signer (MetaMask)
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            showToast('Please confirm registration in MetaMask...', 'info');
            const tx = await activeContract.registerVoter();
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function castVote(electionId, candidateId) {
        try {
            const activeSigner = await getSignerForAction(true); // Force Voter Signer (MetaMask)
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            showToast('Please confirm your vote in MetaMask...', 'info');
            const tx = await activeContract.castVote(electionId, candidateId);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function approveVoter(voterAddress) {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            showToast('Approving voter via Hardhat...', 'info');
            const tx = await activeContract.approveVoter(voterAddress);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function suspendVoter(voterAddress) {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            const tx = await activeContract.suspendVoter(voterAddress);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function setElectionPhase(electionId, phase) {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            const tx = await activeContract.setElectionPhase(electionId, phase);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function toggleElection(electionId) {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            const tx = await activeContract.toggleElection(electionId);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function emergencyPause(reason) {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            const tx = await activeContract.emergencyPause(reason);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function emergencyUnpause() {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            const tx = await activeContract.emergencyUnpause();
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    // ===== VIEW FUNCTIONS =====

    async function getElection(electionId) {
        try {
            // Read actions can use standard contract (provider only)
            const basic = await contract.getElectionBasic(electionId);
            const extra = await contract.getElectionExtra(electionId);
            return {
                id: Number(basic[0]),
                title: basic[1],
                description: basic[2],
                startTime: Number(basic[3]),
                endTime: Number(basic[4]),
                active: basic[5],
                candidateCount: Number(basic[6]),
                totalVotes: Number(basic[7]),
                creator: extra[0],
                phase: PHASES[Number(extra[1])] || 'Unknown',
                phaseId: Number(extra[1]),
                category: CATEGORIES[Number(extra[2])] || 'Unknown',
                categoryId: Number(extra[2]),
                requiresWhitelist: extra[3],
                registeredVoterCount: Number(extra[4])
            };
        } catch (err) {
            console.error('Get election error:', err);
            return null;
        }
    }

    async function whitelistVoter(electionId, voterAddress) {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            showToast('Whitelisting voter via Hardhat...', 'info');
            const tx = await activeContract.whitelistVoter(electionId, voterAddress);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function batchWhitelistVoters(electionId, voterAddresses) {
        try {
            const activeSigner = await getSignerForAction(false);
            const activeContract = new ethers.Contract(contractData.address, contractData.abi, activeSigner);

            showToast(`Whitelisting ${voterAddresses.length} voters via Hardhat...`, 'info');
            const tx = await activeContract.batchWhitelistVoters(electionId, voterAddresses);
            const receipt = await tx.wait();
            return { success: true, txHash: receipt.hash };
        } catch (err) {
            return { success: false, error: parseError(err) };
        }
    }

    async function isVoterWhitelisted(electionId, voterAddress) {
        try {
            if (!contract) return false;
            return await contract.isVoterWhitelisted(electionId, voterAddress);
        } catch { return false; }
    }

    async function getAllElections() {
        try {
            if (!contract) throw new Error('Contract not initialized');
            const count = await contract.electionCount();
            const elections = [];
            for (let i = 1; i <= Number(count); i++) {
                const election = await getElection(i);
                if (election) {
                    const now = Math.floor(Date.now() / 1000);
                    if (!election.active) election.status = 'Inactive';
                    else if (election.phase === 'Certified') election.status = 'Certified';
                    else if (election.phase === 'Ended') election.status = 'Ended';
                    else if (election.phase === 'Registration') election.status = 'Registration';
                    else if (now < election.startTime) election.status = 'Upcoming';
                    else if (now > election.endTime) election.status = 'Ended';
                    else election.status = 'Active';
                    elections.push(election);
                }
            }
            return elections;
        } catch (err) {
            console.error('Get elections error:', err);
            return [];
        }
    }

    async function getCandidates(electionId) {
        try {
            if (!contract) throw new Error('Contract not initialized');
            const election = await getElection(electionId);
            if (!election) return [];
            const candidates = [];
            for (let i = 1; i <= election.candidateCount; i++) {
                const c = await contract.getCandidate(electionId, i);
                candidates.push({
                    id: Number(c[0]),
                    name: c[1],
                    description: c[2],
                    imageUrl: c[3],
                    party: c[4],
                    voteCount: Number(c[5]),
                    active: c[6]
                });
            }
            return candidates;
        } catch (err) {
            console.error('Get candidates error:', err);
            return [];
        }
    }

    async function hasVoterVoted(electionId) {
        try {
            if (!contract || !currentAccount) return false;
            return await contract.hasVoterVoted(electionId, currentAccount);
        } catch { return false; }
    }

    async function isVoterRegistered() {
        try {
            if (!contract || !currentAccount) return false;
            const v = await contract.getVoter(currentAccount);
            return v[0];
        } catch { return false; }
    }

    async function isVoterApproved() {
        try {
            if (!contract || !currentAccount) return { isRegistered: false, isApproved: false };
            const v = await contract.getVoter(currentAccount);
            return {
                isRegistered: v[0],
                isApproved: v[1]
            };
        } catch { return { isRegistered: false, isApproved: false }; }
    }

    async function getVoterInfo() {
        try {
            if (!contract || !currentAccount) return null;
            const v = await contract.getVoter(currentAccount);
            return {
                isRegistered: v[0],
                isApproved: v[1],
                registrationTime: Number(v[2])
            };
        } catch { return null; }
    }

    async function getVoter(address) {
        try {
            if (!contract) return { isRegistered: false, isApproved: false };
            const v = await contract.getVoter(address);
            return {
                isRegistered: v[0],
                isApproved: v[1],
                registrationTime: Number(v[2])
            };
        } catch (err) {
            console.warn(`Chain check failed for ${address}:`, err);
            return { isRegistered: false, isApproved: false };
        }
    }

    async function isAdmin() {
        try {
            if (!contract || !currentAccount) return false;
            const DEFAULT_ADMIN_ROLE = '0x0000000000000000000000000000000000000000000000000000000000000000';
            return await contract.hasRole(DEFAULT_ADMIN_ROLE, currentAccount);
        } catch { return false; }
    }

    async function isElectionManager() {
        try {
            if (!contract || !currentAccount) return false;
            const ELECTION_MANAGER = await contract.ELECTION_MANAGER();
            return await contract.hasRole(ELECTION_MANAGER, currentAccount);
        } catch { return false; }
    }

    async function getVoterCount() {
        try {
            if (!contract) return 0;
            return Number(await contract.registeredVoterCount());
        } catch { return 0; }
    }

    async function isPaused() {
        try {
            if (!contract) return false;
            return await contract.paused();
        } catch { return false; }
    }

    function parseError(err) {
        const msg = err.message || err.toString();
        if (err.code === 4001 || msg.includes('user rejected'))
            return 'Transaction rejected in MetaMask';
        if (msg.includes('Only admin') || msg.includes('AccessControl'))
            return 'You do not have permission for this action';
        if (msg.includes('Already registered')) return 'You are already registered';
        if (msg.includes('not a registered voter') || msg.includes('Not a registered'))
            return 'You must register as a voter first';
        if (msg.includes('not yet approved'))
            return 'Your registration is pending admin approval';
        if (msg.includes('already voted')) return 'You have already voted';
        if (msg.includes('not active')) return 'This election is not active';
        if (msg.includes('not started')) return 'This election has not started yet';
        if (msg.includes('has ended')) return 'This election has ended';
        if (msg.includes('Invalid candidate')) return 'Invalid candidate selection';
        if (msg.includes('not in voting phase')) return 'Election is not in voting phase';
        if (msg.includes('Not whitelisted')) return 'You are not whitelisted for this election';
        if (msg.includes('Pausable: paused')) return 'System is paused for maintenance';
        if (msg.includes('NETWORK_ERROR') || msg.includes('could not detect network'))
            return 'Cannot connect to blockchain. Is Hardhat running?';
        return msg.split('(')[0].trim();
    }

    async function switchAccount(index) {
        return await connectHardhat(index);
    }

    return {
        init, connectWallet, connectMetaMask, connectHardhat, switchAccount, hasMetaMask,
        createElection, addCandidate, registerVoter, castVote,
        approveVoter, suspendVoter, setElectionPhase, toggleElection,
        emergencyPause, emergencyUnpause,
        getElection, getAllElections, getCandidates,
        hasVoterVoted, isVoterRegistered, isVoterApproved, getVoterInfo, getVoter,
        isAdmin, isElectionManager, getVoterCount, isPaused,
        whitelistVoter, batchWhitelistVoters, isVoterWhitelisted,
        PHASES, CATEGORIES,
        get currentAccount() { return currentAccount; },
        get isConnected() { return isConnected; },
        get connectionMode() { return connectionMode; },
        get contractAddress() { return contractData?.address; }
    };
})();
// ===== Global Compatibility =====
window.connectWithMetaMask = BlockchainModule.connectMetaMask;
window.connectWithHardhat = BlockchainModule.connectHardhat;
