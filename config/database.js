const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const DB_PATH = process.env.DATABASE_PATH || "./data/voting.db";

// Ensure data directory exists
const dataDir = path.dirname(path.resolve(DB_PATH));
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(path.resolve(DB_PATH));

// Enable WAL mode for better concurrent performance
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ===== Schema =====
db.exec(`
    CREATE TABLE IF NOT EXISTS voters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        wallet_address TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        visible_id TEXT UNIQUE NOT NULL,
        email TEXT,
        phone TEXT,
        face_descriptor TEXT,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'suspended')),
        email_verified INTEGER DEFAULT 0,
        phone_verified INTEGER DEFAULT 0,
        face_verified INTEGER DEFAULT 0,
        id_document_hash TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        room TEXT NOT NULL,
        sender TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        actor TEXT,
        target TEXT,
        details TEXT,
        ip_address TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        target TEXT NOT NULL, -- email or phone
        code TEXT NOT NULL,
        purpose TEXT DEFAULT 'registration',
        expires_at DATETIME NOT NULL,
        used INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        wallet_address TEXT NOT NULL,
        voter_id INTEGER,
        token TEXT NOT NULL,
        ip_address TEXT,
        user_agent TEXT,
        expires_at DATETIME NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (voter_id) REFERENCES voters(id)
    );

    CREATE INDEX IF NOT EXISTS idx_voters_wallet ON voters(wallet_address);
    CREATE INDEX IF NOT EXISTS idx_voters_visible_id ON voters(visible_id);
    CREATE INDEX IF NOT EXISTS idx_voters_status ON voters(status);
    CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room);
    CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_otp_email ON otp_codes(email);
    CREATE INDEX IF NOT EXISTS idx_sessions_wallet ON sessions(wallet_address);
`);

// ===== Prepared Statements =====

// Voters
const insertVoter = db.prepare(`
    INSERT INTO voters (wallet_address, name, visible_id, email, phone, face_descriptor, face_verified) 
    VALUES (?, ?, ?, ?, ?, ?, 1)
`);

const getVoterByWallet = db.prepare(
    `SELECT * FROM voters WHERE wallet_address = ?`
);

const getVoterByVisibleId = db.prepare(
    `SELECT * FROM voters WHERE visible_id = ?`
);

const getAllVoters = db.prepare(
    `SELECT id, wallet_address, name, visible_id, email, phone, status, email_verified, face_verified, created_at FROM voters ORDER BY created_at DESC`
);

const getVotersByStatus = db.prepare(
    `SELECT id, wallet_address, name, visible_id, email, phone, status, email_verified, face_verified, created_at FROM voters WHERE status = ? ORDER BY created_at DESC`
);

const updateVoterStatus = db.prepare(
    `UPDATE voters SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_address = ?`
);

const updateVoterFace = db.prepare(
    `UPDATE voters SET face_descriptor = ?, face_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE wallet_address = ?`
);

const updateVoterEmail = db.prepare(
    `UPDATE voters SET email = ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_address = ?`
);

const updateVoterPhone = db.prepare(
    `UPDATE voters SET phone = ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_address = ?`
);

const setEmailVerified = db.prepare(
    `UPDATE voters SET email_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE email = ?`
);

const setPhoneVerified = db.prepare(
    `UPDATE voters SET phone_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE phone = ?`
);

const getVoterCount = db.prepare(
    `SELECT COUNT(*) as count FROM voters`
);

const getApprovedVoterCount = db.prepare(
    `SELECT COUNT(*) as count FROM voters WHERE status = 'approved'`
);

const deleteVoter = db.prepare(
    `DELETE FROM voters WHERE wallet_address = ?`
);

const getAllFaceDescriptors = db.prepare(
    `SELECT wallet_address, name, visible_id, face_descriptor FROM voters WHERE face_descriptor IS NOT NULL`
);

// Messages
const insertMessage = db.prepare(
    `INSERT INTO messages (id, room, sender, sender_name, text) VALUES (?, ?, ?, ?, ?)`
);

const getMessagesByRoom = db.prepare(
    `SELECT * FROM messages WHERE room = ? ORDER BY created_at ASC LIMIT 100`
);

const deleteOldMessages = db.prepare(
    `DELETE FROM messages WHERE created_at < datetime('now', '-7 days')`
);

// Audit Logs
const insertAuditLog = db.prepare(
    `INSERT INTO audit_logs (action, actor, target, details, ip_address) VALUES (?, ?, ?, ?, ?)`
);

const getAuditLogs = db.prepare(
    `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`
);

const getAuditLogsByAction = db.prepare(
    `SELECT * FROM audit_logs WHERE action = ? ORDER BY created_at DESC LIMIT ?`
);

// OTP
const insertOTP = db.prepare(
    `INSERT INTO otp_codes (target, code, purpose, expires_at) VALUES (?, ?, ?, datetime('now', '+10 minutes'))`
);

const getValidOTP = db.prepare(
    `SELECT * FROM otp_codes WHERE target = ? AND code = ? AND used = 0 AND expires_at > datetime('now') ORDER BY created_at DESC LIMIT 1`
);

const markOTPUsed = db.prepare(
    `UPDATE otp_codes SET used = 1 WHERE id = ?`
);

// Sessions
const insertSession = db.prepare(
    `INSERT INTO sessions (id, wallet_address, voter_id, token, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now', '+24 hours'))`
);

const getSessionByToken = db.prepare(
    `SELECT s.*, v.name, v.status FROM sessions s LEFT JOIN voters v ON s.voter_id = v.id WHERE s.token = ? AND s.expires_at > datetime('now')`
);

const deleteSession = db.prepare(
    `DELETE FROM sessions WHERE token = ?`
);

const deleteExpiredSessions = db.prepare(
    `DELETE FROM sessions WHERE expires_at < datetime('now')`
);

// ===== Export =====
module.exports = {
    db,
    voters: {
        insert: (walletAddress, name, visibleId, email, phone, faceDescriptor) =>
            insertVoter.run(walletAddress, name, visibleId, email, phone, faceDescriptor ? JSON.stringify(faceDescriptor) : null),
        getByWallet: (walletAddress) => getVoterByWallet.get(walletAddress),
        getByVisibleId: (visibleId) => getVoterByVisibleId.get(visibleId),
        getAll: () => getAllVoters.all(),
        getByStatus: (status) => getVotersByStatus.all(status),
        updateStatus: (walletAddress, status) => updateVoterStatus.run(status, walletAddress),
        updateFace: (walletAddress, descriptor) => updateVoterFace.run(JSON.stringify(descriptor), walletAddress),
        updateEmail: (walletAddress, email) => updateVoterEmail.run(email, walletAddress),
        updatePhone: (walletAddress, phone) => updateVoterPhone.run(phone, walletAddress),
        delete: (walletAddress) => deleteVoter.run(walletAddress),
        setEmailVerified: (email) => setEmailVerified.run(email),
        setPhoneVerified: (phone) => setPhoneVerified.run(phone),
        getCount: () => getVoterCount.get().count,
        getApprovedCount: () => getApprovedVoterCount.get().count,
        getAllFaceDescriptors: () => {
            const rows = getAllFaceDescriptors.all();
            return rows.map(r => ({
                ...r,
                face_descriptor: JSON.parse(r.face_descriptor)
            }));
        }
    },
    messages: {
        insert: (id, room, sender, senderName, text) => insertMessage.run(id, room, sender, senderName, text),
        getByRoom: (room) => getMessagesByRoom.all(room),
        deleteOld: () => deleteOldMessages.run()
    },
    audit: {
        log: (action, actor, target, details, ip) =>
            insertAuditLog.run(action, actor || null, target || null, details ? JSON.stringify(details) : null, ip || null),
        getAll: (limit = 100) => getAuditLogs.all(limit),
        getByAction: (action, limit = 50) => getAuditLogsByAction.all(action, limit),
        getByActor: (actor, limit = 50) => db.prepare(`SELECT * FROM audit_logs WHERE actor = ? ORDER BY created_at DESC LIMIT ?`).all(actor, limit)
    },
    otp: {
        create: (target, code, purpose = 'registration') => insertOTP.run(target, code, purpose),
        verify: (target, code) => {
            const record = getValidOTP.get(target, code);
            if (record) {
                markOTPUsed.run(record.id);
                return true;
            }
            return false;
        }
    },
    sessions: {
        create: (id, walletAddress, voterId, token, ip, userAgent) =>
            insertSession.run(id, walletAddress, voterId, token, ip, userAgent),
        getByToken: (token) => getSessionByToken.get(token),
        delete: (token) => deleteSession.run(token),
        cleanup: () => deleteExpiredSessions.run()
    }
};
