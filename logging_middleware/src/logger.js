const axios = require("axios");
const { getValidToken } = require("./auth");
const {
  VALID_STACKS,
  VALID_LEVELS,
  ALL_VALID_PACKAGES,
  VALID_BACKEND_PACKAGES,
  VALID_FRONTEND_PACKAGES,
  VALID_SHARED_PACKAGES,
} = require("./types");

const LOG_URL = "http://20.207.122.201/evaluation-service/logs";

const validateInputs = (stack, level, package_, message) => {
  if (!VALID_STACKS.includes(stack)) {
    throw new Error(
      `Invalid stack: "${stack}". Must be one of: ${VALID_STACKS.join(", ")}`
    );
  }

  if (!VALID_LEVELS.includes(level)) {
    throw new Error(
      `Invalid level: "${level}". Must be one of: ${VALID_LEVELS.join(", ")}`
    );
  }

  
  if (stack === "backend") {
    const allowedForBackend = [
      ...VALID_BACKEND_PACKAGES,
      ...VALID_SHARED_PACKAGES,
    ];
    if (!allowedForBackend.includes(package_)) {
      throw new Error(
        `Invalid package: "${package_}" for stack "backend". Must be one of: ${allowedForBackend.join(", ")}`
      );
    }
  }

  if (stack === "frontend") {
    const allowedForFrontend = [
      ...VALID_FRONTEND_PACKAGES,
      ...VALID_SHARED_PACKAGES,
    ];
    if (!allowedForFrontend.includes(package_)) {
      throw new Error(
        `Invalid package: "${package_}" for stack "frontend". Must be one of: ${allowedForFrontend.join(", ")}`
      );
    }
  }

  if (!message || typeof message !== "string" || message.trim() === "") {
    throw new Error("Message must be a non-empty string");
  }
};

const Log = async (stack, level, package_, message) => {
  try {
    
    validateInputs(stack, level, package_, message);

    const token = await getValidToken();

    const response = await axios.post(
      LOG_URL,
      {
        stack,
        level,
        package: package_,
        message,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );

    console.log(`[logger] Log created | logID: ${response.data.logID}`);
    return response.data;
  } catch (error) {
    
    console.error("[logger] Failed to send log:", error.message);
  }
};

module.exports = { Log };