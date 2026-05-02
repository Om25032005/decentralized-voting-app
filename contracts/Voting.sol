// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract Voting {
    // ===== Structs =====
    struct Candidate {
        uint256 id;
        string name;
        string description;
        string imageUrl;
        uint256 voteCount;
    }

    struct Election {
        uint256 id;
        string title;
        string description;
        uint256 startTime;
        uint256 endTime;
        bool active;
        uint256 candidateCount;
        uint256 totalVotes;
        address creator;
    }

    struct Voter {
        bool isRegistered;
        string name;
        string visibleId;
    }

    // ===== State Variables =====
    address public admin;
    uint256 public electionCount;
    uint256 public registeredVoterCount;

    // electionId => Election
    mapping(uint256 => Election) public elections;
    
    // electionId => candidateId => Candidate
    mapping(uint256 => mapping(uint256 => Candidate)) public candidates;
    
    // voterAddress => Voter
    mapping(address => Voter) public voters;
    
    // electionId => voterAddress => hasVoted
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    
    // electionId => voterAddress => candidateId they voted for
    mapping(uint256 => mapping(address => uint256)) public voterChoice;

    // ===== Events =====
    event ElectionCreated(uint256 indexed electionId, string title, address creator);
    event CandidateAdded(uint256 indexed electionId, uint256 candidateId, string name);
    event VoterRegistered(address indexed voter, string name);
    event VoteCast(uint256 indexed electionId, address indexed voter, uint256 candidateId);
    event ElectionToggled(uint256 indexed electionId, bool active);

    // ===== Modifiers =====
    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin can perform this action");
        _;
    }

    modifier electionExists(uint256 _electionId) {
        require(_electionId > 0 && _electionId <= electionCount, "Election does not exist");
        _;
    }

    modifier isRegisteredVoter() {
        require(voters[msg.sender].isRegistered, "You are not a registered voter");
        _;
    }

    // ===== Constructor =====
    constructor() {
        admin = msg.sender;
    }

    // ===== Admin Functions =====
    function createElection(
        string memory _title,
        string memory _description,
        uint256 _startTime,
        uint256 _endTime
    ) public onlyAdmin returns (uint256) {
        require(_endTime > _startTime, "End time must be after start time");
        
        electionCount++;
        elections[electionCount] = Election({
            id: electionCount,
            title: _title,
            description: _description,
            startTime: _startTime,
            endTime: _endTime,
            active: true,
            candidateCount: 0,
            totalVotes: 0,
            creator: msg.sender
        });

        emit ElectionCreated(electionCount, _title, msg.sender);
        return electionCount;
    }

    function addCandidate(
        uint256 _electionId,
        string memory _name,
        string memory _description,
        string memory _imageUrl
    ) public onlyAdmin electionExists(_electionId) {
        Election storage election = elections[_electionId];
        election.candidateCount++;
        
        candidates[_electionId][election.candidateCount] = Candidate({
            id: election.candidateCount,
            name: _name,
            description: _description,
            imageUrl: _imageUrl,
            voteCount: 0
        });

        emit CandidateAdded(_electionId, election.candidateCount, _name);
    }

    function toggleElection(uint256 _electionId) public onlyAdmin electionExists(_electionId) {
        elections[_electionId].active = !elections[_electionId].active;
        emit ElectionToggled(_electionId, elections[_electionId].active);
    }

    // ===== Voter Functions =====
    function registerVoter(string memory _name, string memory _visibleId) public {
        require(!voters[msg.sender].isRegistered, "Already registered");
        
        voters[msg.sender] = Voter({
            isRegistered: true,
            name: _name,
            visibleId: _visibleId
        });
        
        registeredVoterCount++;
        emit VoterRegistered(msg.sender, _name);
    }

    function castVote(uint256 _electionId, uint256 _candidateId) 
        public 
        isRegisteredVoter 
        electionExists(_electionId) 
    {
        Election storage election = elections[_electionId];
        
        require(election.active, "Election is not active");
        require(block.timestamp >= election.startTime, "Election has not started yet");
        require(block.timestamp <= election.endTime, "Election has ended");
        require(!hasVoted[_electionId][msg.sender], "You have already voted in this election");
        require(_candidateId > 0 && _candidateId <= election.candidateCount, "Invalid candidate");

        hasVoted[_electionId][msg.sender] = true;
        voterChoice[_electionId][msg.sender] = _candidateId;
        candidates[_electionId][_candidateId].voteCount++;
        election.totalVotes++;

        emit VoteCast(_electionId, msg.sender, _candidateId);
    }

    // ===== View Functions =====
    function getElection(uint256 _electionId) public view electionExists(_electionId) 
        returns (
            uint256 id, string memory title, string memory description,
            uint256 startTime, uint256 endTime, bool active,
            uint256 candidateCount, uint256 totalVotes, address creator
        ) 
    {
        Election storage e = elections[_electionId];
        return (e.id, e.title, e.description, e.startTime, e.endTime, e.active, e.candidateCount, e.totalVotes, e.creator);
    }

    function getCandidate(uint256 _electionId, uint256 _candidateId) public view 
        returns (uint256 id, string memory name, string memory description, string memory imageUrl, uint256 voteCount) 
    {
        Candidate storage c = candidates[_electionId][_candidateId];
        return (c.id, c.name, c.description, c.imageUrl, c.voteCount);
    }

    function getVoter(address _voter) public view 
        returns (bool isRegistered, string memory name, string memory visibleId) 
    {
        Voter storage v = voters[_voter];
        return (v.isRegistered, v.name, v.visibleId);
    }

    function hasVoterVoted(uint256 _electionId, address _voter) public view returns (bool) {
        return hasVoted[_electionId][_voter];
    }

    function getVoterChoice(uint256 _electionId, address _voter) public view returns (uint256) {
        require(hasVoted[_electionId][_voter], "Voter has not voted");
        return voterChoice[_electionId][_voter];
    }

    function getElectionStatus(uint256 _electionId) public view electionExists(_electionId) returns (string memory) {
        Election storage e = elections[_electionId];
        if (!e.active) return "Inactive";
        if (block.timestamp < e.startTime) return "Upcoming";
        if (block.timestamp > e.endTime) return "Ended";
        return "Active";
    }
}
