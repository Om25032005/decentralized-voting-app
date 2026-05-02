const { body, param, validationResult } = require("express-validator");

// Handle validation errors
function handleValidation(req, res, next) {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            error: "Validation failed",
            details: errors.array().map(e => ({
                field: e.path,
                message: e.msg
            }))
        });
    }
    next();
}

// Registration validation
const validateRegistration = [
    body("name")
        .trim()
        .isLength({ min: 2, max: 100 })
        .withMessage("Name must be 2-100 characters")
        .matches(/^[a-zA-Z\s.\-']+$/)
        .withMessage("Name contains invalid characters"),
    body("visibleId")
        .trim()
        .isLength({ min: 4, max: 20 })
        .withMessage("Voter ID must be 4-20 characters"),
    body("walletAddress")
        .trim()
        .matches(/^0x[a-fA-F0-9]{40}$/)
        .withMessage("Invalid Ethereum wallet address"),
    body("faceDescriptor")
        .isArray({ min: 128, max: 128 })
        .withMessage("Invalid face descriptor format"),
    body("phone")
        .optional({ checkFalsy: true })
        .matches(/^\+?[1-9][0-9\s-]{1,20}$/)
        .withMessage("Invalid phone number format"),
    body("email")
        .optional({ checkFalsy: true })
        .isEmail()
        .withMessage("Invalid email address"),
    body().custom((value, { req }) => {
        if (!req.body.phone && !req.body.email) {
            throw new Error("Either phone or email is required");
        }
        return true;
    }),
    handleValidation
];

// Face verification validation
const validateFaceVerify = [
    body("faceDescriptor")
        .isArray({ min: 128, max: 128 })
        .withMessage("Invalid face descriptor format"),
    handleValidation
];

// Message validation
const validateMessage = [
    body("room")
        .trim()
        .isLength({ min: 1, max: 50 })
        .withMessage("Room name required"),
    body("sender")
        .trim()
        .isLength({ min: 1, max: 100 })
        .withMessage("Sender required"),
    body("text")
        .trim()
        .isLength({ min: 1, max: 2000 })
        .withMessage("Message must be 1-2000 characters"),
    handleValidation
];

// Election creation validation
const validateElection = [
    body("title")
        .trim()
        .isLength({ min: 3, max: 200 })
        .withMessage("Title must be 3-200 characters"),
    body("description")
        .trim()
        .isLength({ min: 10, max: 1000 })
        .withMessage("Description must be 10-1000 characters"),
    body("duration")
        .isInt({ min: 1, max: 365 })
        .withMessage("Duration must be 1-365 days"),
    handleValidation
];

// OTP validation — flexible for both Firebase token and local OTP
const validateOTP = [
    (req, res, next) => {
        // Skip target/code validation if Firebase token is provided
        if (req.body.firebaseToken) {
            return next();
        }
        next();
    },
    body("target")
        .if((value, { req }) => !req.body.firebaseToken)
        .notEmpty()
        .withMessage("Target (Phone or Email) required")
        .custom((value) => {
            // Check if it's a valid email
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            // Check if it's a valid phone
            const phoneRegex = /^\+?[1-9][0-9\s-]{1,20}$/;

            if (emailRegex.test(value) || phoneRegex.test(value)) {
                return true;
            }
            throw new Error("Invalid phone or email format");
        }),
    body("code")
        .if((value, { req }) => !req.body.firebaseToken)
        .isLength({ min: 4, max: 6 })
        .isNumeric()
        .withMessage("Valid OTP code required"),
    handleValidation
];

// Sanitize potentially dangerous input
function sanitizeInput(str) {
    if (typeof str !== "string") return str;
    return str
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

module.exports = {
    validateRegistration,
    validateFaceVerify,
    validateMessage,
    validateElection,
    validateOTP,
    handleValidation,
    sanitizeInput
};
