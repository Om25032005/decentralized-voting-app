const winston = require("winston");
const path = require("path");

const logDir = path.resolve("./data/logs");

const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || "info",
    format: winston.format.combine(
        winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
        winston.format.errors({ stack: true }),
        winston.format.json()
    ),
    defaultMeta: { service: "dvote" },
    transports: [
        // Console output (colored for dev)
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.printf(({ timestamp, level, message, ...meta }) => {
                    const metaStr = Object.keys(meta).length > 1
                        ? ` ${JSON.stringify(meta)}`
                        : "";
                    return `${timestamp} [${level}]: ${message}${metaStr}`;
                })
            )
        }),
        // File output for errors
        new winston.transports.File({
            filename: path.join(logDir, "error.log"),
            level: "error",
            maxsize: 5 * 1024 * 1024,
            maxFiles: 5
        }),
        // Combined log
        new winston.transports.File({
            filename: path.join(logDir, "combined.log"),
            maxsize: 10 * 1024 * 1024,
            maxFiles: 5
        })
    ]
});

module.exports = logger;
