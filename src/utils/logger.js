// Custom Logging Utility
// Only prints logs in development mode, silent in production

export function log(...args) {
  if (import.meta.env.DEV) {
    console.log(...args);
  }
}

// Export additional log levels for flexibility
export const logger = {
  log: (...args) => {
    if (import.meta.env.DEV) {
      console.log("[LOG]", ...args);
    }
  },
  warn: (...args) => {
    if (import.meta.env.DEV) {
      console.warn("[WARN]", ...args);
    }
  },
  error: (...args) => {
    // Errors are always logged in both development and production
    console.error("[ERROR]", ...args);
  },
  info: (...args) => {
    if (import.meta.env.DEV) {
      console.info("[INFO]", ...args);
    }
  },
};

export default log;
