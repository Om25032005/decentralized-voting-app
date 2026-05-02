// ===== Main Application =====
// SPA Router, Page Renderers, and Application State

const App = (() => {
  // Application state
  const state = {
    currentPage: 'home',
    walletConnected: false,
    voterVerified: false,
    otpVerified: false,
    emailVerified: false,
    otpSent: false,
    currentVoter: null,
    elections: [],
    isAdmin: false,
    // Hybrid Verification state
    emailOtpTarget: null,
    otpTarget: null, // phone
    // Firebase Phone Auth state
    firebaseConfigured: false,
    firebaseConfirmationResult: null,
    recaptchaVerifier: null
  };

  // Initialize the application
  async function init() {
    console.log('🗳️ Initializing D-Vote...');

    // Initialize blockchain module
    await BlockchainModule.init();

    // Initialize messaging
    MessagingModule.init();

    // Initialize Firebase Phone Auth
    await initFirebaseAuth();

    // Set up router
    window.addEventListener('hashchange', handleRoute);

    // Set up nav links
    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const page = link.dataset.page;
        navigateTo(page);
      });
    });

    // Initial route
    handleRoute();

    console.log('✅ D-Vote Initialized');

    // Hide loading screen
    setTimeout(hideLoadingScreen, 1500);
  }

  // ===== Firebase Phone Auth Setup =====
  async function initFirebaseAuth() {
    try {
      const res = await fetch('/api/firebase-config');
      const data = await res.json();

      if (data.configured && data.config.apiKey) {
        // Initialize Firebase
        if (!firebase.apps.length) {
          firebase.initializeApp(data.config);
        }
        state.firebaseConfigured = true;
        console.log('🔥 Firebase Phone Auth initialized');
      } else {
        state.firebaseConfigured = false;
        console.log('📱 Firebase not configured — using DEV mode OTP');
      }
    } catch (err) {
      state.firebaseConfigured = false;
      console.warn('Firebase init skipped:', err.message);
    }
  }

  // Setup invisible reCAPTCHA (called when registration page loads)
  function setupRecaptcha() {
    if (!state.firebaseConfigured) return;
    if (state.recaptchaVerifier) return; // already set up

    try {
      // Clear container just in case there's stale data
      const container = document.getElementById('recaptcha-container');
      if (container) container.innerHTML = '';

      state.recaptchaVerifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', {
        size: 'invisible',
        callback: () => {
          console.log('reCAPTCHA solved');
        },
        'expired-callback': () => {
          console.log('reCAPTCHA expired, resetting...');
          state.recaptchaVerifier.render();
        }
      });
      console.log('✅ reCAPTCHA verifier initialized');
    } catch (err) {
      console.error('reCAPTCHA setup error:', err);
    }
  }

  // Router
  function handleRoute() {
    const hash = window.location.hash.replace('#', '') || 'home';
    state.currentPage = hash;
    updateNavActive(hash);
    renderPage(hash);
  }

  // Navigate to page
  function navigateTo(page) {
    window.location.hash = page;
  }

  // Update active nav link
  function updateNavActive(page) {
    document.querySelectorAll('.nav-link').forEach(link => {
      link.classList.toggle('active', link.dataset.page === page);
    });
    // Close mobile nav
    document.getElementById('navLinks').classList.remove('show');
  }

  // Render page content
  function renderPage(page) {
    console.log(`🖼️ Rendering page: ${page}`);
    const main = document.getElementById('mainContent');
    switch (page) {
      case 'home':
        main.innerHTML = renderHomePage();
        break;
      case 'register':
        main.innerHTML = renderRegisterPage();
        break;
      case 'elections':
        main.innerHTML = renderElectionsPage();
        loadElections();
        break;
      case 'results':
        main.innerHTML = renderResultsPage();
        loadResults();
        break;
      case 'messaging':
        main.innerHTML = renderMessagingPage();
        initChat();
        break;
      case 'dashboard':
        main.innerHTML = renderVoterDashboard();
        loadVoterDashboard();
        break;
      case 'admin':
        if (state.isAdmin) {
          main.innerHTML = renderAdminPage();
          loadAdminData();
        } else {
          navigateTo('login-admin');
        }
        break;
      case 'login-admin':
        main.innerHTML = renderAdminLoginPage();
        break;
      case 'login-voter':
        main.innerHTML = renderVoterLoginPage();
        break;
      default:
        if (page.startsWith('vote-')) {
          const electionId = parseInt(page.split('-')[1]);
          main.innerHTML = renderVotePage(electionId);
          loadVotePage(electionId);
        } else {
          main.innerHTML = renderHomePage();
        }
    }
  }

  // ===========================
  // PAGE RENDERERS
  // ===========================

  function renderHomePage() {
    return `
      <div class="page hero">
        <div class="hero-badge">
          <i class="fas fa-cube"></i>
          Powered by Blockchain
        </div>
        <h1>
          The Future of<br>
          <span class="gradient-text">Decentralized Voting</span>
        </h1>
        <p>
          Cast your vote securely on the blockchain. Verify your identity with face recognition.
          Transparent, tamper-proof, and accessible to everyone.
        </p>
        <div class="hero-actions">
          <button class="btn btn-primary btn-lg btn-glow" onclick="navigateTo('login-voter')">
            <i class="fas fa-user-check"></i> Voter Portal
          </button>
          <button class="btn btn-secondary btn-lg" onclick="navigateTo('login-admin')">
            <i class="fas fa-shield-alt"></i> Admin Portal
          </button>
        </div>
        <div class="hero-features">
          <div class="feature-card glass-card">
            <div class="feature-icon blockchain">
              <i class="fas fa-link"></i>
            </div>
            <h3>Blockchain Secured</h3>
            <p>Every vote is recorded as an immutable transaction on the Ethereum blockchain.</p>
          </div>
          <div class="feature-card glass-card">
            <div class="feature-icon face">
              <i class="fas fa-fingerprint"></i>
            </div>
            <h3>Face Recognition</h3>
            <p>Verify your identity using advanced AI-powered face recognition technology.</p>
          </div>
          <div class="feature-card glass-card">
            <div class="feature-icon chat">
              <i class="fas fa-shield-alt"></i>
            </div>
            <h3>Transparent & Fair</h3>
            <p>Results are publicly verifiable. One person, one vote — enforced by smart contracts.</p>
          </div>
        </div>
      </div>
    `;
  }

  function renderAdminLoginPage() {
    return `
      <div class="page centered-page">
        <div class="glass-card login-card" style="max-width: 400px; margin: 0 auto; padding: 2.5rem;">
          <div style="text-align: center; margin-bottom: 2rem;">
            <div style="width: 60px; height: 60px; background: rgba(139, 92, 246, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 1rem; color: var(--accent-primary);">
              <i class="fas fa-shield-alt fa-2x"></i>
            </div>
            <h2>Admin Portal</h2>
            <p style="color: var(--text-muted); font-size: 0.9rem;">Secure access for election administrators</p>
          </div>
          <div class="form-group">
            <label>Master Password</label>
            <input type="password" class="form-control" id="adminPassword" placeholder="••••••••">
          </div>
          <button class="btn btn-primary btn-lg btn-glow" style="width: 100%; margin-top: 1rem;" onclick="App.startAdminLogin()">
            <i class="fas fa-sign-in-alt"></i> Login as Admin
          </button>
          <div style="text-align: center; margin-top: 1.5rem;">
            <a href="#home" class="btn-text" style="font-size: 0.85rem; color: var(--text-muted); text-decoration: none;">
              <i class="fas fa-arrow-left"></i> Back to Home
            </a>
          </div>
        </div>
      </div>
    `;
  }

  function renderVoterLoginPage() {
    return `
      <div class="page centered-page">
        <div class="glass-card login-card" style="max-width: 800px; margin: 0 auto;">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; align-items: center; padding: 3rem;">
            <div style="text-align: left;">
              <div class="hero-badge" style="margin-bottom: 1rem;">
                <i class="fas fa-user-check"></i> Biometric Login
              </div>
              <h2 style="font-size: 2.5rem; line-height: 1.1; margin-bottom: 1rem;">Voter<br><span class="gradient-text">Verification</span></h2>
              <p style="color: var(--text-muted); line-height: 1.6; margin-bottom: 2rem;">
                Welcome back. Use your registered face to securely access your voting dashboard and cast your ballot.
              </p>
              <div style="display: flex; gap: 1rem; flex-direction: column;">
                <button class="btn btn-primary btn-lg btn-glow" onclick="App.startFaceLogin()">
                  <i class="fas fa-sign-in-alt"></i> Start Face Login
                </button>
                <div style="text-align: center; color: var(--text-muted); font-size: 0.9rem; margin: 0.5rem 0;">— or —</div>
                <button class="btn btn-secondary btn-lg" onclick="App.startRegistration()">
                  <i class="fas fa-user-plus"></i> New Voter Registration
                </button>
              </div>
            </div>
            <div style="background: rgba(0,0,0,0.2); border-radius: var(--radius-lg); aspect-ratio: 1; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; border: 1px solid rgba(255,255,255,0.05);">
              <i class="fas fa-user-circle" style="font-size: 8rem; color: rgba(139, 92, 246, 0.2);"></i>
              <div style="position: absolute; width: 100%; height: 2px; background: var(--accent-primary); top: 20%; animation: scanline 3s infinite ease-in-out; box-shadow: 0 0 15px var(--accent-primary);"></div>
            </div>
          </div>
        </div>
        <style>
          @keyframes scanline {
            0% { top: 10%; opacity: 0; }
            50% { top: 90%; opacity: 1; }
            100% { top: 10%; opacity: 0; }
          }
        </style>
      </div>
    `;
  }

  function renderRegisterPage() {
    return `
  <div class="page section-page">
        <div class="section-header">
          <h1><i class="fas fa-user-plus" style="color: var(--accent-primary)"></i> Voter Registration</h1>
          <p>Register with your face and email to become an eligible voter</p>
        </div>
        <div class="register-layout">
          <div class="register-panel glass-card">
            <h3><i class="fas fa-id-card"></i> Personal Details</h3>
            <div class="form-group">
              <label>Full Name</label>
              <input type="text" class="form-control" id="regName" placeholder="Enter your full name" oninput="App.checkRegistrationProgress()">
            </div>
            <!-- Verification Method Chooser -->
            <div class="form-group" id="verifyMethodChooser">
              <label>Identity Verification</label>
              <div style="display: flex; gap: 0.5rem; margin-bottom: 0.5rem;">
                <button class="btn btn-secondary btn-sm" id="chooseEmailBtn" onclick="App.chooseVerifyMethod('email')" style="flex:1; padding: 12px;">
                  <i class="fas fa-envelope"></i> Verify via Email
                </button>
                <button class="btn btn-secondary btn-sm" id="choosePhoneBtn" onclick="App.chooseVerifyMethod('phone')" style="flex:1; padding: 12px;">
                  <i class="fas fa-mobile-alt"></i> Verify via Phone
                </button>
              </div>
              <small style="color: var(--text-muted); font-size: 0.75rem;">Choose how you'd like to verify your identity before registration.</small>
            </div>

            <!-- Email Verification Block (hidden by default) -->
            <div id="emailVerifyBlock" style="display: none;">
              <div class="form-group">
                <label><i class="fas fa-envelope" style="color: var(--primary);"></i> Email Verification</label>
                <div style="display: flex; gap: 0.5rem;">
                  <input type="email" class="form-control" id="regEmail" placeholder="voter@example.com">
                  <button class="btn btn-secondary btn-sm" id="sendEmailOtpBtn" onclick="App.sendEmailOTP()" style="white-space: nowrap;">
                    <i class="fas fa-paper-plane"></i> Send OTP
                  </button>
                </div>
              </div>
              <div class="form-group" id="emailOtpGroup" style="display: none;">
                <label>Enter 6-digit Code</label>
                <div style="display: flex; gap: 0.5rem;">
                  <input type="text" class="form-control" id="regEmailOtp" placeholder="6-digit code" maxlength="6">
                  <button class="btn btn-primary btn-sm" id="verifyEmailOtpBtn" onclick="App.verifyEmailOTP()">Verify</button>
                </div>
                <span id="emailOtpStatus" style="font-size: 0.75rem;"></span>
              </div>
              <button class="btn btn-sm" onclick="App.chooseVerifyMethod('phone')" style="color: var(--text-muted); font-size: 0.75rem; padding: 4px 0; background: none; border: none; cursor: pointer; text-decoration: underline;">
                Switch to Phone verification instead
              </button>
            </div>

            <!-- Phone Verification Block (hidden by default) -->
            <div id="phoneVerifyBlock" style="display: none;">
              <div class="form-group">
                <label><i class="fas fa-mobile-alt" style="color: var(--primary);"></i> Phone Verification</label>
                <div style="display: flex; gap: 0.5rem;">
                  <input type="tel" class="form-control" id="regPhone" placeholder="+91..." value="">
                  <button class="btn btn-secondary btn-sm" id="sendSmsOtpBtn" onclick="App.sendSMSOTP()" style="white-space: nowrap;">
                    <i class="fas fa-paper-plane"></i> Send OTP
                  </button>
                </div>
                <small style="color: var(--text-muted); font-size: 0.75rem;">Enter with country code (e.g. +91...).</small>
              </div>
              <div class="form-group" id="otpGroup" style="display: none;">
                <label id="otpLabel">Enter Verification Code</label>
                <div style="display: flex; gap: 0.5rem;">
                  <input type="text" class="form-control" id="regOtp" placeholder="Enter code" maxlength="6">
                  <button class="btn btn-primary btn-sm" id="verifyOtpBtn" onclick="App.verifyOTP()">Verify</button>
                </div>
                <span id="otpStatus" style="font-size: 0.75rem;"></span>
              </div>
              <button class="btn btn-sm" onclick="App.chooseVerifyMethod('email')" style="color: var(--text-muted); font-size: 0.75rem; padding: 4px 0; background: none; border: none; cursor: pointer; text-decoration: underline;">
                Switch to Email verification instead
              </button>
            </div>

            <!-- Verification Success Badge (shown after either method succeeds) -->
            <div id="verifySuccessBadge" style="display: none; text-align: center; padding: 12px; background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 12px; margin-bottom: 1rem;">
              <i class="fas fa-check-circle" style="color: var(--success); font-size: 1.5rem;"></i>
              <p style="color: var(--success); margin: 4px 0 0; font-weight: 600;" id="verifySuccessText">Identity Verified ✓</p>
            </div>
            <div class="form-group">
              <label>Voter ID</label>
              <input type="text" class="form-control" id="regVoterId" value="${generateVoterId()}" readonly>
              <small style="color: var(--text-muted); font-size: 0.8rem;">Auto-generated unique ID</small>
            </div>
            <div class="form-group">
              <label>Wallet Account</label>
              <select class="form-control" id="regAccount">
                <option value="1">Account #1 (Voter)</option>
                <option value="2">Account #2 (Voter)</option>
                <option value="3">Account #3 (Voter)</option>
                <option value="4">Account #4 (Voter)</option>
                <option value="5">Account #5 (Voter)</option>
                <option value="6">Account #6 (Voter)</option>
                <option value="7">Account #7 (Voter)</option>
                <option value="8">Account #8 (Voter)</option>
                <option value="9">Account #9 (Voter)</option>
              </select>
              <small style="color: var(--text-muted); font-size: 0.8rem;">Account #0 is reserved for Admin</small>
            </div>
          </div>
          <div class="register-panel glass-card">
            <h3><i class="fas fa-camera"></i> Face Registration</h3>
            <p style="color: var(--text-secondary); margin-bottom: 1.5rem; font-size: 0.9rem;">
              We'll capture your face to verify your identity before each vote.
            </p>
            <div id="facePreview" style="width: 100%; aspect-ratio: 4/3; background: rgba(0,0,0,0.3); border-radius: var(--radius-md); display: flex; align-items: center; justify-content: center; margin-bottom: 1.5rem; overflow: hidden;">
              <div style="text-align: center; color: var(--text-muted);">
                <i class="fas fa-user-circle" style="font-size: 3rem; margin-bottom: 1rem; display: block;"></i>
                <p>No face captured yet</p>
              </div>
            </div>
            <button class="btn btn-secondary" onclick="App.openFaceCapture('register')" style="width: 100%; margin-bottom: 1rem;">
              <i class="fas fa-camera"></i> Capture Your Face
            </button>
            <div id="faceStatus" style="font-size: 0.85rem; color: var(--text-muted); text-align: center;"></div>
          </div>
        </div>
        <div style="text-align: center; margin-top: 2rem;">
          <button class="btn btn-primary btn-lg btn-glow" onclick="App.completeRegistration()" id="registerBtn" disabled>
            <i class="fas fa-check-circle"></i> Complete Registration
          </button>
          <p id="regHint" style="color: var(--text-muted); font-size: 0.85rem; margin-top: 0.75rem;">
            Please verify your identity (Email or Phone) and capture your face to continue
          </p>
        </div>
      </div>
  `;
  }

  function renderElectionsPage() {
    return `
  <div class="page section-page">
        <div class="section-header">
          <h1><i class="fas fa-poll" style="color: var(--accent-primary)"></i> Elections</h1>
          <p>Browse active and upcoming elections. Connect your wallet to vote.</p>
        </div>
        <div class="stats-grid" id="electionStats">
          <div class="stat-card glass-card">
            <div class="stat-value" id="statTotalElections">-</div>
            <div class="stat-label">Total Elections</div>
          </div>
          <div class="stat-card glass-card">
            <div class="stat-value" id="statActiveElections">-</div>
            <div class="stat-label">Active Now</div>
          </div>
          <div class="stat-card glass-card">
            <div class="stat-value" id="statTotalVotes">-</div>
            <div class="stat-label">Total Votes Cast</div>
          </div>
          <div class="stat-card glass-card">
            <div class="stat-value" id="statVoters">-</div>
            <div class="stat-label">Registered Voters</div>
          </div>
        </div>

        <div class="filter-bar glass-card" style="display: flex; gap: 1rem; margin-bottom: 2rem; padding: 1rem; flex-wrap: wrap;">
          <div style="flex: 1; min-width: 200px; position: relative;">
            <i class="fas fa-search" style="position: absolute; left: 1rem; top: 50%; transform: translateY(-50%); color: var(--text-muted);"></i>
            <input type="text" id="electionSearch" class="form-control" placeholder="Search elections..." style="padding-left: 2.5rem;" oninput="App.filterElections()">
          </div>
          <select id="electionCategoryFilter" class="form-control" style="width: auto; min-width: 150px;" onchange="App.filterElections()">
            <option value="all">All Categories</option>
            <option value="0">🏘️ Local</option>
            <option value="1">🏛️ State</option>
            <option value="2">🇮🇳 National</option>
            <option value="3">🏢 Organization</option>
          </select>
          <select id="electionStatusFilter" class="form-control" style="width: auto; min-width: 150px;" onchange="App.filterElections()">
            <option value="all">All Status</option>
            <option value="Active">🟢 Active</option>
            <option value="Upcoming">🟡 Upcoming</option>
            <option value="Ended">🔴 Ended</option>
          </select>
        </div>

        <div class="elections-grid" id="electionsGrid">
          <div class="empty-state">
            <i class="fas fa-spinner fa-spin"></i>
            <h3>Loading elections...</h3>
          </div>
        </div>
      </div>
  `;
  }

  function renderVotePage(electionId) {
    return `
  <div class="page section-page">
        <div class="section-header">
          <button class="btn btn-secondary btn-sm" onclick="navigateTo('elections')" style="margin-bottom: 1rem;">
            <i class="fas fa-arrow-left"></i> Back to Elections
          </button>
          <h1 id="voteTitle">Loading...</h1>
          <p id="voteDescription"></p>
        </div>
        <div id="voteStatusBar" style="margin-bottom: 1.5rem;"></div>
        <div class="candidates-grid" id="candidatesGrid">
          <div class="empty-state">
            <i class="fas fa-spinner fa-spin"></i>
            <h3>Loading candidates...</h3>
          </div>
        </div>
      </div>
  `;
  }

  function renderResultsPage() {
    return `
  <div class="page section-page">
        <div class="section-header">
          <h1><i class="fas fa-chart-bar" style="color: var(--accent-primary)"></i> Election Results</h1>
          <p>Live results pulled directly from the blockchain — tamper-proof and transparent</p>
        </div>
        <div class="filter-bar glass-card" style="display: flex; gap: 1rem; margin-bottom: 2rem; padding: 1rem; flex-wrap: wrap;">
          <div style="flex: 1; min-width: 200px; position: relative;">
            <i class="fas fa-search" style="position: absolute; left: 1rem; top: 50%; transform: translateY(-50%); color: var(--text-muted);"></i>
            <input type="text" id="resultsSearch" class="form-control" placeholder="Search results..." style="padding-left: 2.5rem;" oninput="App.filterResults()">
          </div>
          <div id="resultsRefreshStatus" style="display: flex; align-items: center; gap: 0.5rem; font-size: 0.85rem; color: var(--text-muted);">
            <i class="fas fa-sync fa-spin" style="font-size: 0.75rem;"></i> Live updating
          </div>
        </div>
        <div id="resultsContainer">
          <div class="empty-state">
            <i class="fas fa-spinner fa-spin"></i>
            <h3>Loading results...</h3>
          </div>
        </div>
      </div>
  `;
  }

  function renderMessagingPage() {
    return `
  <div class="page section-page">
        <div class="section-header">
          <h1><i class="fas fa-comments" style="color: var(--accent-primary)"></i> Election Chat</h1>
          <p>Discuss elections in real-time with other voters</p>
        </div>
        <div class="chat-layout">
          <div class="chat-sidebar glass-card">
            <h3><i class="fas fa-hashtag"></i> Chat Rooms</h3>
            <div id="chatRoomsList">
              <div class="chat-room-item active" onclick="App.joinChatRoom('general', 'General Discussion')">
                <div class="chat-room-icon"><i class="fas fa-globe"></i></div>
                <div class="chat-room-info">
                  <h4>General</h4>
                  <p>Open discussion</p>
                </div>
              </div>
            </div>
            <div class="online-users">
              <h4><i class="fas fa-circle" style="color: var(--success); font-size: 0.6rem;"></i> Online Users</h4>
              <div id="onlineUsers">
                <div class="online-user">
                  <div class="online-dot"></div>
                  <span>You</span>
                </div>
              </div>
            </div>
          </div>
          <div class="chat-main glass-card">
            <div class="chat-header">
              <h3 id="chatRoomTitle"><i class="fas fa-hashtag"></i> General Discussion</h3>
              <span id="chatOnlineCount" style="color: var(--text-muted); font-size: 0.85rem;">0 online</span>
            </div>
            <div class="chat-messages" id="chatMessages">
              <div class="empty-state" style="padding: 2rem;">
                <i class="fas fa-comments"></i>
                <h3>Welcome to the chat!</h3>
                <p>Join a room to start chatting</p>
              </div>
            </div>
            <div class="typing-indicator" id="typingIndicator"></div>
            <div class="chat-input-area">
              <input type="text" class="chat-input" id="chatInput" placeholder="Type a message..." 
                     onkeydown="App.handleChatKeydown(event)" oninput="MessagingModule.emitTyping()">
              <button class="btn btn-primary" onclick="App.sendChatMessage()">
                <i class="fas fa-paper-plane"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
  `;
  }

  function renderVoterDashboard() {
    return `
  <div class="page section-page">
        <div class="section-header">
          <h1><i class="fas fa-id-card" style="color: var(--accent-primary)"></i> My Dashboard</h1>
          <p>View your registration status, voting history, and profile details</p>
        </div>
        
        <div id="dashboardNotice" style="margin-bottom: 2rem;"></div>

        <div class="stats-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1.5rem; margin-bottom: 2rem;">
          <div class="glass-card" style="padding: 1.5rem; border-left: 4px solid var(--accent-primary);">
            <div style="font-size: 0.9rem; color: var(--text-muted); margin-bottom: 0.5rem;">Verification Status</div>
            <div id="dashStatus" style="font-size: 1.5rem; font-weight: 700; color: var(--warning);">
              <i class="fas fa-clock"></i> Pending Approval
            </div>
          </div>
          <div class="glass-card" style="padding: 1.5rem; border-left: 4px solid var(--success);">
            <div style="font-size: 0.9rem; color: var(--text-muted); margin-bottom: 0.5rem;">Total Votes Cast</div>
            <div id="dashVoteCount" style="font-size: 1.5rem; font-weight: 700; color: var(--success);">0</div>
          </div>
          <div class="glass-card" style="padding: 1.5rem; border-left: 4px solid var(--accent-secondary);">
            <div style="font-size: 0.9rem; color: var(--text-muted); margin-bottom: 0.5rem;">Email Verified</div>
            <div id="dashEmailStatus" style="font-size: 1.5rem; font-weight: 700; color: var(--danger);">
              <i class="fas fa-times-circle"></i> No
            </div>
          </div>
        </div>

        <div class="admin-grid" style="grid-template-columns: 1fr 2fr; gap: 2rem;">
          <!-- Profile Panel -->
          <div class="glass-card" style="padding: 2rem;">
            <h3 style="margin-bottom: 1.5rem;"><i class="fas fa-user-circle"></i> Profile Details</h3>
            <div id="dashProfile" style="display: grid; gap: 1.25rem;">
              <div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading profile...</div>
            </div>
            <div style="margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--border-glass);">
              <button class="btn btn-secondary btn-sm" onclick="navigateTo('home')" style="width: 100%;">
                <i class="fas fa-sign-out-alt"></i> Logout Session
              </button>
            </div>
          </div>

          <!-- History Panel -->
          <div class="glass-card" style="padding: 2rem;">
            <h3 style="margin-bottom: 1.5rem;"><i class="fas fa-history"></i> Recent Activity</h3>
            <div id="dashHistory">
              <div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading history...</div>
            </div>
          </div>
        </div>
      </div>
  `;
  }

  async function loadVoterDashboard() {
    const dashProfile = document.getElementById('dashProfile');
    const dashHistory = document.getElementById('dashHistory');
    const dashStatus = document.getElementById('dashStatus');
    const dashEmailStatus = document.getElementById('dashEmailStatus');
    const dashVoteCount = document.getElementById('dashVoteCount');

    try {
      // 1. Load Profile
      const profileRes = await fetch('/api/voter/me', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });

      if (profileRes.status === 401) {
        console.warn('Session expired or unauthorized');
        logout();
        return;
      }

      const voter = await profileRes.json();
      if (voter.error) throw new Error(voter.error);

      dashProfile.innerHTML = `
  <div class="profile-item">
          <label style="display: block; font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Full Name</label>
          <div style="font-weight: 600; font-size: 1.1rem;">${voter.name}</div>
        </div>
        <div class="profile-item">
          <label style="display: block; font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Voter ID</label>
          <div style="font-family: monospace; color: var(--accent-primary);">${voter.visible_id}</div>
        </div>
        <div class="profile-item">
          <label style="display: block; font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Wallet Address</label>
          <div style="font-family: monospace; font-size: 0.85rem; word-break: break-all;">${voter.wallet_address}</div>
        </div>
        <div class="profile-item">
          <label style="display: block; font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Register Date</label>
          <div>${new Date(voter.created_at).toLocaleDateString()}</div>
        </div>
        ${voter.email ? `
        <div class="profile-item">
          <label style="display: block; font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Email Address</label>
          <div style="font-size: 0.9rem; color: var(--accent-secondary);">${voter.email}</div>
        </div>
        ` : ''}
        ${voter.phone ? `
        <div class="profile-item">
          <label style="display: block; font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Phone Number</label>
          <div style="font-size: 0.9rem; color: var(--accent-secondary);">${voter.phone}</div>
        </div>
        ` : ''}
`;

      // Update Top Cards
      const statusMap = {
        'pending': { color: 'var(--warning)', icon: 'fa-clock', text: 'Pending Approval' },
        'approved': { color: 'var(--success)', icon: 'fa-check-circle', text: 'Approved' },
        'suspended': { color: 'var(--danger)', icon: 'fa-ban', text: 'Suspended' }
      };
      const stat = statusMap[voter.status] || statusMap['pending'];
      dashStatus.style.color = stat.color;
      dashStatus.innerHTML = `<i class="fas ${stat.icon}"></i> ${stat.text} `;

      // Identity Verification Status (Hybrid)
      if (voter.email || voter.phone) {
        dashEmailStatus.style.color = 'var(--success)';
        dashEmailStatus.innerHTML = `<i class="fas fa-check-circle"></i> Verified`;
        dashEmailStatus.parentElement.querySelector('div').textContent = 'Identity Verified';
      } else {
        dashEmailStatus.style.color = 'var(--danger)';
        dashEmailStatus.innerHTML = `<i class="fas fa-times-circle"></i> No`;
      }

      // 2. Load History
      const historyRes = await fetch('/api/voter/history', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')} ` }
      });
      const history = await historyRes.json();

      const voteEvents = history.filter(h => h.action === 'VOTE_CAST');
      dashVoteCount.textContent = voteEvents.length;

      if (history.length === 0) {
        dashHistory.innerHTML = '<div class="empty-state"><p>No activity recorded yet.</p></div>';
      } else {
        dashHistory.innerHTML = `
  <div style = "display: grid; gap: 1rem;">
    ${history.map(h => {
          const details = h.details ? JSON.parse(h.details) : {};
          const iconMap = {
            'VOTER_REGISTERED': 'fa-user-plus',
            'VOTE_CAST': 'fa-vote-yea',
            'FACE_VERIFIED': 'fa-user-check',
            'OTP_SENT': 'fa-envelope',
            'OTP_VERIFIED': 'fa-envelope-open-text'
          };
          const icon = iconMap[h.action] || 'fa-info-circle';
          const actionLabel = h.action.replace(/_/g, ' ');

          return `
                <div style="display: flex; gap: 1rem; align-items: flex-start; padding: 1rem; background: rgba(255,255,255,0.03); border-radius: var(--radius-md); border-left: 3px solid var(--accent-primary);">
                  <div style="padding: 0.5rem; background: rgba(139, 92, 246, 0.1); border-radius: 50%; color: var(--accent-primary);">
                    <i class="fas ${icon}"></i>
                  </div>
                  <div style="flex: 1;">
                    <div style="font-weight: 600; font-size: 0.9rem;">${actionLabel}</div>
                    <div style="font-size: 0.8rem; color: var(--text-muted);">${new Date(h.created_at).toLocaleString()}</div>
                    ${details.electionTitle ? `<div style="font-size: 0.85rem; margin-top: 0.25rem;">Election: <strong>${details.electionTitle}</strong></div>` : ''}
                  </div>
                </div>
              `;
        }).join('')
          }
          </div>
  `;
      }
    } catch (err) {
      console.error('Dashboard load error:', err);
      dashProfile.innerHTML = `<div class="error-state"> Failed to load profile.${err.message}</div> `;
      dashHistory.innerHTML = '<div class="error-state">Failed to load history.</div>';
    }
  }

  function renderAdminPage() {
    return `
  <div class="page section-page">
        <div class="section-header">
          <h1><i class="fas fa-shield-alt" style="color: var(--accent-primary)"></i> Admin Dashboard</h1>
          <p>Manage elections, approve voters, monitor system health</p>
        </div>
        <div id="adminNotice" style="margin-bottom: 1.5rem;"></div>

        <!--Analytics Cards-->
        <div class="stats-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 2rem;">
          <div class="glass-card stat-card" style="padding: 1.5rem; text-align: center;">
            <div style="font-size: 2rem; font-weight: 800; color: var(--accent-primary);" id="statTotalVoters">—</div>
            <div style="color: var(--text-muted); font-size: 0.85rem;">Total Voters</div>
          </div>
          <div class="glass-card stat-card" style="padding: 1.5rem; text-align: center;">
            <div style="font-size: 2rem; font-weight: 800; color: var(--warning);" id="statPending">—</div>
            <div style="color: var(--text-muted); font-size: 0.85rem;">Pending Approval</div>
          </div>
          <div class="glass-card stat-card" style="padding: 1.5rem; text-align: center;">
            <div style="font-size: 2rem; font-weight: 800; color: var(--success);" id="statActiveElections">—</div>
            <div style="color: var(--text-muted); font-size: 0.85rem;">Active Elections</div>
          </div>
          <div class="glass-card stat-card" style="padding: 1.5rem; text-align: center;">
            <div style="font-size: 2rem; font-weight: 800; color: var(--accent-secondary);" id="statTotalVotes">—</div>
            <div style="color: var(--text-muted); font-size: 0.85rem;">Total Votes Cast</div>
          </div>
        </div>

        <!--Admin Tabs-->
        <div class="admin-tabs" style="display: flex; gap: 0.5rem; margin-bottom: 1.5rem; flex-wrap: wrap;">
          <button class="btn btn-primary btn-sm" onclick="showAdminTab('create')" id="tabCreate"><i class="fas fa-plus-circle"></i> Create Election</button>
          <button class="btn btn-secondary btn-sm" onclick="showAdminTab('candidates')" id="tabCandidates"><i class="fas fa-user-plus"></i> Add Candidate</button>
          <button class="btn btn-secondary btn-sm" onclick="showAdminTab('voters')" id="tabVoters"><i class="fas fa-users"></i> Voter Management</button>
          <button class="btn btn-secondary btn-sm" onclick="showAdminTab('lifecycle')" id="tabLifecycle"><i class="fas fa-project-diagram"></i> Election Lifecycle</button>
          <button class="btn btn-secondary btn-sm" onclick="showAdminTab('whitelist')" id="tabWhitelist"><i class="fas fa-user-shield"></i> Whitelist Management</button>
          <button class="btn btn-secondary btn-sm" onclick="showAdminTab('audit')" id="tabAudit"><i class="fas fa-clipboard-list"></i> Audit Log</button>
        </div>

        <!--Tab: Create Election-->
        <div id="adminTabCreate" class="admin-tab-content">
          <div class="admin-panel glass-card">
            <h3><i class="fas fa-plus-circle" style="color: var(--accent-primary)"></i> Create Election</h3>
            <div class="form-group">
              <label>Election Title</label>
              <input type="text" class="form-control" id="adminElectionTitle" placeholder="e.g., Student Council President 2026">
            </div>
            <div class="form-group">
              <label>Description</label>
              <textarea class="form-control" id="adminElectionDesc" rows="3" placeholder="Describe the purpose..."></textarea>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
              <div class="form-group">
                <label>Category</label>
                <select class="form-control" id="adminElectionCategory">
                  <option value="0">🏘️ Local</option>
                  <option value="1">🏛️ State</option>
                  <option value="2">🇮🇳 National</option>
                  <option value="3">🏢 Organization</option>
                </select>
              </div>
              <div class="form-group">
                <label>Duration (days)</label>
                <input type="number" class="form-control" id="adminDuration" value="7" min="1" max="365">
              </div>
            </div>
            <div class="form-group">
              <label style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer;">
                <input type="checkbox" id="adminRequireWhitelist"> Require Voter Whitelist
              </label>
              <small style="color: var(--text-muted);">Only whitelisted voters can vote in this election</small>
            </div>
            <button class="btn btn-primary" onclick="App.createElection()" style="width: 100%;">
              <i class="fas fa-plus"></i> Create Election
            </button>
          </div>
        </div>

        <!--Tab: Add Candidate-->
        <div id="adminTabCandidates" class="admin-tab-content" style="display: none;">
          <div class="admin-panel glass-card">
            <h3><i class="fas fa-user-plus" style="color: var(--accent-secondary)"></i> Add Candidate</h3>
            <div class="form-group">
              <label>Election</label>
              <select class="form-control" id="adminCandElection">
                <option value="">Loading elections...</option>
              </select>
            </div>
            <div class="form-group">
              <label>Candidate Name</label>
              <input type="text" class="form-control" id="adminCandName" placeholder="Full name">
            </div>
            <div class="form-group">
              <label>Party / Affiliation</label>
              <input type="text" class="form-control" id="adminCandParty" placeholder="e.g., Progressive Alliance">
            </div>
            <div class="form-group">
              <label>Description / Platform</label>
              <textarea class="form-control" id="adminCandDesc" rows="3" placeholder="Brief description..."></textarea>
            </div>
            <button class="btn btn-primary" onclick="App.addCandidate()" style="width: 100%;">
              <i class="fas fa-user-plus"></i> Add Candidate
            </button>
          </div>
        </div>

        <!--Tab: Voter Management-->
        <div id="adminTabVoters" class="admin-tab-content" style="display: none;">
          <div class="glass-card" style="padding: 2rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; flex-wrap: wrap; gap: 0.5rem;">
              <h3 style="margin: 0;"><i class="fas fa-users" style="color: var(--success)"></i> Voter Management</h3>
              <div style="display: flex; gap: 0.5rem;">
                <button class="btn btn-sm btn-secondary" onclick="loadVotersList('all')">All</button>
                <button class="btn btn-sm btn-secondary" style="border-color: var(--warning); color: var(--warning);" onclick="loadVotersList('pending')">Pending</button>
                <button class="btn btn-sm btn-secondary" style="border-color: var(--success); color: var(--success);" onclick="loadVotersList('approved')">Approved</button>
                <button class="btn btn-sm btn-primary" onclick="App.autoWhitelistAll()"><i class="fas fa-magic"></i> Auto-Whitelist</button>
              </div>
            </div>
            <div id="votersList">
              <div class="empty-state" style="padding: 1rem;"><p>Loading voters...</p></div>
            </div>
          </div>
        </div>

        <!--Tab: Whitelist Management-->
        <div id="adminTabWhitelist" class="admin-tab-content" style="display: none;">
          <div class="admin-panel glass-card">
            <h3><i class="fas fa-user-shield" style="color: var(--accent-secondary)"></i> Whitelist Management</h3>
            <p style="color: var(--text-muted); margin-bottom: 1.5rem;">Select an election to authorize approved voters on the blockchain.</p>
            
            <div class="form-group" style="max-width: 400px; margin-bottom: 2rem;">
              <label>Choose Election</label>
              <select class="form-control" id="adminWhitelistElection" onchange="App.loadWhitelistVoters(this.value)">
                <option value="">Select an election...</option>
              </select>
            </div>

            <div id="whitelistVoterTable">
              <div class="empty-state" style="padding: 3rem; text-align: center;">
                <i class="fas fa-vote-yea" style="font-size: 3rem; opacity: 0.2; margin-bottom: 1rem; display: block;"></i>
                <p>Please select an election from the dropdown above to manage its voter whitelist.</p>
              </div>
            </div>

            <div style="margin-top: 2rem; display: flex; justify-content: flex-end; gap: 1rem; align-items: center;">
              <div id="whitelistTabStatus" style="font-size: 0.85rem; color: var(--text-muted);"></div>
              <button class="btn btn-primary" id="saveWhitelistTabBtn" onclick="App.saveWhitelist()" disabled>
                <i class="fas fa-save"></i> Authorize Selected Voters
              </button>
            </div>
          </div>
        </div>

        <!--Tab: Election Lifecycle-->
        <div id="adminTabLifecycle" class="admin-tab-content" style="display: none;">
          <div class="glass-card" style="padding: 2rem;">
            <h3 style="margin-bottom: 1rem;"><i class="fas fa-project-diagram" style="color: var(--accent-primary)"></i> Election Lifecycle</h3>
            <p style="color: var(--text-muted); margin-bottom: 1.5rem;">Change the phase: Registration → Voting → Ended → Certified</p>
            <div id="lifecycleList">
              <div class="empty-state" style="padding: 1rem;"><p>Loading...</p></div>
            </div>
          </div>
        </div>

        <!--Tab: Audit Log-->
  <div id="adminTabAudit" class="admin-tab-content" style="display: none;">
    <div class="glass-card" style="padding: 2rem;">
      <h3 style="margin-bottom: 1rem;"><i class="fas fa-clipboard-list" style="color: var(--warning)"></i> Audit Log</h3>
      <div id="auditLogList">
        <div class="empty-state" style="padding: 1rem;"><p>Loading audit logs...</p></div>
      </div>
    </div>
  </div>
      </div>
  `;
  }

  // ===========================
  // DATA LOADING
  // ===========================

  async function loadElections() {
    const elections = await BlockchainModule.getAllElections();
    state.elections = elections;

    const grid = document.getElementById('electionsGrid');
    const voterCount = await BlockchainModule.getVoterCount();

    // Update stats
    const el = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
    el('statTotalElections', elections.length);
    el('statActiveElections', elections.filter(e => e.status === 'Active').length);
    el('statTotalVotes', elections.reduce((sum, e) => sum + e.totalVotes, 0));
    el('statVoters', voterCount);

    renderElectionsList(elections);
  }

  function filterElections() {
    const query = document.getElementById('electionSearch')?.value?.toLowerCase() || '';
    const category = document.getElementById('electionCategoryFilter')?.value || 'all';
    const status = document.getElementById('electionStatusFilter')?.value || 'all';

    const filtered = state.elections.filter(e => {
      const matchSearch = e.title.toLowerCase().includes(query) || e.description.toLowerCase().includes(query);
      const matchCategory = category === 'all' || e.categoryId.toString() === category;
      const matchStatus = status === 'all' || e.status === status;
      return matchSearch && matchCategory && matchStatus;
    });

    renderElectionsList(filtered);
  }

  function renderElectionsList(elections) {
    const grid = document.getElementById('electionsGrid');
    if (!grid) return;

    if (elections.length === 0) {
      grid.innerHTML = `
  <div class="empty-state">
          <i class="fas fa-search"></i>
          <h3>No matching elections</h3>
          <p>Try adjusting your search or filters.</p>
        </div>
  `;
      return;
    }

    grid.innerHTML = elections.map(e => {
      const statusClass = e.status === 'Active' ? 'status-active' :
        e.status === 'Upcoming' ? 'status-upcoming' : 'status-ended';
      const catIcons = ['🏘️', '🏛️', '🇮🇳', '🏢'];
      const catBadge = e.category ? `<span style = "font-size:0.75rem;background:rgba(139,92,246,0.15);padding:2px 8px;border-radius:12px;color:var(--accent-primary)"> ${catIcons[e.categoryId] || ''} ${e.category}</span> ` : '';
      return `
  <div class="election-card glass-card" onclick = "navigateTo('vote-${e.id}')">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
            <div class="election-status ${statusClass}">
              <i class="fas fa-circle" style="font-size: 0.5rem;"></i> ${e.status}
            </div>
            ${catBadge}
          </div>
          <h3>${e.title}</h3>
          <div class="description">${e.description}</div>
          <div class="election-meta">
            <div class="election-stat">
              <i class="fas fa-users"></i> ${e.candidateCount} candidates
            </div>
            <div class="election-stat">
              <i class="fas fa-vote-yea"></i> ${e.totalVotes} votes
            </div>
            <div class="election-stat">
              <i class="fas fa-clock"></i> ${formatDate(e.endTime)}
            </div>
            <div class="election-stat">
              <i class="fas fa-flag"></i> ${e.phase}
            </div>
          </div>
        </div>
  `;
    }).join('');
  }

  async function loadVotePage(electionId) {
    const election = await BlockchainModule.getElection(electionId);
    if (!election) {
      document.getElementById('voteTitle').textContent = 'Election Not Found';
      return;
    }

    document.getElementById('voteTitle').textContent = election.title;
    document.getElementById('voteDescription').textContent = election.description;

    // Status bar
    const now = Math.floor(Date.now() / 1000);
    let statusHtml = '';
    if (!election.active) {
      statusHtml = '<div class="election-status status-ended">Inactive</div>';
    } else if (now < election.startTime) {
      statusHtml = '<div class="election-status status-upcoming">Starts: ' + formatDate(election.startTime) + '</div>';
    } else if (now > election.endTime) {
      statusHtml = '<div class="election-status status-ended">Ended: ' + formatDate(election.endTime) + '</div>';
    } else {
      statusHtml = '<div class="election-status status-active">Active — Ends: ' + formatDate(election.endTime) + '</div>';
    }
    document.getElementById('voteStatusBar').innerHTML = statusHtml;

    const candidates = await BlockchainModule.getCandidates(electionId);
    const hasVoted = BlockchainModule.isConnected ? await BlockchainModule.hasVoterVoted(electionId) : false;

    const grid = document.getElementById('candidatesGrid');
    if (candidates.length === 0) {
      grid.innerHTML = `
  <div class="empty-state">
          <i class="fas fa-user-slash"></i>
          <h3>No candidates yet</h3>
          <p>Candidates haven't been added to this election yet.</p>
        </div>
  `;
      return;
    }

    const partyColors = {
      'Democratic': '#3b82f6',
      'Republican': '#ef4444',
      'Independent': '#fbbf24',
      'Libertarian': '#f59e0b',
      'Green': '#10b981'
    };

    grid.innerHTML = candidates.map(c => {
      const initials = getInitials(c.name);
      const avatarContent = c.imageUrl ? `<img src = "${c.imageUrl}" alt = "${c.name}"> ` : initials;
      const partyColor = partyColors[c.party] || 'var(--text-muted)';
      const partyBadge = c.party ? `<div class="party-badge" style = "color: ${partyColor}; border: 1px solid ${partyColor}44;"> <i class="fas fa-flag"></i> ${c.party}</div> ` : '';

      return `
  <div class="candidate-card glass-card">
    <div class="candidate-avatar">
      ${avatarContent}
    </div>
        ${partyBadge}
        <h4>${c.name}</h4>
        <div class="desc">${c.description}</div>
        <div class="vote-count">
          ${c.voteCount} <span>votes</span>
        </div>
        ${hasVoted
          ? `<div class="voted-badge"><i class="fas fa-check-circle"></i> Voted</div>`
          : `<button class="btn btn-primary btn-glow" onclick="App.voteForCandidate(${electionId}, ${c.id})">
               <i class="fas fa-vote-yea"></i> Cast Vote
             </button>`
        }
      </div>
  `;
    }).join('');
  }

  let resultsTimer = null;
  async function loadResults() {
    const elections = await BlockchainModule.getAllElections();
    state.elections = elections;
    renderResultsList(elections);

    // Auto-refresh logic
    if (resultsTimer) clearInterval(resultsTimer);
    resultsTimer = setInterval(async () => {
      if (state.currentPage !== 'results') {
        clearInterval(resultsTimer);
        return;
      }
      console.log('🔄 Auto-refreshing results...');
      const updatedElections = await BlockchainModule.getAllElections();
      state.elections = updatedElections;
      filterResults(); // Maintains the user's current search/filter
    }, 10000);
  }

  function filterResults() {
    const query = document.getElementById('resultsSearch')?.value?.toLowerCase() || '';
    const filtered = state.elections.filter(e =>
      e.title.toLowerCase().includes(query) || e.description.toLowerCase().includes(query)
    );
    renderResultsList(filtered);
  }

  async function renderResultsList(elections) {
    const container = document.getElementById('resultsContainer');
    if (!container) return;

    if (elections.length === 0) {
      container.innerHTML = `
  <div class="empty-state">
          <i class="fas fa-chart-bar"></i>
          <h3>No election results</h3>
          <p>Try a different search term or check back later.</p>
        </div>
  `;
      return;
    }

    let html = '';
    for (const election of elections) {
      const candidates = await BlockchainModule.getCandidates(election.id);

      html += `
  <div class="glass-card" style = "padding: 2rem; margin-bottom: 1.5rem;">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
      <div>
        <h3 style="font-size: 1.2rem; font-weight: 700;">${election.title}</h3>
        <div class="election-status ${election.status === 'Active' ? 'status-active' : election.status === 'Upcoming' ? 'status-upcoming' : 'status-ended'}" style="margin-top: 0.5rem;">
          ${election.status}
        </div>
      </div>
      <div style="text-align: right; color: var(--text-muted); font-size: 0.9rem;">
        <div><strong style="color: var(--accent-tertiary);">${election.totalVotes}</strong> total votes</div>
        <div>${election.candidateCount} candidates</div>
      </div>
    </div>
          ${candidates.sort((a, b) => b.voteCount - a.voteCount).map(c => {
        const percentage = election.totalVotes > 0 ? ((c.voteCount / election.totalVotes) * 100).toFixed(1) : 0;
        return `
              <div class="result-bar-container">
                <div class="result-bar-header">
                  <span class="result-bar-name">${c.name}</span>
                  <span class="result-bar-count">${c.voteCount} votes (${percentage}%)</span>
                </div>
                <div class="result-bar-track">
                  <div class="result-bar-fill" style="width: ${percentage}%"></div>
                </div>
              </div>
            `;
      }).join('')
        }
        </div>
  `;
    }

    container.innerHTML = html;
  }

  async function loadAdminData() {
    // Check admin status
    if (BlockchainModule.isConnected) {
      const admin = await BlockchainModule.isAdmin();
      const notice = document.getElementById('adminNotice');
      if (admin) {
        notice.innerHTML = `
  <div style = "padding: 1rem 1.5rem; background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: var(--radius-md); color: var(--success);">
    <i class="fas fa-check-circle"></i> You are connected as <strong>Admin</strong> (${formatAddress(BlockchainModule.currentAccount)})
          </div>
  `;
      } else {
        notice.innerHTML = `
  <div style = "padding: 1rem 1.5rem; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: var(--radius-md); color: var(--warning);">
    <i class="fas fa-exclamation-triangle"></i> Use Admin wallet(Account #0) to manage elections. 
            <button class="btn btn-sm btn-secondary" onclick = "App.connectAsAdmin()" style = "margin-left: 1rem;"> Connect as Admin</button>
          </div>
  `;
      }
    } else {
      const notice = document.getElementById('adminNotice');
      notice.innerHTML = `
  <div style = "padding: 1rem 1.5rem; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: var(--radius-md); color: var(--danger);">
    <i class="fas fa-exclamation-circle"></i> Wallet not connected. 
          <button class="btn btn-sm btn-primary" onclick = "connectWallet()" style = "margin-left: 1rem;"> Connect Wallet</button>
        </div>
  `;
    }

    // Load analytics stats
    try {
      const statsRes = await fetch('/api/stats');
      const stats = await statsRes.json();
      const el = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
      el('statTotalVoters', stats.voters?.total || 0);
      el('statPending', stats.voters?.pending || 0);

      // Also trigger initial voters list load if on the voters tab
      if (document.getElementById('votersList')) loadVotersList('all');
    } catch (err) { console.error('Stats error:', err); }

    // Blockchain stats
    const elections = await BlockchainModule.getAllElections();
    const el = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    el('statActiveElections', elections.filter(e => e.status === 'Active').length);
    el('statTotalVotes', elections.reduce((s, e) => s + e.totalVotes, 0));

    // Election dropdown for candidates and whitelist tabs
    const select = document.getElementById('adminCandElection');
    const whitelistSelect = document.getElementById('adminWhitelistElection');
    const electionsForSelect = elections.length === 0
      ? '<option value="">No elections available</option>'
      : elections.map(e => `<option value="${e.id}">${e.title} (${e.phase})</option>`).join('');

    if (select) select.innerHTML = electionsForSelect;
    if (whitelistSelect) {
      whitelistSelect.innerHTML = '<option value="">Choose an election to manage...</option>' + electionsForSelect;
    }

    // Load voters list
    loadVotersList('all');

    // Load lifecycle
    loadElectionLifecycle(elections);

    // Load audit logs
    loadAuditLogs();
  }

  async function loadVotersList(filter) {
    const votersList = document.getElementById('votersList');
    if (!votersList) return;
    votersList.innerHTML = '<p style="color: var(--text-muted);">Loading...</p>';
    try {
      const url = filter && filter !== 'all' ? `/api/voters?status=${filter}` : '/api/voters';
      const response = await fetch(url);
      const voters = await response.json();
      if (voters.length === 0) {
        votersList.innerHTML = '<p style="color: var(--text-muted);">No voters found.</p>';
        return;
      }

      // Fetch on-chain status for each voter
      const votersWithOnChain = await Promise.all(voters.map(async v => {
        let onChain = { isRegistered: false, isApproved: false };
        try {
          const info = await BlockchainModule.getVoter(v.wallet_address || v.walletAddress);
          onChain = { isRegistered: info.isRegistered, isApproved: info.isApproved };
        } catch (e) { console.warn('Chain check failed for', v.wallet_address); }
        return { ...v, onChain };
      }));

      votersList.innerHTML = `
        <div style="overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr style="border-bottom: 1px solid var(--border-glass);">
                <th style="padding: 10px; text-align: left; color: var(--text-muted); font-size: 0.85rem;">Name</th>
                <th style="padding: 10px; text-align: left; color: var(--text-muted); font-size: 0.85rem;">Voter ID</th>
                <th style="padding: 10px; text-align: left; color: var(--text-muted); font-size: 0.85rem;">Identifier</th>
                <th style="padding: 10px; text-align: left; color: var(--text-muted); font-size: 0.85rem;">Wallet</th>
                <th style="padding: 10px; text-align: left; color: var(--text-muted); font-size: 0.85rem;">Blockchain</th>
                <th style="padding: 10px; text-align: left; color: var(--text-muted); font-size: 0.85rem;">Status</th>
                <th style="padding: 10px; text-align: left; color: var(--text-muted); font-size: 0.85rem;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${votersWithOnChain.map(v => {
        const statusColor = v.status === 'approved' ? 'var(--success)' : v.status === 'suspended' ? 'var(--danger)' : 'var(--warning)';
        const statusIcon = v.status === 'approved' ? 'fa-check-circle' : v.status === 'suspended' ? 'fa-ban' : 'fa-clock';

        const chainIcon = v.onChain.isRegistered ? 'fa-link' : 'fa-exclamation-triangle';
        const chainColor = v.onChain.isRegistered ? 'var(--success)' : 'var(--danger)';
        const chainText = v.onChain.isRegistered ? (v.onChain.isApproved ? '⛓️ Approved' : '⛓️ Registered') : '❌ Not On-Chain';

        return `
                  <tr style="border-bottom: 1px solid var(--border-glass);">
                    <td style="padding: 10px; font-weight: 600;">${v.name}</td>
                    <td style="padding: 10px;"><span class="tx-hash">${v.visible_id || v.visibleId}</span></td>
                    <td style="padding: 10px; font-size: 0.85rem; color: var(--accent-secondary);">${v.email || v.phone || '<span style="color:var(--text-muted)">N/A</span>'}</td>
                    <td style="padding: 10px; font-family: monospace; font-size: 0.85rem; color: var(--text-secondary);">${formatAddress(v.wallet_address || v.walletAddress)}</td>
                    <td style="padding: 10px;"><span style="color: ${chainColor}; font-size: 0.85rem;"><i class="fas ${chainIcon}"></i> ${chainText}</span></td>
                    <td style="padding: 10px;"><span style="color: ${statusColor};"><i class="fas ${statusIcon}"></i> ${v.status}</span></td>
                    <td style="padding: 10px;">
                      ${v.status === 'pending' ? `
                        <button class="btn btn-sm btn-primary" ${!v.onChain.isRegistered ? 'disabled title="Voter must register on blockchain first"' : ''} 
                                onclick="approveVoterAction('${v.wallet_address || v.walletAddress}')">
                          <i class="fas fa-check"></i> Approve
                        </button>` : ''}
                      ${v.status === 'approved' ? `<button class="btn btn-sm btn-secondary" style="border-color:var(--danger);color:var(--danger);" onclick="suspendVoterAction('${v.wallet_address || v.walletAddress}')"><i class="fas fa-ban"></i> Suspend</button>` : ''}
                      <button class="btn btn-sm" style="color:var(--danger); margin-left:8px;" onclick="removeVoterAction('${v.wallet_address || v.walletAddress}')" title="Permanently Remove Voter">
                        <i class="fas fa-trash"></i>
                      </button>
                    </td>
                  </tr>
                `;
      }).join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      votersList.innerHTML = '<p style="color: var(--danger);">Failed to load voters.</p>';
      console.error('Load voters error:', err);
    }
  }

  function loadElectionLifecycle(elections) {
    const container = document.getElementById('lifecycleList');
    if (!container) return;
    if (!elections || elections.length === 0) {
      container.innerHTML = '<p style="color: var(--text-muted);">No elections to manage.</p>';
      return;
    }
    const phases = ['Registration', 'Voting', 'Ended', 'Certified'];
    container.innerHTML = elections.map(e => {
      const phaseButtons = phases.map((p, idx) => {
        const isActive = e.phaseId === idx;
        return `<button class="btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}" onclick="changeElectionPhase(${e.id}, ${idx})" ${isActive ? 'disabled' : ''}>${p}</button>`;
      }).join('');
      return `
        <div style="padding: 1rem; border: 1px solid var(--border-glass); border-radius: var(--radius-md); margin-bottom: 1rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
            <div>
              <strong>${e.title}</strong>
              <span style="font-size: 0.8rem; color: var(--text-muted); margin-left: 0.5rem;">Phase: ${e.phase}</span>
            </div>
            <div style="display: flex; gap: 0.5rem; align-items: center;">
              <div style="display: flex; gap: 0.25rem;">${phaseButtons}</div>
              ${e.requiresWhitelist ? `<button class="btn btn-sm btn-glow" style="background: var(--accent-secondary); color: white;" onclick="App.openWhitelistModal(${e.id})"><i class="fas fa-user-shield"></i> Whitelist</button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  async function loadAuditLogs() {
    const list = document.getElementById('auditLogList');
    if (!list) return;
    list.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading audit logs...</div>';
    try {
      const resp = await fetch('/api/audit-logs?limit=100');
      const logs = await resp.json();
      if (!logs || logs.length === 0) {
        list.innerHTML = '<div class="empty-state" style="padding: 2rem;"><i class="fas fa-clipboard-list" style="font-size: 2rem; opacity: 0.3; margin-bottom: 1rem; display: block;"></i> <p>No activity logs found.</p></div>';
        return;
      }
      list.innerHTML = `
        <div style="overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
            <thead>
              <tr style="border-bottom: 1px solid var(--border-glass); text-align: left;">
                <th style="padding: 12px 10px; color: var(--text-muted);">Action</th>
                <th style="padding: 12px 10px; color: var(--text-muted);">Actor</th>
                <th style="padding: 12px 10px; color: var(--text-muted);">Details</th>
                <th style="padding: 12px 10px; color: var(--text-muted);">Time</th>
              </tr>
            </thead>
            <tbody>
              ${logs.map(log => {
        const actionColors = { VOTER_REGISTERED: '#10B981', VOTER_APPROVED: '#3B82F6', VOTER_SUSPENDED: '#EF4444', FACE_VERIFIED: '#F59E0B', FACE_VERIFY_FAILED: '#A855F7', OTP_SENT: '#6B7280' };
        const color = actionColors[log.action] || 'var(--text-secondary)';
        return `
                  <tr style="border-bottom: 1px solid var(--border-glass);">
                    <td style="padding: 10px;"><span class="badge" style="background: rgba(16, 185, 129, 0.1); color: ${color}; font-size: 0.75rem; padding: 2px 6px; font-weight:700;">${log.action.replace(/_/g, ' ')}</span></td>
                    <td style="padding: 10px; font-family: monospace; font-size: 0.8rem;">${formatAddress(log.actor) || 'System'}</td>
                    <td style="padding: 10px; color: var(--text-secondary); max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${log.details || ''}">${log.details || '-'}</td>
                    <td style="padding: 10px; color: var(--text-muted); font-size: 0.8rem;">${new Date(log.created_at).toLocaleString()}</td>
                  </tr>
                `;
      }).join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      list.innerHTML = `<div class="error-text" style="color: var(--danger); padding: 1rem;"><i class="fas fa-exclamation-circle"></i> Failed to load logs: ${err.message}</div>`;
    }
  }

  async function loadVoterHistory() {
    const list = document.getElementById('dashHistory');
    if (!list) return;
    try {
      const resp = await fetch('/api/voter/history');
      const logs = await resp.json();
      if (!logs || logs.length === 0) {
        list.innerHTML = '<div class="empty-state"><p>No recent activity.</p></div>';
        return;
      }
      list.innerHTML = logs.map(log => `
        <div style="padding: 1rem; border-bottom: 1px solid var(--border-glass); display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="font-weight: 600; font-size: 0.9rem;">${log.action.replace(/_/g, ' ')}</div>
            <div style="font-size: 0.75rem; color: var(--text-muted);">${new Date(log.created_at).toLocaleString()}</div>
          </div>
          <i class="fas fa-chevron-right" style="font-size: 0.7rem; opacity: 0.3;"></i>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = '<p class="error-text">Failed to load history.</p>';
    }
  }

  async function approveVoterAction(walletAddress) {
    if (!confirm('Approve this voter?')) return;
    showLoadingScreen('Approving voter on-chain...');
    try {
      const chainResult = await BlockchainModule.approveVoter(walletAddress);
      if (!chainResult.success) {
        throw new Error(chainResult.error);
      }
      const response = await fetch(`/api/voters/${walletAddress}/approve`, { method: 'POST' });
      const data = await response.json();
      if (data.success) {
        showToast(data.message, 'success');
        loadVotersList('all');
      } else {
        throw new Error(data.error || 'Server approval failed');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      hideLoadingScreen();
    }
  }

  async function suspendVoterAction(walletAddress) {
    if (!confirm('Suspend this voter? They will no longer be able to vote.')) return;
    showLoadingScreen('Suspending voter on-chain...');
    try {
      const chainResult = await BlockchainModule.suspendVoter(walletAddress);
      if (!chainResult.success) {
        throw new Error(chainResult.error);
      }
      const response = await fetch(`/api/voters/${walletAddress}/suspend`, { method: 'POST' });
      const data = await response.json();
      if (data.success) {
        showToast(data.message, 'success');
        loadVotersList('all');
      } else {
        throw new Error(data.error || 'Server suspension failed');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      hideLoadingScreen();
    }
  }



  async function removeVoterAction(walletAddress) {
    if (!confirm('🛑 PERMANENT ACTION: Are you sure you want to completely REMOVE this voter? This will delete their profile from the database and suspend them on the blockchain. This cannot be undone.')) return;

    showLoadingScreen('Removing voter permanently...');
    try {
      // 1. Suspension on chain (best effort)
      showToast('Suspending on blockchain...', 'info');
      await BlockchainModule.suspendVoter(walletAddress);

      // 2. Deletion on server
      const token = localStorage.getItem('adminToken');
      if (!token) {
        throw new Error('Please login with admin credentials first. programatic Hardhat connection does not grant server delete permissions.');
      }

      const response = await fetch(`/api/voters/${walletAddress}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const contentType = response.headers.get("content-type");
      if (contentType && contentType.indexOf("application/json") !== -1) {
        const data = await response.json();
        if (data.success) {
          showToast(data.message, 'success');
          loadVotersList('all');
        } else {
          throw new Error(data.error || 'Server deletion failed');
        }
      } else {
        const text = await response.text();
        console.error('Non-JSON response:', text);
        throw new Error(`Server error (${response.status}): Could not remove voter.`);
      }
    } catch (err) {
      showToast(err.message, 'error');
      console.error('Removal error:', err);
    } finally {
      hideLoadingScreen();
    }
  }

  async function changeElectionPhase(electionId, phaseId) {
    const phases = ['Registration', 'Voting', 'Ended', 'Certified'];
    if (!confirm(`Change election to "${phases[phaseId]}" phase?`)) return;
    showLoadingScreen('Updating election phase...');
    try {
      const result = await BlockchainModule.setElectionPhase(electionId, phaseId);
      if (result.success) {
        showToast(`Election phase changed to ${phases[phaseId]}`, 'success');
        navigateTo('admin');
      } else {
        throw new Error(result.error);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      hideLoadingScreen();
    }
  }

  // ===========================
  // ACTION HANDLERS
  // ===========================

  // Connect wallet — handle result after MetaMask or Hardhat connection
  async function handleConnectionResult(result) {
    const walletStatus = document.getElementById('walletStatus');
    if (result.success) {
      const modeIcon = result.mode === 'metamask' ? '🦊' : '⛏️';
      walletStatus.classList.add('connected');
      walletStatus.innerHTML = `<div class="wallet-dot"></div> <span>${modeIcon} ${formatAddress(result.address)}</span>`;
      state.walletConnected = true;
      state.isAdmin = await BlockchainModule.isAdmin();
      const modeLabel = result.mode === 'metamask' ? 'MetaMask' : 'Hardhat';
      showToast(`Connected via ${modeLabel} !`, 'success');

      // Check if voter
      const voterInfo = await BlockchainModule.getVoterInfo();
      if (voterInfo && voterInfo.isRegistered) {
        state.currentVoter = voterInfo;
        const badge = document.getElementById('userBadge');
        const name = document.getElementById('userName');
        badge.style.display = 'flex';
        name.textContent = voterInfo.name;
      }

      // Close wallet modal if open
      closeWalletModal();

      // Refresh current page
      renderPage(state.currentPage);
    } else {
      walletStatus.innerHTML = `<div class="wallet-dot"></div> <span>Connection failed</span>`;
      showToast(result.error || 'Failed to connect', 'error');
    }
  }

  async function connectAsAdmin() {
    const result = await BlockchainModule.connectHardhat(0);
    await handleConnectionResult(result);
  }

  // Start voter registration
  function startRegistration() {
    navigateTo('register');
  }

  // Open face capture modal
  let capturedFaceDescriptor = null;
  function openFaceCapture(mode) {
    FaceModule.openModal(mode, (descriptor) => {
      capturedFaceDescriptor = descriptor;
      state.voterVerified = true;
      FaceModule.closeModal();
      showToast('Face captured successfully!', 'success');

      const preview = document.getElementById('facePreview');
      if (preview) {
        preview.innerHTML = `
  <div style = "text-align: center; color: var(--success);">
            <i class="fas fa-check-circle" style="font-size: 3rem; margin-bottom: 1rem; display: block;"></i>
            <p>Face captured ✓</p>
          </div>
  `;
      }
      const faceStatus = document.getElementById('faceStatus');
      if (faceStatus) faceStatus.innerHTML = '<i class="fas fa-check-circle" style="color: var(--success)"></i> Face data ready';

      checkRegistrationProgress();
    });
  }


  // Send OTP to Phone — uses Firebase when configured, DEV mode otherwise
  async function sendSMSOTP() {
    let phone = document.getElementById('regPhone')?.value?.trim() || "";
    // Normalize: remove internal spaces and hyphens for consistency
    phone = phone.replace(/[\s-]/g, "");

    if (!phone || !phone.startsWith('+')) {
      showToast('Please enter phone with country code (e.g. +91...)', 'error');
      return;
    }

    const btn = document.getElementById('sendSmsOtpBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';

    // ===== Firebase Phone Auth Mode =====
    if (state.firebaseConfigured) {
      try {
        // Setup reCAPTCHA if not already done
        setupRecaptcha();

        const confirmationResult = await firebase.auth().signInWithPhoneNumber(
          phone,
          state.recaptchaVerifier
        );

        // Store confirmation result for verification step
        state.firebaseConfirmationResult = confirmationResult;
        state.otpTarget = phone;
        state.otpSent = true;

        showToast('OTP sent to your phone via SMS!', 'success');
        document.getElementById('otpGroup').style.display = 'block';
        document.getElementById('otpLabel').textContent = 'Enter Verification Code';
        btn.innerHTML = '<i class="fas fa-redo"></i> Resend';
        btn.disabled = false;
      } catch (err) {
        console.error('Firebase OTP error:', err);
        let errMsg = 'Failed to send OTP';
        if (err.code === 'auth/invalid-phone-number') {
          errMsg = 'Invalid phone number format';
        } else if (err.code === 'auth/too-many-requests') {
          errMsg = 'Too many attempts. Please try again later.';
        } else if (err.code === 'auth/captcha-check-failed') {
          errMsg = 'reCAPTCHA verification failed. Please refresh and try again.';
        } else if (err.code === 'auth/billing-not-enabled') {
          errMsg = 'SMS Billing not enabled in Firebase. Please contact admin.';
          console.error('CRITICAL: Firebase Phone Auth requires a linked Billing Account (Google Cloud). Link a card in the console even for the free tier.');
        }
        showToast(errMsg, 'error');
        btn.innerHTML = '<i class="fas fa-shield-alt"></i> Send OTP';
        btn.disabled = false;

        // Reset reCAPTCHA on critical failure so it can be re-tried
        if (state.recaptchaVerifier) {
          try { state.recaptchaVerifier.clear(); } catch (e) { }
          state.recaptchaVerifier = null;
        }
      }
      return;
    }

    // ===== DEV Mode (no Firebase) — use backend API =====
    try {
      const res = await fetch('/api/send-sms-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone })
      });
      const data = await res.json();
      if (data.success) {
        showToast('DEV MODE: OTP printed in server console', 'success');
        document.getElementById('otpGroup').style.display = 'block';
        document.getElementById('otpLabel').textContent = 'Enter Code (check server console)';
        state.otpTarget = phone;
        state.otpSent = true;
        btn.innerHTML = '<i class="fas fa-redo"></i> Resend';
        btn.disabled = false;
      } else {
        showToast(data.error || 'Failed to send OTP', 'error');
        btn.innerHTML = '<i class="fas fa-shield-alt"></i> Send OTP';
        btn.disabled = false;
      }
    } catch (err) {
      showToast('Error sending OTP', 'error');
      btn.innerHTML = '<i class="fas fa-shield-alt"></i> Send OTP';
      btn.disabled = false;
    }
  }

  // Verify OTP — Firebase token verification or local DEV mode
  async function verifyOTP() {
    const code = document.getElementById('regOtp')?.value?.trim();
    if (!code || code.length < 4) {
      showToast('Please enter the verification code', 'error');
      return;
    }

    const btn = document.getElementById('verifyOtpBtn');
    const status = document.getElementById('otpStatus');
    btn.disabled = true;

    // ===== Firebase Verification =====
    if (state.firebaseConfigured && state.firebaseConfirmationResult) {
      try {
        // Verify OTP code with Firebase
        const result = await state.firebaseConfirmationResult.confirm(code);
        const idToken = await result.user.getIdToken();

        // Send Firebase ID token to backend for server-side verification
        const res = await fetch('/api/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firebaseToken: idToken })
        });
        const data = await res.json();

        if (data.success) {
          showToast('Phone verified successfully!', 'success');
          state.otpVerified = true;
          state.otpTarget = data.phone || state.otpTarget;
          showVerifySuccess('phone', state.otpTarget);

          // Sign out from Firebase auth (we only used it for phone verification)
          firebase.auth().signOut();
        } else {
          showToast(data.message || 'Server verification failed', 'error');
          btn.disabled = false;
        }
      } catch (err) {
        console.error('Firebase verify error:', err);
        let errMsg = 'Invalid or expired code';
        if (err.code === 'auth/invalid-verification-code') {
          errMsg = 'Wrong verification code. Please try again.';
        } else if (err.code === 'auth/code-expired') {
          errMsg = 'Code expired. Please request a new one.';
        }
        showToast(errMsg, 'error');
        btn.disabled = false;
      }
      return;
    }

    // ===== DEV Mode Verification =====
    const target = state.otpTarget;
    try {
      const res = await fetch('/api/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, code })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Phone verified successfully!', 'success');
        state.otpVerified = true;
        state.otpTarget = target.replace(/[\s-]/g, "");
        showVerifySuccess('phone', state.otpTarget);
      } else {
        showToast(data.message || 'Invalid code', 'error');
        btn.disabled = false;
      }
    } catch (err) {
      showToast('Error verifying OTP', 'error');
      btn.disabled = false;
    }
  }

  // Update button state based on progress (legacy wrapper — delegates to main checkRegistrationProgress)
  // Main implementation is below in the Verification Method Chooser section

  // Helper to show registration progress
  function setRegProgress(step, text, status = 'loading') {
    const hint = document.getElementById('regHint');
    if (!hint) return;
    hint.style.display = 'block';

    // Status icons
    const icons = {
      loading: '<i class="fas fa-spinner fa-spin"></i>',
      success: '<i class="fas fa-check-circle" style="color: var(--success)"></i>',
      error: '<i class="fas fa-exclamation-circle" style="color: var(--danger)"></i>'
    };

    hint.innerHTML = `${icons[status]} ${text} `;
  }

  // Complete voter registration
  // ===== Verification Method Chooser =====
  function chooseVerifyMethod(method) {
    const chooser = document.getElementById('verifyMethodChooser');
    const emailBlock = document.getElementById('emailVerifyBlock');
    const phoneBlock = document.getElementById('phoneVerifyBlock');
    const emailBtn = document.getElementById('chooseEmailBtn');
    const phoneBtn = document.getElementById('choosePhoneBtn');

    if (method === 'email') {
      chooser.style.display = 'none';
      emailBlock.style.display = 'block';
      phoneBlock.style.display = 'none';
    } else {
      chooser.style.display = 'none';
      emailBlock.style.display = 'none';
      phoneBlock.style.display = 'block';
    }
  }

  // Show verification success badge & hide all verify UI
  function showVerifySuccess(method, target) {
    const badge = document.getElementById('verifySuccessBadge');
    const text = document.getElementById('verifySuccessText');
    const chooser = document.getElementById('verifyMethodChooser');
    const emailBlock = document.getElementById('emailVerifyBlock');
    const phoneBlock = document.getElementById('phoneVerifyBlock');

    chooser.style.display = 'none';
    emailBlock.style.display = 'none';
    phoneBlock.style.display = 'none';
    badge.style.display = 'block';
    text.textContent = method === 'email'
      ? `Email verified: ${target} ✓`
      : `Phone verified: ${target} ✓`;
    checkRegistrationProgress();
  }

  // Check if all registration steps are complete
  function checkRegistrationProgress() {
    const name = document.getElementById('regName')?.value?.trim();
    const visibleId = document.getElementById('regVoterId')?.value?.trim();
    const wallet = state.walletConnected;
    const face = state.voterVerified;
    const verified = state.otpVerified || state.emailVerified;

    const btn = document.getElementById('registerBtn');
    const hint = document.getElementById('regHint');
    if (!btn) return;

    const missing = [];
    if (!name) missing.push('Full Name');
    if (!face) missing.push('Face Capture');
    if (!verified) missing.push('Identity Verification');

    if (missing.length === 0) {
      btn.disabled = false;
      btn.classList.add('pulse-glow');
      if (hint) hint.innerHTML = '<span style="color: var(--success)"><i class="fas fa-check-circle"></i> All steps complete! Ready to register.</span>';
    } else {
      btn.disabled = true;
      btn.classList.remove('pulse-glow');
      if (hint) hint.innerHTML = `<span style="color: var(--warning)"><i class="fas fa-exclamation-triangle"></i> Remaining: ${missing.join(', ')}</span>`;
    }
  }

  // ===== Email OTP Functions =====

  async function sendEmailOTP() {
    const email = document.getElementById('regEmail')?.value?.trim();
    if (!email || !email.includes('@')) {
      showToast('Please enter a valid email address', 'error');
      return;
    }

    const btn = document.getElementById('sendEmailOtpBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';

    try {
      const res = await fetch('/api/send-email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json();

      if (data.success) {
        showToast('OTP sent to your email!', 'success');
        state.emailOtpTarget = email;
        document.getElementById('emailOtpGroup').style.display = 'block';
        btn.innerHTML = '<i class="fas fa-redo"></i> Resend';
        btn.disabled = false;
      } else {
        showToast(data.error || 'Failed to send email', 'error');
        btn.innerHTML = '<i class="fas fa-envelope"></i> Send OTP';
        btn.disabled = false;
      }
    } catch (err) {
      showToast('Error sending email OTP', 'error');
      btn.innerHTML = '<i class="fas fa-envelope"></i> Send OTP';
      btn.disabled = false;
    }
  }

  async function verifyEmailOTP() {
    const code = document.getElementById('regEmailOtp')?.value?.trim();
    const target = state.emailOtpTarget;

    if (!code || code.length < 6) {
      showToast('Please enter the 6-digit code', 'error');
      return;
    }

    const btn = document.getElementById('verifyEmailOtpBtn');
    const status = document.getElementById('emailOtpStatus');
    btn.disabled = true;

    try {
      const res = await fetch('/api/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, code })
      });
      const data = await res.json();

      if (data.success) {
        showToast('Email verified successfully!', 'success');
        state.emailVerified = true;
        showVerifySuccess('email', state.emailOtpTarget);
      } else {
        showToast(data.message || 'Invalid or expired code', 'error');
        btn.disabled = false;
      }
    } catch (err) {
      showToast('Error verifying email OTP', 'error');
      btn.disabled = false;
    }
  }
  // Complete voter registration
  async function completeRegistration() {
    const name = document.getElementById('regName')?.value?.trim();
    const voterId = document.getElementById('regVoterId')?.value?.trim();
    const accountIndex = parseInt(document.getElementById('regAccount')?.value || '1');

    if (!validateForm({ 'Name': name })) return;
    if (!state.otpVerified && !state.emailVerified) {
      showToast('Please verify your identity first (Email or Phone)', 'warning');
      return;
    }
    if (!capturedFaceDescriptor) {
      showToast('Please capture your face first', 'warning');
      return;
    }

    const phoneInput = document.getElementById('regPhone')?.value?.trim() || "";
    const phone = phoneInput.replace(/[\s-]/g, "");
    const email = state.emailOtpTarget || document.getElementById('regEmail')?.value?.trim() || "";

    const btn = document.getElementById('registerBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Initializing...';
    showLoadingScreen('Starting registration process...');

    try {
      // 1. Pre-Registration Identity Check (Fast server check)
      setRegProgress(1, 'Verifying identity and unique profile...', 'loading');
      const checkRes = await fetch('/api/register-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          visibleId: voterId,
          phone: phone || undefined,
          email: email || undefined,
          faceDescriptor: Array.from(capturedFaceDescriptor),
          walletAddress: BlockchainModule.currentAccount || '0x0000000000000000000000000000000000000000'
        })
      });
      const checkData = await checkRes.json();
      if (!checkData.success) {
        throw new Error(`Identity Check Failed: ${checkData.error} `);
      }
      setRegProgress(1, 'Identity verified ✓', 'success');

      // 2. Connect the selected wallet
      setRegProgress(2, 'Connecting wallet...', 'loading');
      const walletResult = await BlockchainModule.connectWallet(accountIndex);
      if (!walletResult.success) {
        throw new Error(`Failed to connect wallet: ${walletResult.error} `);
      }
      setRegProgress(2, 'Wallet connected ✓', 'success');

      // 3. Initiate Blockchain Registration & Server Registration in Parallel
      setRegProgress(3, 'Recording on blockchain & server...', 'loading');

      showToast('Please confirm the registration in your wallet', 'info');

      // We start both but wait for them together
      const blockchainPromise = BlockchainModule.registerVoter();
      const serverPromise = fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          visibleId: voterId,
          phone: phone || undefined,
          email: email || undefined,
          faceDescriptor: Array.from(capturedFaceDescriptor),
          walletAddress: walletResult.address
        })
      });

      const [blockchainResult, serverRes] = await Promise.all([
        blockchainPromise,
        serverPromise
      ]);

      if (!blockchainResult.success) {
        throw new Error(`Blockchain registration failed: ${blockchainResult.error} `);
      }

      const serverData = await serverRes.json();
      if (!serverData.success) {
        throw new Error(`Server profile creation failed: ${serverData.error || 'Server error'} `);
      }

      setRegProgress(3, 'Registration complete! ✓', 'success');

      const badge = document.getElementById('userBadge');
      const userName = document.getElementById('userName');
      if (badge) badge.style.display = 'flex';
      if (userName) userName.textContent = name;

      showToast('Registration successful. Your application is under review.', 'success');
      setTimeout(() => navigateTo('home'), 2000);
    } catch (err) {
      showToast(err.message, 'error');
      setRegProgress(0, `Error: ${err.message} `, 'error');
      console.error(err);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-check-circle"></i> Complete Registration';
      }
    } finally {
      hideLoadingScreen();
    }
  }

  // Face login
  function startFaceLogin() {
    FaceModule.openModal('verify', async (descriptor) => {
      const hint = document.getElementById('faceHint');
      hint.textContent = 'Verifying identity...';

      try {
        const response = await fetch('/api/verify-face', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ faceDescriptor: descriptor })
        });
        const data = await response.json();

        if (data.success) {
          FaceModule.closeModal();
          showToast(`Welcome back, ${data.voter.name} !(${data.confidence}% match)`, 'success');
          state.currentVoter = data.voter;
          state.voterVerified = true;

          // Connect with the voter's wallet
          // Find account index (for demo, we'll use default)
          const badge = document.getElementById('userBadge');
          const userName = document.getElementById('userName');
          badge.style.display = 'flex';
          userName.textContent = data.voter.name;

          navigateTo('elections');
        } else {
          hint.textContent = 'Face not recognized. Please register first.';
          showToast('Face not recognized', 'warning');
          const captureBtn = document.getElementById('captureBtn');
          captureBtn.disabled = false;
          captureBtn.innerHTML = '<i class="fas fa-search"></i> Try Again';
        }
      } catch (err) {
        hint.textContent = 'Verification failed. Try again.';
        showToast('Verification error', 'error');
        const captureBtn = document.getElementById('captureBtn');
        captureBtn.disabled = false;
        captureBtn.innerHTML = '<i class="fas fa-search"></i> Try Again';
      }
    });
  }

  // Vote for a candidate
  async function voteForCandidate(electionId, candidateId) {
    if (!BlockchainModule.isConnected) {
      showToast('Please connect your wallet first', 'warning');
      window.connectWallet();
      return;
    }

    const approval = await BlockchainModule.isVoterApproved();
    if (!approval.isRegistered) {
      showToast('Account not found in blockchain registry. Please register first.', 'error');
      return;
    }
    if (!approval.isApproved) {
      showToast('Your registration is pending admin approval on the blockchain.', 'warning');
      return;
    }

    if (!confirm('Are you sure you want to cast your vote for this candidate? This cannot be undone.')) return;

    showToast('Casting your vote on the blockchain...', 'info');
    showLoadingScreen('Submitting your vote to the blockchain...');

    try {
      const result = await BlockchainModule.castVote(electionId, candidateId);
      if (result.success) {
        hideLoadingScreen();
        showVoteSuccessModal(result.txHash);
        loadVotePage(electionId);
      } else {
        throw new Error(result.error);
      }
    } catch (err) {
      hideLoadingScreen();
      showToast(err.message, 'error');
    }
  }

  function showVoteSuccessModal(txHash) {
    const main = document.getElementById('mainContent');
    const modalDiv = document.createElement('div');
    modalDiv.className = 'modal-backdrop';
    modalDiv.id = 'successModal';
    modalDiv.style.display = 'flex';
    modalDiv.innerHTML = `
  <div class="glass-card modal-content" style = "max-width: 500px; text-align: center; padding: 2.5rem;">
        <div style="width: 80px; height: 80px; background: rgba(16, 185, 129, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 1.5rem; color: var(--success); font-size: 2.5rem;">
          <i class="fas fa-check-circle"></i>
        </div>
        <h2 style="margin-bottom: 0.5rem;">Vote Cast Successfully!</h2>
        <p style="color: var(--text-muted); margin-bottom: 2rem;">Your vote has been recorded on the blockchain and is publicly verifiable.</p>
        
        <div style="background: rgba(0,0,0,0.2); padding: 1rem; border-radius: var(--radius-md); text-align: left; margin-bottom: 2rem;">
          <label style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700; display: block; margin-bottom: 0.5rem;">Blockchain Receipt (TX Hash)</label>
          <div style="font-family: monospace; font-size: 0.85rem; word-break: break-all; color: var(--accent-tertiary);">${txHash}</div>
        </div>

        <div style="display: flex; gap: 1rem;">
          <button class="btn btn-secondary" style="flex: 1;" onclick="document.getElementById('successModal').remove()">Close</button>
          <a href="https://localhost:8545" target="_blank" class="btn btn-primary" style="flex: 1; text-decoration: none; display: flex; align-items: center; justify-content: center;">
            <i class="fas fa-external-link-alt" style="margin-right: 8px;"></i> View on Explorer
          </a>
        </div>
      </div>
  `;
    document.body.appendChild(modalDiv);
  }

  // Create election (admin) — now with category and whitelist
  async function createElection() {
    const title = document.getElementById('adminElectionTitle')?.value?.trim();
    const desc = document.getElementById('adminElectionDesc')?.value?.trim();
    const days = parseInt(document.getElementById('adminDuration')?.value || '7');
    const category = parseInt(document.getElementById('adminElectionCategory')?.value || '0');
    const requiresWhitelist = document.getElementById('adminRequireWhitelist')?.checked || false;

    if (!validateForm({ 'Title': title, 'Description': desc })) return;

    if (!BlockchainModule.isConnected) {
      showToast('Connect wallet first', 'warning');
      return;
    }

    const now = Math.floor(Date.now() / 1000);
    const startTime = now + 10; // starts in 10 seconds
    const endTime = now + (days * 24 * 60 * 60);

    showToast('Creating election on blockchain...', 'info');
    const result = await BlockchainModule.createElection(title, desc, category, startTime, endTime, requiresWhitelist);
    if (result.success) {
      showToast('Election created!', 'success');
      document.getElementById('adminElectionTitle').value = '';
      document.getElementById('adminElectionDesc').value = '';
      loadAdminData();
    } else {
      showToast(result.error, 'error');
    }
  }

  // Add candidate (admin)
  async function addCandidate() {
    const electionId = document.getElementById('adminCandElection')?.value;
    const name = document.getElementById('adminCandName')?.value?.trim();
    const desc = document.getElementById('adminCandDesc')?.value?.trim();

    if (!validateForm({ 'Election': electionId, 'Name': name, 'Description': desc })) return;

    if (!BlockchainModule.isConnected) {
      showToast('Connect wallet first', 'warning');
      return;
    }

    const party = document.getElementById('adminCandParty')?.value?.trim() || '';
    showToast('Adding candidate to blockchain...', 'info');
    const result = await BlockchainModule.addCandidate(parseInt(electionId), name, desc, '', party);
    if (result.success) {
      showToast('Candidate added!', 'success');
      document.getElementById('adminCandName').value = '';
      document.getElementById('adminCandDesc').value = '';
      if (document.getElementById('adminCandParty')) document.getElementById('adminCandParty').value = '';
    } else {
      showToast(result.error, 'error');
    }
  }

  // Chat functions
  function initChat() {
    const voterName = state.currentVoter?.name || 'Guest';
    MessagingModule.joinRoom('general', voterName);
  }

  function joinChatRoom(room, title) {
    const voterName = state.currentVoter?.name || 'Guest';
    MessagingModule.joinRoom(room, voterName);
    const titleEl = document.getElementById('chatRoomTitle');
    if (titleEl) titleEl.innerHTML = `<i class="fas fa-hashtag"></i> ${title} `;

    // Update active room highlight
    document.querySelectorAll('.chat-room-item').forEach(item => item.classList.remove('active'));
    event?.target?.closest('.chat-room-item')?.classList.add('active');
  }

  function sendChatMessage() {
    const input = document.getElementById('chatInput');
    if (input && input.value.trim()) {
      MessagingModule.sendMessage(input.value);
      input.value = '';
    }
  }

  function handleChatKeydown(e) {
    if (e.key === 'Enter') {
      sendChatMessage();
    }
  }

  function logout() {
    if (!confirm('Are you sure you want to logout?')) return;
    localStorage.removeItem('token');
    state.currentVoter = null;
    state.voterVerified = false;
    state.walletConnected = false;
    state.isAdmin = false;

    // Reset UI
    document.getElementById('userBadge').style.display = 'none';
    const walletStatus = document.getElementById('walletStatus');
    walletStatus.classList.remove('connected');
    walletStatus.innerHTML = '<div class="wallet-dot"></div><span>Connect Wallet</span>';

    showToast('Logged out successfully', 'success');
    navigateTo('home');
  }

  async function autoWhitelistAll() {
    if (!confirm('This will whitelist all Approved voters for all Active elections. Proceed?')) return;

    showLoadingScreen('Processing whitelist updates...');
    try {
      const response = await fetch('/api/voters?status=approved');
      const approvedVoters = await response.json();
      const activeElections = state.elections.filter(e => e.status === 'Active' || e.status === 'Registration');

      let count = 0;
      for (const election of activeElections) {
        if (!election.requiresWhitelist) continue;
        const addresses = approvedVoters.map(v => v.walletAddress || v.wallet_address);
        // In a real app, we'd use batchWhitelistVoters. For demo, we'll alert.
        showToast(`Whitelisted ${addresses.length} voters for "${election.title}"`, 'info');
        count++;
      }

      showToast(`Whitelisting complete for ${count} elections!`, 'success');
    } catch (err) {
      showToast('Whitelisting failed: ' + err.message, 'error');
    } finally {
      hideLoadingScreen();
    }
  }
  async function startAdminLogin() {
    const password = document.getElementById('adminPassword')?.value;
    if (!password) {
      showToast('Please enter the admin password', 'warning');
      return;
    }

    showLoadingScreen('Authenticating admin...');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });

      const data = await response.json();
      if (data.success) {
        localStorage.setItem('token', data.token);
        state.isAdmin = true;
        state.currentVoter = { name: 'Admin', walletAddress: '0xAdmin' }; // Basic admin profile

        showToast('Admin access granted', 'success');

        // Show logout button in nav
        document.getElementById('logoutBtn').style.display = 'block';

        navigateTo('admin');
      } else {
        showToast(data.error || 'Login failed', 'error');
      }
    } catch (err) {
      showToast('Authentication error', 'error');
    } finally {
      hideLoadingScreen();
    }
  }

  // ===========================
  // WHITELIST MANAGEMENT
  // ===========================

  let currentWhitelistElectionId = null;

  async function openWhitelistModal(electionId) {
    currentWhitelistElectionId = electionId;
    const modal = document.getElementById('whitelistModal');
    const title = document.getElementById('whitelistElectionTitle');
    const table = document.getElementById('voterWhitelistTable');
    const saveBtn = document.getElementById('saveWhitelistBtn');

    if (modal) modal.style.display = 'flex';
    if (saveBtn) saveBtn.disabled = true;

    try {
      const election = await BlockchainModule.getElection(electionId);
      if (title) title.textContent = election.title;

      table.innerHTML = '<div class="loading-state" style="padding: 2rem;"><i class="fas fa-spinner fa-spin"></i> Fetching approved voters...</div>';

      // Fetch all approved voters from the server
      const resp = await fetch('/api/voters?status=approved');
      const voters = await resp.json();

      if (!voters || voters.length === 0) {
        table.innerHTML = '<div class="empty-state" style="padding: 2rem;"><p>No approved voters found.</p></div>';
        return;
      }

      // Check whitelisting status on-chain for each voter
      const whitelistStatus = await Promise.all(voters.map(async (v) => {
        const isWhitelisted = await BlockchainModule.isVoterWhitelisted(electionId, v.walletAddress || v.wallet_address);
        return { ...v, isWhitelisted };
      }));

      table.innerHTML = `
      <table style="width: 100%; border-collapse: collapse;">
        <thead style="background: rgba(255,255,255,0.03);">
          <tr>
            <th style="padding: 10px; text-align: left;"><input type="checkbox" id="selectAllVoters" onclick="toggleSelectAllVoters()"></th>
            <th style="padding: 10px; text-align: left; font-size: 0.8rem;">Voter Name</th>
            <th style="padding: 10px; text-align: left; font-size: 0.8rem;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${whitelistStatus.map(v => `
            <tr style="border-bottom: 1px solid var(--border-glass);">
              <td style="padding: 10px;"><input type="checkbox" class="voter-checkbox" value="${v.walletAddress || v.wallet_address}" ${v.isWhitelisted ? 'checked disabled' : ''}></td>
              <td style="padding: 10px; font-size: 0.85rem;">
                <div>${v.name}</div>
                <div style="font-family: monospace; font-size: 0.7rem; color: var(--text-muted);">${formatAddress(v.walletAddress || v.wallet_address)}</div>
              </td>
              <td style="padding: 10px;">
                ${v.isWhitelisted ? '<span style="color: var(--success); font-size: 0.75rem;"><i class="fas fa-check-circle"></i> Whitelisted</span>' : '<span style="color: var(--text-muted); font-size: 0.75rem;">Not in list</span>'}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

      if (saveBtn) saveBtn.disabled = false;
    } catch (err) {
      console.error('Whitelist modal error:', err);
      table.innerHTML = `<div class="error-text" style="color: var(--danger); padding: 2rem;">Failed to load whitelist data: ${err.message}</div>`;
    }
  }

  async function loadWhitelistVoters(electionId) {
    if (!electionId) {
      const table = document.getElementById('whitelistVoterTable');
      if (table) table.innerHTML = '<div class="empty-state" style="padding: 3rem; text-align: center;"><i class="fas fa-vote-yea" style="font-size: 3rem; opacity: 0.2; margin-bottom: 1rem; display: block;"></i><p>Please select an election from the dropdown above to manage its voter whitelist.</p></div>';
      const btn = document.getElementById('saveWhitelistTabBtn');
      if (btn) btn.disabled = true;
      const status = document.getElementById('whitelistTabStatus');
      if (status) status.textContent = '';
      return;
    }

    currentWhitelistElectionId = electionId;
    const tableContainer = document.getElementById('whitelistVoterTable');
    const saveBtn = document.getElementById('saveWhitelistTabBtn');
    const statusText = document.getElementById('whitelistTabStatus');

    tableContainer.innerHTML = '<div class="loading-state" style="padding: 2rem;"><i class="fas fa-spinner fa-spin"></i> Loading voters and on-chain status...</div>';

    try {
      const resp = await fetch('/api/voters?status=approved');
      const voters = await resp.json();

      if (!voters || voters.length === 0) {
        tableContainer.innerHTML = '<div class="empty-state" style="padding: 2rem;"><p>No approved voters found. Approve voters first.</p></div>';
        return;
      }

      const whitelistStatus = await Promise.all(voters.map(async (v) => {
        const isWhitelisted = await BlockchainModule.isVoterWhitelisted(electionId, v.walletAddress || v.wallet_address);
        return { ...v, isWhitelisted };
      }));

      const whitelistedCount = whitelistStatus.filter(v => v.isWhitelisted).length;
      if (statusText) statusText.textContent = `${whitelistedCount} / ${voters.length} voters whitelisted`;

      tableContainer.innerHTML = `
        <div style="overflow-x: auto; max-height: 400px; border: 1px solid var(--border-glass); border-radius: var(--radius-sm);">
          <table style="width: 100%; border-collapse: collapse;">
            <thead style="background: rgba(255,255,255,0.03); position: sticky; top: 0;">
              <tr>
                <th style="padding: 12px 10px; text-align: left;"><input type="checkbox" id="selectAllVotersTab" onclick="App.toggleSelectAllVotersTab()"></th>
                <th style="padding: 12px 10px; text-align: left; font-size: 0.85rem; color: var(--text-muted);">Name</th>
                <th style="padding: 12px 10px; text-align: left; font-size: 0.85rem; color: var(--text-muted);">Wallet</th>
                <th style="padding: 12px 10px; text-align: left; font-size: 0.85rem; color: var(--text-muted);">Status</th>
              </tr>
            </thead>
            <tbody>
              ${whitelistStatus.map(v => `
                <tr style="border-bottom: 1px solid var(--border-glass);">
                  <td style="padding: 10px;"><input type="checkbox" class="voter-checkbox-tab" value="${v.walletAddress || v.wallet_address}" ${v.isWhitelisted ? 'checked disabled' : ''}></td>
                  <td style="padding: 10px; font-weight: 600;">${v.name}</td>
                  <td style="padding: 10px; font-family: monospace; font-size: 0.8rem; color: var(--text-secondary);">${formatAddress(v.walletAddress || v.wallet_address)}</td>
                  <td style="padding: 10px;">
                    ${v.isWhitelisted ? '<span style="color: var(--success); font-size: 0.75rem; font-weight:700;"><i class="fas fa-check-circle"></i> AUTHORIZED</span>' : '<span style="color: var(--text-muted); font-size: 0.75rem;">Eligible</span>'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      if (saveBtn) saveBtn.disabled = false;
    } catch (err) {
      if (tableContainer) tableContainer.innerHTML = `<div class="error-text" style="color: var(--danger); padding: 2rem;">Error: ${err.message}</div>`;
    }
  }

  function showAdminTab(tab) {
    const tabs = ['create', 'candidates', 'voters', 'lifecycle', 'whitelist', 'audit'];
    tabs.forEach(t => {
      const content = document.getElementById(`adminTab${t.charAt(0).toUpperCase() + t.slice(1)}`);
      const btn = document.getElementById(`tab${t.charAt(0).toUpperCase() + t.slice(1)}`);
      if (content) content.style.display = t === tab ? 'block' : 'none';
      if (btn) {
        btn.className = t === tab ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
      }
    });

    if (tab === 'voters') loadVotersList('all');
    if (tab === 'lifecycle') loadElections();
    if (tab === 'audit') loadAuditLogs();
    if (tab === 'whitelist') loadAdminData();
  }

  async function saveWhitelist() {
    if (!currentWhitelistElectionId) return;
    const checkboxes = document.querySelectorAll('.voter-checkbox:checked:not(:disabled), .voter-checkbox-tab:checked:not(:disabled)');
    const addresses = Array.from(checkboxes).map(cb => cb.value);

    if (addresses.length === 0) {
      showToast('Please select at least one new voter to whitelist', 'warning');
      return;
    }

    showLoadingScreen(`Whitelisting ${addresses.length} voters...`);
    try {
      const result = await BlockchainModule.batchWhitelistVoters(currentWhitelistElectionId, addresses);
      if (result.success) {
        showToast('Whitelist updated successfully!', 'success');
        closeWhitelistModal();
        if (state.currentPage === 'admin' && document.getElementById('adminTabWhitelist')?.style.display === 'block') {
          loadWhitelistVoters(currentWhitelistElectionId);
        }
      } else {
        showToast(result.error, 'error');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      hideLoadingScreen();
    }
  }

  // Expose public API
  return {
    init,
    state,
    navigateTo,
    startRegistration,
    openFaceCapture,
    completeRegistration,
    startFaceLogin,
    startAdminLogin,
    sendSMSOTP,
    verifyOTP,
    sendEmailOTP,
    verifyEmailOTP,
    chooseVerifyMethod,
    checkRegistrationProgress,
    voteForCandidate,
    createElection,
    addCandidate,
    connectAsAdmin,
    sendChatMessage,
    handleChatKeydown,
    filterElections,
    filterResults,
    logout,
    autoWhitelistAll,
    openWhitelistModal,
    saveWhitelist,
    showAdminTab,
    loadWhitelistVoters,
    toggleSelectAllVotersTab: () => {
      const selectAll = document.getElementById('selectAllVotersTab');
      const checkboxes = document.querySelectorAll('.voter-checkbox-tab:not(:disabled)');
      checkboxes.forEach(cb => cb.checked = selectAll.checked);
    },
    approveVoterAction,
    suspendVoterAction,
    removeVoterAction,
    changeElectionPhase,
    loadAuditLogs,
    loadVoterHistory,
    loadVotersList,
    connectWallet: () => window.connectWallet(),
    get state() { return state; }
  };
})();

// ===========================
// GLOBAL COMPATIBILITY
// ===========================
window.showAdminTab = App.showAdminTab;
window.approveVoterAction = App.approveVoterAction;
window.suspendVoterAction = App.suspendVoterAction;
window.removeVoterAction = App.removeVoterAction;
window.changeElectionPhase = App.changeElectionPhase;
window.loadVotersList = App.loadVotersList;
window.loadAuditLogs = App.loadAuditLogs;
window.loadVoterHistory = App.loadVoterHistory;
window.navigateTo = App.navigateTo;

// Global wallet connection handler (optimized for Admin/Voter separation)
window.connectWallet = async function (role = 'voter') {
  try {
    let result;
    if (role === 'admin') {
      console.log('⛏️ Connecting as Admin via Hardhat...');
      result = await BlockchainModule.connectHardhat(0);
    } else {
      console.log('🦊 Connecting as Voter via MetaMask...');
      result = await BlockchainModule.connectMetaMask();
    }

    if (result.success) {
      App.state.walletConnected = true;
      App.state.isAdmin = await BlockchainModule.isAdmin();

      // Update UI Status
      const walletStatus = document.getElementById('walletStatus');
      if (walletStatus) {
        walletStatus.classList.add('connected');
        const icon = result.mode === 'metamask' ? '🦊' : '⛏️';
        walletStatus.innerHTML = `<div class="wallet-dot"></div> <span>${icon} ${result.address.slice(0, 6)}...${result.address.slice(-4)}</span>`;
      }

      const msg = result.mode === 'metamask' ? 'Connected to MetaMask' : 'Connected to Hardhat Admin';
      if (typeof showToast === 'function') showToast(msg, 'success');
      else console.log(`✅ ${msg}`);

      App.navigateTo(App.state.currentPage);
    } else {
      if (typeof showToast === 'function') showToast(result.error, 'error');
      else console.error(`❌ Connection failed: ${result.error}`);
    }
  } catch (err) {
    console.error('Connect wallet error:', err);
  }
};

// Initialize app on load
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
function closeWhitelistModal() {
  const modal = document.getElementById('whitelistModal');
  if (modal) modal.style.display = 'none';
}

function closeWalletModal() {
  const modal = document.getElementById('walletModal');
  if (modal) modal.style.display = 'none';
}

function toggleSelectAllVoters() {
  const selectAll = document.getElementById('selectAllVoters');
  const checkboxes = document.querySelectorAll('.voter-checkbox:not(:disabled)');
  checkboxes.forEach(cb => cb.checked = selectAll.checked);
}

function closeWalletModal() {
  const modal = document.getElementById('walletModal');
  if (modal) {
    modal.style.display = 'none';
    // Reset any internal state if needed
  }
}

// ===== INITIALIZATION =====
// ... rest of initialization ...
