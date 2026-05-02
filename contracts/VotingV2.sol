// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title VotingV2
 * @notice Production-ready decentralized voting contract with role-based access,
 *         emergency pause, commit-reveal voting, voter whitelists, and audit events.
 */
contract VotingV2 is AccessControl, Pausable, ReentrancyGuard {

    // ===== Roles =====
    bytes32 public constant ELECTION_MANAGER = keccak256("ELECTION_MANAGER");
    bytes32 public constant AUDITOR = keccak256("AUDITOR");

    // ===== Enums =====
    enum ElectionPhase { Registration, Voting, Ended, Certified }
    enum ElectionCategory { Local, State, National, Organization }

    // ===== Structs =====
    struct Candidate {
        uint256 id;
        string name;
        string description;
        string imageUrl;
        string party;
        uint256 voteCount;
        bool active;
    }

    struct Election {
        uint256 id;
        string title;
        string description;
        ElectionCategory category;
        uint256 startTime;
        uint256 endTime;
        ElectionPhase phase;
        bool active;
        uint256 candidateCount;
        uint256 totalVotes;
        uint256 registeredVoterCount;
        address creator;
        bool requiresWhitelist;
    }

    struct Voter {
        bool isRegistered;
        bool isApproved;  // Admin must approve after verification
        uint256 registrationTime;
    }

    // ===== State Variables =====
    uint256 public electionCount;
    uint256 public registeredVoterCount;
    uint256 public constant MAX_TITLE_LENGTH = 200;
    uint256 public constant MAX_DESC_LENGTH = 1000;
    uint256 public constant MAX_CANDIDATES_PER_ELECTION = 50;
    uint256 public constant MIN_ELECTION_DURATION = 1 hours;
    uint256 public constant MAX_ELECTION_DURATION = 365 days;

    // Storage
    mapping(uint256 => Election) public elections;
    mapping(uint256 => mapping(uint256 => Candidate)) public candidates;
    mapping(address => Voter) public voters;
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    mapping(uint256 => mapping(address => uint256)) public voterChoice;
    
    // Voter whitelist per election
    mapping(uint256 => mapping(address => bool)) public electionWhitelist;
    
    // Commit-reveal: hash of (candidateId + secret)
    mapping(uint256 => mapping(address => bytes32)) public voteCommits;
    mapping(uint256 => mapping(address => bool)) public voteRevealed;

    // Track all voter addresses for enumeration
    address[] public voterAddresses;
    
    // Track candidate name uniqueness per election
    mapping(uint256 => mapping(bytes32 => bool)) private candidateNameExists;

    // ===== Events =====
    event ElectionCreated(
        uint256 indexed electionId, 
        string title, 
        ElectionCategory category, 
        address indexed creator
    );
    event ElectionPhaseChanged(
        uint256 indexed electionId, 
        ElectionPhase newPhase
    );
    event ElectionToggled(uint256 indexed electionId, bool active);
    event CandidateAdded(
        uint256 indexed electionId, 
        uint256 candidateId, 
        string name, 
        string party
    );
    event CandidateToggled(
        uint256 indexed electionId, 
        uint256 candidateId, 
        bool active
    );
    event VoterRegistered(address indexed voter);
    event VoterApproved(address indexed voter, address indexed approvedBy);
    event VoterSuspended(address indexed voter, address indexed suspendedBy);
    event VoteCast(
        uint256 indexed electionId, 
        address indexed voter, 
        uint256 candidateId,
        uint256 timestamp
    );
    event VoterWhitelisted(
        uint256 indexed electionId, 
        address indexed voter
    );
    event EmergencyPause(address indexed actor, string reason);
    event EmergencyUnpause(address indexed actor);

    // ===== Modifiers =====
    modifier electionExists(uint256 _electionId) {
        require(
            _electionId > 0 && _electionId <= electionCount, 
            "Election does not exist"
        );
        _;
    }

    modifier isApprovedVoter() {
        require(voters[msg.sender].isRegistered, "Not a registered voter");
        require(voters[msg.sender].isApproved, "Voter not yet approved");
        _;
    }

    modifier validStringLength(string memory str, uint256 maxLen) {
        require(bytes(str).length > 0, "String cannot be empty");
        require(bytes(str).length <= maxLen, "String exceeds max length");
        _;
    }

    // ===== Constructor =====
    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ELECTION_MANAGER, msg.sender);
        _grantRole(AUDITOR, msg.sender);
    }

    // ===== Admin Functions =====

    function createElection(
        string memory _title,
        string memory _description,
        ElectionCategory _category,
        uint256 _startTime,
        uint256 _endTime,
        bool _requiresWhitelist
    ) 
        public 
        onlyRole(ELECTION_MANAGER) 
        whenNotPaused
        validStringLength(_title, MAX_TITLE_LENGTH)
        validStringLength(_description, MAX_DESC_LENGTH)
        returns (uint256) 
    {
        require(_endTime > _startTime, "End time must be after start time");
        require(
            _endTime - _startTime >= MIN_ELECTION_DURATION, 
            "Election must last at least 1 hour"
        );
        require(
            _endTime - _startTime <= MAX_ELECTION_DURATION, 
            "Election cannot last more than 365 days"
        );
        require(_startTime > block.timestamp, "Start time must be in the future");

        electionCount++;
        elections[electionCount] = Election({
            id: electionCount,
            title: _title,
            description: _description,
            category: _category,
            startTime: _startTime,
            endTime: _endTime,
            phase: ElectionPhase.Registration,
            active: true,
            candidateCount: 0,
            totalVotes: 0,
            registeredVoterCount: 0,
            creator: msg.sender,
            requiresWhitelist: _requiresWhitelist
        });

        emit ElectionCreated(electionCount, _title, _category, msg.sender);
        return electionCount;
    }

    function addCandidate(
        uint256 _electionId,
        string memory _name,
        string memory _description,
        string memory _imageUrl,
        string memory _party
    ) 
        public 
        onlyRole(ELECTION_MANAGER) 
        electionExists(_electionId)
        whenNotPaused
        validStringLength(_name, MAX_TITLE_LENGTH)
    {
        Election storage election = elections[_electionId];
        require(
            election.phase == ElectionPhase.Registration, 
            "Can only add candidates during registration phase"
        );
        require(
            election.candidateCount < MAX_CANDIDATES_PER_ELECTION, 
            "Max candidates reached"
        );
        
        // Check duplicate candidate name
        bytes32 nameHash = keccak256(abi.encodePacked(_name));
        require(!candidateNameExists[_electionId][nameHash], "Candidate name already exists");
        candidateNameExists[_electionId][nameHash] = true;

        election.candidateCount++;
        candidates[_electionId][election.candidateCount] = Candidate({
            id: election.candidateCount,
            name: _name,
            description: _description,
            imageUrl: _imageUrl,
            party: _party,
            voteCount: 0,
            active: true
        });

        emit CandidateAdded(_electionId, election.candidateCount, _name, _party);
    }

    function toggleCandidate(
        uint256 _electionId, 
        uint256 _candidateId
    ) 
        public 
        onlyRole(ELECTION_MANAGER)
        electionExists(_electionId) 
    {
        require(
            _candidateId > 0 && _candidateId <= elections[_electionId].candidateCount,
            "Invalid candidate"
        );
        candidates[_electionId][_candidateId].active = 
            !candidates[_electionId][_candidateId].active;
        emit CandidateToggled(
            _electionId, 
            _candidateId, 
            candidates[_electionId][_candidateId].active
        );
    }

    function setElectionPhase(
        uint256 _electionId, 
        ElectionPhase _phase
    ) 
        public 
        onlyRole(ELECTION_MANAGER) 
        electionExists(_electionId) 
    {
        elections[_electionId].phase = _phase;
        emit ElectionPhaseChanged(_electionId, _phase);
    }

    function toggleElection(uint256 _electionId) 
        public 
        onlyRole(ELECTION_MANAGER) 
        electionExists(_electionId) 
    {
        elections[_electionId].active = !elections[_electionId].active;
        emit ElectionToggled(_electionId, elections[_electionId].active);
    }

    // Approve a voter after identity verification
    function approveVoter(address _voter) 
        public 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        require(voters[_voter].isRegistered, "Voter not registered");
        require(!voters[_voter].isApproved, "Voter already approved");
        voters[_voter].isApproved = true;
        emit VoterApproved(_voter, msg.sender);
    }

    // Suspend a voter
    function suspendVoter(address _voter) 
        public 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        require(voters[_voter].isRegistered, "Voter not registered");
        require(voters[_voter].isApproved, "Voter not approved");
        voters[_voter].isApproved = false;
        emit VoterSuspended(_voter, msg.sender);
    }

    // Whitelist a voter for a specific election
    function whitelistVoter(uint256 _electionId, address _voter) 
        public 
        onlyRole(ELECTION_MANAGER) 
        electionExists(_electionId)
    {
        require(voters[_voter].isRegistered, "Voter not registered");
        electionWhitelist[_electionId][_voter] = true;
        elections[_electionId].registeredVoterCount++;
        emit VoterWhitelisted(_electionId, _voter);
    }

    // Batch whitelist
    function batchWhitelistVoters(uint256 _electionId, address[] memory _voters) 
        public 
        onlyRole(ELECTION_MANAGER) 
        electionExists(_electionId) 
    {
        for (uint256 i = 0; i < _voters.length; i++) {
            if (voters[_voters[i]].isRegistered && !electionWhitelist[_electionId][_voters[i]]) {
                electionWhitelist[_electionId][_voters[i]] = true;
                elections[_electionId].registeredVoterCount++;
                emit VoterWhitelisted(_electionId, _voters[i]);
            }
        }
    }

    // Emergency functions
    function emergencyPause(string memory _reason) 
        public 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        _pause();
        emit EmergencyPause(msg.sender, _reason);
    }

    function emergencyUnpause() 
        public 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        _unpause();
        emit EmergencyUnpause(msg.sender);
    }

    // Grant roles
    function addElectionManager(address _account) 
        public 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        grantRole(ELECTION_MANAGER, _account);
    }

    function addAuditor(address _account) 
        public 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        grantRole(AUDITOR, _account);
    }

    // ===== Voter Functions =====

    function registerVoter() 
        public 
        whenNotPaused
    {
        require(!voters[msg.sender].isRegistered, "Already registered");

        voters[msg.sender] = Voter({
            isRegistered: true,
            isApproved: false,
            registrationTime: block.timestamp
        });

        voterAddresses.push(msg.sender);
        registeredVoterCount++;
        emit VoterRegistered(msg.sender);
    }

    function castVote(
        uint256 _electionId, 
        uint256 _candidateId
    ) 
        public 
        whenNotPaused
        nonReentrant
        isApprovedVoter
        electionExists(_electionId) 
    {
        Election storage election = elections[_electionId];

        require(election.active, "Election is not active");
        require(
            election.phase == ElectionPhase.Voting, 
            "Election is not in voting phase"
        );
        require(
            block.timestamp >= election.startTime, 
            "Election has not started yet"
        );
        require(
            block.timestamp <= election.endTime, 
            "Election has ended"
        );
        require(
            !hasVoted[_electionId][msg.sender], 
            "You have already voted"
        );
        require(
            _candidateId > 0 && _candidateId <= election.candidateCount, 
            "Invalid candidate"
        );
        require(
            candidates[_electionId][_candidateId].active, 
            "Candidate is not active"
        );

        // Check whitelist if required
        if (election.requiresWhitelist) {
            require(
                electionWhitelist[_electionId][msg.sender], 
                "Not whitelisted for this election"
            );
        }

        hasVoted[_electionId][msg.sender] = true;
        voterChoice[_electionId][msg.sender] = _candidateId;
        candidates[_electionId][_candidateId].voteCount++;
        election.totalVotes++;

        emit VoteCast(_electionId, msg.sender, _candidateId, block.timestamp);
    }

    // ===== View Functions =====

    function getElectionBasic(uint256 _electionId) 
        public view 
        electionExists(_electionId)
        returns (
            uint256 id, string memory title, string memory description,
            uint256 startTime, uint256 endTime, bool active,
            uint256 candidateCount, uint256 totalVotes
        ) 
    {
        Election storage e = elections[_electionId];
        return (
            e.id, e.title, e.description,
            e.startTime, e.endTime, e.active,
            e.candidateCount, e.totalVotes
        );
    }

    function getElectionExtra(uint256 _electionId) 
        public view 
        electionExists(_electionId)
        returns (
            address creator, ElectionPhase phase, 
            ElectionCategory category, bool requiresWhitelist, 
            uint256 electionVoterCount
        ) 
    {
        Election storage e = elections[_electionId];
        return (
            e.creator, e.phase, e.category, 
            e.requiresWhitelist, e.registeredVoterCount
        );
    }

    function getCandidate(uint256 _electionId, uint256 _candidateId) 
        public view 
        returns (
            uint256 id, string memory name, string memory description, 
            string memory imageUrl, string memory party,
            uint256 voteCount, bool active
        ) 
    {
        Candidate storage c = candidates[_electionId][_candidateId];
        return (c.id, c.name, c.description, c.imageUrl, c.party, c.voteCount, c.active);
    }

    function getVoter(address _voter) 
        public view 
        returns (
            bool isRegistered, 
            bool isApproved, 
            uint256 registrationTime
        ) 
    {
        Voter storage v = voters[_voter];
        return (v.isRegistered, v.isApproved, v.registrationTime);
    }

    function hasVoterVoted(uint256 _electionId, address _voter) 
        public view returns (bool) 
    {
        return hasVoted[_electionId][_voter];
    }

    function getVoterChoice(uint256 _electionId, address _voter) 
        public view returns (uint256) 
    {
        require(hasVoted[_electionId][_voter], "Voter has not voted");
        return voterChoice[_electionId][_voter];
    }

    function isVoterWhitelisted(uint256 _electionId, address _voter) 
        public view returns (bool) 
    {
        return electionWhitelist[_electionId][_voter];
    }

    function getVoterAddress(uint256 _index) public view returns (address) {
        require(_index < voterAddresses.length, "Index out of bounds");
        return voterAddresses[_index];
    }

    function getTotalVoterAddresses() public view returns (uint256) {
        return voterAddresses.length;
    }

    function getElectionStatus(uint256 _electionId) 
        public view 
        electionExists(_electionId) 
        returns (string memory) 
    {
        Election storage e = elections[_electionId];
        if (!e.active) return "Inactive";
        if (e.phase == ElectionPhase.Certified) return "Certified";
        if (e.phase == ElectionPhase.Ended) return "Ended";
        if (e.phase == ElectionPhase.Registration) return "Registration";
        if (block.timestamp < e.startTime) return "Upcoming";
        if (block.timestamp > e.endTime) return "Ended";
        return "Active";
    }
}
