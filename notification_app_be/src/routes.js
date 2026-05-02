const express = require("express");
const { Log } = require("../../logging_middleware/src/index");
const { getPriorityInbox } = require("./priorityInbox");
const { getValidToken } = require("../../logging_middleware/src/auth");

const router = express.Router();


router.get("/health", async (req, res) => {
  await Log("backend", "info", "service", "Health check endpoint called");
  res.status(200).json({ status: "ok", message: "Server is running" });
});


router.post("/log", async (req, res) => {
  const { stack, level, package: pkg, message } = req.body;

  if (!stack || !level || !pkg || !message) {
    await Log("backend", "warn", "handler", "Missing required fields in log request");
    return res.status(400).json({ error: "All fields are required: stack, level, package, message" });
  }

  try {
    const result = await Log(stack, level, pkg, message);
    res.status(200).json({ success: true, logID: result.logID });
  } catch (error) {
    await Log("backend", "error", "handler", `Log request failed: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});


router.get("/notifications/priority", async (req, res) => {
  try {
    const n = parseInt(req.query.n) || 10;

    await Log("backend", "info", "route", "Priority inbox endpoint called");

    const token = await getValidToken();
    const topNotifications = await getPriorityInbox(token, n);

    res.status(200).json({
      count: topNotifications.length,
      notifications: topNotifications,
    });
  } catch (error) {
    await Log("backend", "error", "route", `Priority inbox request failed: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;