const nodemailer = require("nodemailer");
require("dotenv").config();

async function testSMTP() {
    console.log("Testing SMTP connection...");
    console.log("User:", process.env.SMTP_USER);
    // console.log("Pass:", process.env.SMTP_PASS); // Security: don't log pass

    const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: parseInt(process.env.SMTP_PORT) || 587,
        secure: false,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        },
        debug: true,
        logger: true
    });

    try {
        console.log("Verifying transporter...");
        await transporter.verify();
        console.log("✅ SMTP connection is successful!");

        console.log("Sending test email...");
        const info = await transporter.sendMail({
            from: process.env.FROM_EMAIL,
            to: process.env.SMTP_USER,
            subject: "SMTP Test Email",
            text: "This is a test email from D-Vote."
        });
        console.log("✅ Test email sent:", info.messageId);
    } catch (err) {
        console.error("❌ SMTP Error:", err);
    }
}

testSMTP();
