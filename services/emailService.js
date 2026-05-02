const nodemailer = require("nodemailer");
const logger = require("../config/logger");

// Create transporter (uses env config, falls back to console for dev)
let transporter = null;

function getTransporter() {
    if (transporter) return transporter;

    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: parseInt(process.env.SMTP_PORT) || 587,
            secure: false,
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS
            }
        });
        logger.info("Email service configured with SMTP");
    } else {
        // Dev mode: just log emails to console
        transporter = {
            sendMail: async (options) => {
                logger.info("📧 [DEV EMAIL]", {
                    to: options.to,
                    subject: options.subject,
                    text: options.text
                });
                return { messageId: "dev-" + Date.now() };
            }
        };
        logger.info("Email service in DEV mode (console only)");
    }
    return transporter;
}

// Generate 6-digit OTP
function generateOTP() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

// Send OTP email
async function sendOTPEmail(email, otp) {
    const transport = getTransporter();
    const mailOptions = {
        from: process.env.FROM_EMAIL || "noreply@dvote.app",
        to: email,
        subject: "D-Vote — Your Verification Code",
        html: `
            <div style="font-family: 'Inter', Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #0f0f23; color: #e2e8f0; border-radius: 16px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 32px; text-align: center;">
                    <h1 style="margin: 0; font-size: 24px; color: white;">🗳️ D-Vote</h1>
                    <p style="margin: 8px 0 0; color: rgba(255,255,255,0.8); font-size: 14px;">Decentralized Voting System</p>
                </div>
                <div style="padding: 32px;">
                    <h2 style="margin: 0 0 16px; font-size: 18px; color: #e2e8f0;">Verification Code</h2>
                    <p style="color: #94a3b8; font-size: 14px; margin-bottom: 24px;">
                        Use the code below to verify your email address. It expires in 10 minutes.
                    </p>
                    <div style="background: rgba(99, 102, 241, 0.15); border: 1px solid rgba(99, 102, 241, 0.3); border-radius: 12px; padding: 24px; text-align: center;">
                        <span style="font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #a78bfa;">${otp}</span>
                    </div>
                    <p style="color: #64748b; font-size: 12px; margin-top: 24px; text-align: center;">
                        If you didn't request this code, please ignore this email.
                    </p>
                </div>
            </div>
        `
    };

    try {
        const result = await transport.sendMail(mailOptions);
        logger.info(`OTP email sent to ${email}`, { messageId: result.messageId });
        return true;
    } catch (err) {
        logger.error("Failed to send OTP email via SMTP", { email, error: err.message });
        // DEV fallback: log the OTP to console so developers can still test
        logger.info(`📧 [DEV FALLBACK] OTP for ${email}: ${otp}`);
        console.log(`\n══════════════════════════════════════`);
        console.log(`  📧 EMAIL OTP (SMTP failed — DEV mode)`);
        console.log(`  To:   ${email}`);
        console.log(`  Code: ${otp}`);
        console.log(`══════════════════════════════════════\n`);
        return true; // Return true so the frontend shows the OTP input
    }
}

// Send registration approved email
async function sendApprovalEmail(email, name) {
    const transport = getTransporter();
    const mailOptions = {
        from: process.env.FROM_EMAIL || "noreply@dvote.app",
        to: email,
        subject: "D-Vote — Registration Approved!",
        html: `
            <div style="font-family: 'Inter', Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #0f0f23; color: #e2e8f0; border-radius: 16px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #10b981, #059669); padding: 32px; text-align: center;">
                    <h1 style="margin: 0; font-size: 24px; color: white;">✅ Approved!</h1>
                </div>
                <div style="padding: 32px;">
                    <p style="font-size: 16px; margin-bottom: 16px;">Hello <strong>${name}</strong>,</p>
                    <p style="color: #94a3b8; font-size: 14px;">
                        Your voter registration has been approved. You can now participate in elections on D-Vote.
                    </p>
                    <p style="color: #94a3b8; font-size: 14px;">
                        Connect your wallet and start voting!
                    </p>
                </div>
            </div>
        `
    };

    try {
        await transport.sendMail(mailOptions);
        return true;
    } catch (err) {
        logger.error("Failed to send approval email", { email, error: err.message });
        return false;
    }
}

// Send registration confirmation email
async function sendRegistrationEmail(email, name) {
    const transport = getTransporter();
    const mailOptions = {
        from: process.env.FROM_EMAIL || "noreply@dvote.app",
        to: email,
        subject: "D-Vote — Application Received",
        html: `
            <div style="font-family: 'Inter', Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #0f0f23; color: #e2e8f0; border-radius: 16px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 32px; text-align: center;">
                    <h1 style="margin: 0; font-size: 24px; color: white;">📝 Application Received</h1>
                </div>
                <div style="padding: 32px;">
                    <p style="font-size: 16px; margin-bottom: 16px;">Hello <strong>${name}</strong>,</p>
                    <p style="color: #e2e8f0; font-size: 15px; background: rgba(255,255,255,0.05); padding: 20px; border-radius: 12px; border-left: 4px solid #6366f1;">
                        Registration successful. Your application is under review and waiting for admin approval.
                    </p>
                    <p style="color: #94a3b8; font-size: 14px; margin-top: 24px;">
                        We will notify you via email once your status has been updated by the election officials.
                    </p>
                </div>
            </div>
        `
    };

    try {
        await transport.sendMail(mailOptions);
        return true;
    } catch (err) {
        console.error("Failed to send registration email", { email, error: err.message });
        return false;
    }
}

module.exports = { generateOTP, sendOTPEmail, sendApprovalEmail, sendRegistrationEmail };
