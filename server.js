require("dotenv").config();

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const path = require("path");
const helmet = require("helmet");
const morgan = require("morgan");
const { v4: uuidv4 } = require("uuid");

// Local modules
const logger = require("./config/logger");
const { voters, messages, audit, otp, sessions } = require("./config/database");
const { generateToken, authenticate, optionalAuth, requireAdmin } = require("./middleware/auth");
const { apiLimiter, faceVerifyLimiter, authLimiter, otpLimiter } = require("./middleware/rateLimiter");
const { validateRegistration, validateFaceVerify, validateMessage, validateElection, validateOTP } = require("./middleware/validation");
const { generateOTP, sendOTPEmail, sendApprovalEmail, sendRegistrationEmail } = require("./services/emailService");
const { sendSMSOTP, verifyFirebaseToken, isConfigured: isFirebaseConfigured } = require("./services/smsService");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// ===== Global Middleware =====
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "cdn.jsdelivr.net", "cdn.socket.io", "cdnjs.cloudflare.com", "*.gstatic.com", "*.googleapis.com", "www.google.com"],
            scriptSrcAttr: ["'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'", "fonts.googleapis.com", "cdnjs.cloudflare.com"],
            fontSrc: ["'self'", "fonts.gstatic.com", "cdnjs.cloudflare.com"],
            imgSrc: ["'self'", "data:", "blob:", "upload.wikimedia.org", "www.gstatic.com"],
            connectSrc: ["'self'", "ws:", "wss:", "http://127.0.0.1:8545", "cdn.socket.io", "cdn.jsdelivr.net", "https://cdn.jsdelivr.net", "*.googleapis.com", "*.google.com", "*.gstatic.com"],
            frameSrc: ["'self'", "*.google.com", "*.firebaseapp.com"],
            mediaSrc: ["'self'", "blob:"],
            workerSrc: ["'self'", "blob:"]
        }
    }
}));
app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Request logging
app.use(morgan("short", {
    stream: { write: (msg) => logger.info(msg.trim()) }
}));

// Rate limiting on API
app.use("/api", apiLimiter);

// Track online users (in-memory is fine for websocket state)
const onlineUsers = new Map();

// ===== HELPERS =====

// Helper: Compare face descriptors
function euclideanDistance(desc1, desc2) {
    if (!desc1 || !desc2 || desc1.length !== desc2.length) return 1.0;
    let sum = 0;
    for (let i = 0; i < desc1.length; i++) {
        sum += (desc1[i] - desc2[i]) ** 2;
    }
    return Math.sqrt(sum);
}

// Check for duplicate wallet, ID, or face
async function checkIdentities(walletAddress, visibleId, faceDescriptor, name) {
    if (voters.getByWallet(walletAddress)) {
        return { error: "Wallet address already registered", status: 409 };
    }
    if (voters.getByVisibleId(visibleId)) {
        return { error: "Voter ID already registered", status: 409 };
    }

    // Check for duplicate face (Anti-Fraud)
    const allFaces = voters.getAllFaceDescriptors();
    const THRESHOLD = parseFloat(process.env.FACE_MATCH_THRESHOLD) || 0.6;

    for (const storedVoter of allFaces) {
        const distance = euclideanDistance(faceDescriptor, storedVoter.face_descriptor);
        if (distance < THRESHOLD) {
            logger.warn(`Duplicate face registration attempt rejected for: ${name}`, {
                matchedWallet: storedVoter.wallet_address
            });
            return {
                error: "A profile with this face is already registered. Duplicate registrations are not allowed.",
                status: 400
            };
        }
    }
    return null; // OK
}

// ===== API Routes =====

// Health check
app.get("/api/health", (req, res) => {
    const voterCount = voters.getCount();
    res.json({
        status: "ok",
        uptime: process.uptime(),
        voters: voterCount,
        timestamp: new Date().toISOString()
    });
});

// ===== VOTER REGISTRATION =====

// Pre-registration check: Identify duplicates before blockchain transaction
app.post("/api/register-check", validateRegistration, async (req, res) => {
    try {
        let { name, visibleId, phone, faceDescriptor, walletAddress } = req.body;
        phone = (phone || "").replace(/[\s-]/g, "");

        const identityError = await checkIdentities(walletAddress, visibleId, faceDescriptor, name);
        if (identityError) {
            return res.status(identityError.status).json({ error: identityError.error });
        }

        res.json({ success: true, message: "Identity verified. Proceed to blockchain registration." });
    } catch (err) {
        logger.error("Register check error", { error: err.message });
        res.status(500).json({ error: "Check failed" });
    }
});

app.post("/api/register", validateRegistration, async (req, res) => {
    try {
        let { name, visibleId, phone, email, faceDescriptor, walletAddress } = req.body;

        if (!phone && !email) {
            return res.status(400).json({ error: "Either phone or email is required" });
        }

        // Normalize phone: remove spaces and hyphens
        if (phone) phone = phone.replace(/[\s-]/g, "");

        // Final identity check (re-run to prevent race conditions)
        const identityError = await checkIdentities(walletAddress, visibleId, faceDescriptor, name);
        if (identityError) {
            return res.status(identityError.status).json({ error: identityError.error });
        }

        // Insert into database
        voters.insert(walletAddress, name, visibleId, email || null, phone || null, faceDescriptor);

        // Audit log
        audit.log("VOTER_REGISTERED", walletAddress, visibleId, { name, phone, email }, req.ip);

        logger.info(`Voter registered: ${name} (${visibleId})`, { walletAddress });
        res.json({ success: true, message: "Registration successful. Your application is under review and waiting for admin approval." });
    } catch (err) {
        logger.error("Registration error", { error: err.message });
        res.status(500).json({ error: "Registration failed" });
    }
});

// ===== FACE VERIFICATION =====
app.post("/api/verify-face", faceVerifyLimiter, validateFaceVerify, (req, res) => {
    try {
        const { faceDescriptor } = req.body;

        // Get all stored face descriptors from DB
        const allFaces = voters.getAllFaceDescriptors();

        let bestMatch = null;
        let bestDistance = Infinity;

        for (const voter of allFaces) {
            const distance = euclideanDistance(faceDescriptor, voter.face_descriptor);
            if (distance < bestDistance) {
                bestDistance = distance;
                bestMatch = voter;
            }
        }

        const THRESHOLD = parseFloat(process.env.FACE_MATCH_THRESHOLD) || 0.6;
        if (bestMatch && bestDistance < THRESHOLD) {
            const confidence = Math.max(0, (1 - bestDistance) * 100).toFixed(1);

            // Generate auth token
            const voterData = voters.getByWallet(bestMatch.wallet_address);
            const token = generateToken({
                walletAddress: bestMatch.wallet_address,
                name: bestMatch.name,
                visibleId: bestMatch.visible_id,
                isAdmin: false
            });

            // Create session
            const sessionId = uuidv4();
            sessions.create(
                sessionId,
                bestMatch.wallet_address,
                voterData?.id || null,
                token,
                req.ip,
                req.headers["user-agent"]
            );

            audit.log("FACE_VERIFIED", bestMatch.wallet_address, null, { confidence, distance: bestDistance.toFixed(4) }, req.ip);

            logger.info(`Face verified: ${bestMatch.name} (${confidence}% confidence)`);
            res.json({
                success: true,
                voter: {
                    name: bestMatch.name,
                    visibleId: bestMatch.visible_id,
                    walletAddress: bestMatch.wallet_address,
                    status: voterData?.status || "pending"
                },
                confidence,
                token
            });
        } else {
            audit.log("FACE_VERIFY_FAILED", null, null, { bestDistance: bestDistance === Infinity ? "none" : bestDistance.toFixed(4) }, req.ip);
            res.json({ success: false, message: "Face not recognized" });
        }
    } catch (err) {
        logger.error("Face verification error", { error: err.message });
        res.status(500).json({ error: "Verification failed" });
    }
});

// ===== ADMIN AUTHENTICATION =====
app.post("/api/admin/login", authLimiter, (req, res) => {
    try {
        const { password } = req.body;
        const ADMIN_PASS = process.env.ADMIN_PASSWORD || "admin2026";

        if (password === ADMIN_PASS) {
            const token = generateToken({
                walletAddress: "0x0000000000000000000000000000000000000000",
                name: "System Administrator",
                isAdmin: true
            });

            // Create admin session
            const sessionId = uuidv4();
            sessions.create(sessionId, "0xAdmin", null, token, req.ip, req.headers["user-agent"]);

            audit.log("ADMIN_LOGIN", "0xAdmin", null, { success: true }, req.ip);
            logger.info("Admin logged in successfully");

            res.json({
                success: true,
                token,
                admin: { name: "System Administrator", role: "SuperAdmin" }
            });
        } else {
            audit.log("ADMIN_LOGIN_FAILED", null, null, { reason: "Invalid password" }, req.ip);
            res.status(401).json({ error: "Invalid admin password" });
        }
    } catch (err) {
        logger.error("Admin login error", { error: err.message });
        res.status(500).json({ error: "Login failed" });
    }
});

// Get admin status/data
app.get("/api/admin/data", authenticate, requireAdmin, (req, res) => {
    try {
        const stats = {
            voters: voters.getCount(),
            pending: voters.getByStatus("pending").length,
            approved: voters.getApprovedCount()
        };
        res.json({ success: true, stats });
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch admin data" });
    }
});

// ===== OTP ENDPOINTS =====

// Firebase config endpoint — serves config to frontend
app.get("/api/firebase-config", (req, res) => {
    const config = {
        apiKey: process.env.FIREBASE_API_KEY || "",
        authDomain: process.env.FIREBASE_AUTH_DOMAIN || "",
        projectId: process.env.FIREBASE_PROJECT_ID || "",
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "",
        messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "",
        appId: process.env.FIREBASE_APP_ID || ""
    };
    const configured = !!(config.apiKey && config.projectId);
    res.json({ configured, config });
});

// SMS OTP (DEV mode fallback — only used when Firebase is NOT configured)
app.post("/api/send-sms-otp", otpLimiter, async (req, res) => {
    try {
        let { phone } = req.body;
        if (!phone) return res.status(400).json({ error: "Phone number required" });

        // Normalize: remove spaces and hyphens
        phone = phone.replace(/[\s-]/g, "");

        if (!phone.startsWith("+")) {
            return res.status(400).json({ error: "Phone number must include country code (e.g., +91...)" });
        }

        const code = generateOTP();
        otp.create(phone, code, "sms_registration");

        const success = await sendSMSOTP(phone, code);

        if (success) {
            audit.log("OTP_SENT", null, phone, { method: isFirebaseConfigured() ? 'firebase' : 'dev' }, req.ip);
            res.json({ success: true, message: "OTP sent to your mobile" });
        } else {
            res.status(500).json({ error: "Failed to send SMS. Please check your credentials." });
        }
    } catch (err) {
        logger.error("Send SMS OTP error", { error: err.message });
        res.status(500).json({ error: "Failed to send SMS" });
    }
});

// Email OTP
app.post("/api/send-email-otp", otpLimiter, async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: "Email required" });

        const code = generateOTP();
        otp.create(email, code, "email_registration");

        const success = await sendOTPEmail(email, code);

        if (success) {
            audit.log("EMAIL_OTP_SENT", null, email, { method: 'email' }, req.ip);
            res.json({ success: true, message: "OTP sent to your email" });
        } else {
            res.status(500).json({ error: "Failed to send email. Check SMTP settings." });
        }
    } catch (err) {
        logger.error("Send Email OTP error", { error: err.message });
        res.status(500).json({ error: "Failed to send email" });
    }
});

// Verify OTP — supports both Firebase token and local OTP verification
app.post("/api/verify-otp", validateOTP, async (req, res) => {
    try {
        let { target, code, firebaseToken } = req.body;

        // === Firebase Token Verification ===
        if (firebaseToken) {
            const result = await verifyFirebaseToken(firebaseToken);
            if (result && result.phone) {
                voters.setPhoneVerified(result.phone);
                audit.log("OTP_VERIFIED", null, result.phone, { method: 'firebase', uid: result.uid }, req.ip);
                logger.info(`Phone verified via Firebase: ${result.phone}`);
                return res.json({ success: true, message: "Phone verified via Firebase", phone: result.phone });
            } else {
                return res.json({ success: false, message: "Firebase verification failed" });
            }
        }

        // === Local OTP Verification (DEV mode fallback) ===
        if (!target || !code) return res.status(400).json({ error: "Target and code required" });

        // Normalize if it's a phone number
        if (target.startsWith("+") || /^\d+$/.test(target)) {
            target = target.replace(/[\s-]/g, "");
        }

        const isValid = otp.verify(target, code);

        if (isValid) {
            // Determine if target is email or phone
            const isEmail = target.includes("@");

            if (isEmail) {
                voters.setEmailVerified(target);
                audit.log("OTP_VERIFIED", null, target, { method: 'local_email' }, req.ip);
                logger.info(`Email verified: ${target}`);
            } else {
                voters.setPhoneVerified(target);
                audit.log("OTP_VERIFIED", null, target, { method: 'local_phone' }, req.ip);
                logger.info(`Phone verified: ${target}`);
            }

            res.json({ success: true, message: "Verification successful" });
        } else {
            res.json({ success: false, message: "Invalid or expired OTP" });
        }
    } catch (err) {
        logger.error("Verify OTP error", { error: err.message });
        res.status(500).json({ error: "Verification failed" });
    }
});

// ===== ADMIN ENDPOINTS =====

// Get all voters (admin)
app.get("/api/voters", (req, res) => {
    try {
        const status = req.query.status;
        const votersList = status ? voters.getByStatus(status) : voters.getAll();
        res.json(votersList);
    } catch (err) {
        logger.error("Get voters error", { error: err.message });
        res.status(500).json({ error: "Failed to get voters" });
    }
});

// Get single voter by wallet address
app.get("/api/voters/:walletAddress", (req, res) => {
    try {
        const { walletAddress } = req.params;
        const voter = voters.getByWallet(walletAddress);
        if (!voter) return res.status(404).json({ error: "Voter not found" });
        res.json(voter);
    } catch (err) {
        logger.error("Get voter error", { error: err.message });
        res.status(500).json({ error: "Failed to get voter" });
    }
});

// Approve voter (admin)
app.post("/api/voters/:walletAddress/approve", async (req, res) => {
    try {
        const { walletAddress } = req.params;
        const voter = voters.getByWallet(walletAddress);
        if (!voter) return res.status(404).json({ error: "Voter not found" });

        voters.updateStatus(walletAddress, "approved");
        audit.log("VOTER_APPROVED", req.ip, walletAddress, { voterName: voter.name }, req.ip);

        logger.info(`Voter approved: ${voter.name}`);
        res.json({ success: true, message: `${voter.name} has been approved` });
    } catch (err) {
        logger.error("Approve voter error", { error: err.message });
        res.status(500).json({ error: "Failed to approve voter" });
    }
});

// Suspend voter (admin)
app.post("/api/voters/:walletAddress/suspend", (req, res) => {
    try {
        const { walletAddress } = req.params;
        const voter = voters.getByWallet(walletAddress);
        if (!voter) return res.status(404).json({ error: "Voter not found" });

        voters.updateStatus(walletAddress, "suspended");
        audit.log("VOTER_SUSPENDED", req.ip, walletAddress, { voterName: voter.name }, req.ip);

        logger.info(`Voter suspended: ${voter.name}`);
        res.json({ success: true, message: `${voter.name} has been suspended` });
    } catch (err) {
        logger.error("Suspend voter error", { error: err.message });
        res.status(500).json({ error: "Failed to suspend voter" });
    }
});

// Remove voter (admin)
app.delete("/api/voters/:walletAddress", authenticate, requireAdmin, async (req, res) => {
    try {
        const { walletAddress } = req.params;
        const voter = voters.getByWallet(walletAddress);
        if (!voter) return res.status(404).json({ error: "Voter not found" });

        voters.delete(walletAddress);
        audit.log("VOTER_REMOVED", req.user.walletAddress, walletAddress, { voterName: voter.name, voterId: voter.visible_id }, req.ip);

        logger.info(`Voter removed permanently: ${voter.name} (${walletAddress})`);
        res.json({ success: true, message: `${voter.name} has been removed from the system` });
    } catch (err) {
        logger.error("Remove voter error", { error: err.message });
        res.status(500).json({ error: "Failed to remove voter" });
    }
});

// Get audit logs
app.get("/api/audit-logs", (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 100;
        const action = req.query.action;
        const logs = action ? audit.getByAction(action, limit) : audit.getAll(limit);
        res.json(logs);
    } catch (err) {
        logger.error("Get audit logs error", { error: err.message });
        res.status(500).json({ error: "Failed to get audit logs" });
    }
});

// Dashboard stats
app.get("/api/stats", (req, res) => {
    try {
        const total = voters.getCount();
        const approved = voters.getApprovedCount();
        const pending = voters.getByStatus("pending").length;
        const suspended = voters.getByStatus("suspended").length;
        res.json({
            voters: { total, approved, pending, suspended },
            uptime: process.uptime(),
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        logger.error("Get stats error", { error: err.message });
        res.status(500).json({ error: "Failed to get stats" });
    }
});

// ===== VOTER DASHBOARD =====
app.get("/api/voter/me", authenticate, (req, res) => {
    try {
        const voter = voters.getByWallet(req.user.walletAddress);
        if (!voter) return res.status(404).json({ error: "Voter profile not found" });
        res.json(voter);
    } catch (err) {
        logger.error("Get personal profile error", { error: err.message });
        res.status(500).json({ error: "Failed to get profile" });
    }
});

app.get("/api/voter/history", authenticate, (req, res) => {
    try {
        const history = audit.getByActor(req.user.walletAddress, 20);
        res.json(history);
    } catch (err) {
        logger.error("Get voter history error", { error: err.message });
        res.status(500).json({ error: "Failed to get history" });
    }
});

// ===== MESSAGING =====
app.get("/api/messages/:room", (req, res) => {
    try {
        const room = req.params.room;
        const roomMessages = messages.getByRoom(room);
        res.json(roomMessages);
    } catch (err) {
        logger.error("Get messages error", { error: err.message });
        res.status(500).json({ error: "Failed to get messages" });
    }
});

app.post("/api/messages", (req, res) => {
    try {
        const { room, sender, senderName, text } = req.body;
        if (!room || !sender || !text) {
            return res.status(400).json({ error: "Room, sender, and text required" });
        }

        const message = {
            id: uuidv4(),
            sender,
            sender_name: senderName || "Anonymous",
            text: text.substring(0, 2000),
            created_at: new Date().toISOString()
        };

        messages.insert(message.id, room, sender, message.sender_name, message.text);
        io.to(room).emit("new-message", message);
        res.json(message);
    } catch (err) {
        logger.error("Post message error", { error: err.message });
        res.status(500).json({ error: "Failed to send message" });
    }
});

// SPA fallback
app.get("*", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ===== Socket.IO =====
io.on("connection", (socket) => {
    logger.debug(`Socket connected: ${socket.id}`);

    socket.on("join-room", ({ room, name }) => {
        socket.join(room);
        onlineUsers.set(socket.id, { name, room });

        const roomUsers = getRoomUsers(room);
        io.to(room).emit("room-users", roomUsers);
        io.to(room).emit("system-message", {
            text: `${name} joined the chat`,
            timestamp: new Date().toISOString()
        });
    });

    socket.on("leave-room", ({ room }) => {
        const user = onlineUsers.get(socket.id);
        socket.leave(room);
        onlineUsers.delete(socket.id);

        if (user) {
            const roomUsers = getRoomUsers(room);
            io.to(room).emit("room-users", roomUsers);
            io.to(room).emit("system-message", {
                text: `${user.name} left the chat`,
                timestamp: new Date().toISOString()
            });
        }
    });

    socket.on("typing", ({ room, name }) => {
        socket.to(room).emit("user-typing", { name });
    });

    socket.on("stop-typing", ({ room }) => {
        socket.to(room).emit("user-stop-typing");
    });

    socket.on("disconnect", () => {
        const user = onlineUsers.get(socket.id);
        if (user) {
            const roomUsers = getRoomUsers(user.room);
            io.to(user.room).emit("room-users", roomUsers);
            io.to(user.room).emit("system-message", {
                text: `${user.name} left the chat`,
                timestamp: new Date().toISOString()
            });
        }
        onlineUsers.delete(socket.id);
    });
});

function getRoomUsers(room) {
    const users = [];
    for (const [, data] of onlineUsers) {
        if (data.room === room) users.push(data.name);
    }
    return users;
}

function euclideanDistance(desc1, desc2) {
    if (!desc1 || !desc2 || desc1.length !== desc2.length) return Infinity;
    let sum = 0;
    for (let i = 0; i < desc1.length; i++) {
        sum += Math.pow(desc1[i] - desc2[i], 2);
    }
    return Math.sqrt(sum);
}

// ===== Periodic Cleanup =====
setInterval(() => {
    sessions.cleanup();
    messages.deleteOld();
}, 60 * 60 * 1000); // Every hour

// ===== Start Server =====
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    logger.info(`
╔══════════════════════════════════════════════════════╗
║   🗳️  D-Vote — Decentralized Voting System          ║
║   🌐 Server: http://localhost:${PORT}                    ║
║   🔗 Blockchain: ${process.env.HARDHAT_URL || "http://127.0.0.1:8545"}         ║
║   💾 Database: SQLite (${process.env.DATABASE_PATH || "./data/voting.db"})     ║
║   🔒 Security: Helmet + JWT + Rate Limiting          ║
║   📊 Logging: Winston (${process.env.LOG_LEVEL || "info"})                     ║
╚══════════════════════════════════════════════════════╝
  `);
});
