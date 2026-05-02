const rateLimit = require("express-rate-limit");

// General API rate limiter
const apiLimiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
    message: { error: "Too many requests, please try again later" },
    standardHeaders: true,
    legacyHeaders: false
});

// Strict limiter for face verification (prevent brute-force)
const faceVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: parseInt(process.env.FACE_VERIFY_LIMIT) || 10,
    message: { error: "Too many verification attempts. Try again in 15 minutes." },
    standardHeaders: true,
    legacyHeaders: false
});

// Auth limiter (login/register)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: { error: "Too many auth attempts. Try again later." },
    standardHeaders: true,
    legacyHeaders: false
});

// Strict limiter for OTP requests
const otpLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 50, // Increased for testing
    message: { error: "Too many OTP requests. Try again in 1 hour." },
    standardHeaders: true,
    legacyHeaders: false
});

module.exports = {
    apiLimiter,
    faceVerifyLimiter,
    authLimiter,
    otpLimiter
};
