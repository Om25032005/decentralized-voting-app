const admin = require('firebase-admin');
const logger = require('../config/logger');

// ===== Firebase Phone Auth Service =====
// Initializes Firebase Admin SDK for server-side token verification.
// The actual OTP sending happens client-side via Firebase JS SDK.

let firebaseInitialized = false;

function initFirebase() {
    if (firebaseInitialized) return;

    const projectId = process.env.FIREBASE_PROJECT_ID;

    if (!projectId) {
        logger.warn('Firebase not configured — phone OTP will run in DEV mode (console only)');
        return;
    }

    try {
        // Initialize with project config (uses Application Default Credentials or env vars)
        const adminConfig = {
            projectId: projectId,
        };

        // If a service account key file is provided, use it
        if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
            try {
                const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
                adminConfig.credential = admin.credential.cert(serviceAccount);
            } catch (e) {
                logger.warn('Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY, using default credentials');
            }
        }

        admin.initializeApp(adminConfig);
        firebaseInitialized = true;
        logger.info('Firebase Admin SDK initialized successfully');
    } catch (err) {
        if (err.code === 'app/duplicate-app') {
            firebaseInitialized = true;
        } else {
            logger.error('Firebase Admin init error', { error: err.message });
        }
    }
}

function isConfigured() {
    return !!process.env.FIREBASE_PROJECT_ID;
}

/**
 * Send OTP — In Firebase mode, OTP is sent client-side.
 * This function is kept for DEV mode fallback only.
 * @param {string} phone - Phone number with country code
 * @param {string} otp - The OTP code (DEV mode only)
 */
async function sendSMSOTP(phone, otp) {
    if (!isConfigured()) {
        // DEV mode — log OTP to console
        logger.info(`📱 [DEV SMS] OTP for ${phone}: ${otp}`);
        console.log(`\n📱 ===== DEV MODE OTP =====`);
        console.log(`   Phone: ${phone}`);
        console.log(`   Code:  ${otp}`);
        console.log(`   ========================\n`);
        return true;
    }

    // In Firebase mode, OTP is sent client-side via Firebase JS SDK
    // This function should not be called when Firebase is configured
    logger.info(`Firebase mode active — OTP sent client-side for ${phone}`);
    return true;
}

/**
 * Verify Firebase ID Token (server-side verification)
 * After the user verifies OTP client-side, Firebase gives them an ID token.
 * We verify that token here to confirm the phone number.
 * @param {string} idToken - Firebase ID token from client
 * @returns {object|null} { uid, phone } on success, null on failure
 */
async function verifyFirebaseToken(idToken) {
    if (!isConfigured() || !firebaseInitialized) {
        return null; // null means "use local verification"
    }

    try {
        const decodedToken = await admin.auth().verifyIdToken(idToken);
        const phone = decodedToken.phone_number;

        if (!phone) {
            logger.warn('Firebase token has no phone number', { uid: decodedToken.uid });
            return null;
        }

        logger.info(`Firebase phone verified: ${phone}`, { uid: decodedToken.uid });
        return {
            uid: decodedToken.uid,
            phone: phone
        };
    } catch (err) {
        logger.error('Firebase token verification failed', { error: err.message });
        return null;
    }
}

// Initialize on module load
initFirebase();

module.exports = { sendSMSOTP, verifyFirebaseToken, isConfigured, initFirebase };
