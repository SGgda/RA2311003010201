const axios = require("axios");
const { Log } = require("../../logging_middleware/src/index");

const NOTIFICATIONS_URL = "http://20.207.122.201/evaluation-service/notifications";


const TYPE_WEIGHTS = {
  Placement: 3,
  Result: 2,
  Event: 1,
};

const fetchNotifications = async (token) => {
  try {
    const response = await axios.get(NOTIFICATIONS_URL, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await Log("backend", "info", "service", "Notifications fetched successfully from API");
    return response.data.notifications;
  } catch (error) {
    await Log("backend", "error", "service", `Failed to fetch notifications: ${error.message}`);
    throw error;
  }
};

const calculatePriorityScore = (notification) => {
  const typeWeight = TYPE_WEIGHTS[notification.Type] || 0;
  const createdAt = new Date(notification.Timestamp).getTime();
  const now = Date.now();
  const millisecondsSinceCreated = now - createdAt;

  
  return typeWeight * 1000 + 1 / millisecondsSinceCreated;
};

const getTopNByPriority = (notifications, n) => {
  const scored = notifications.map((notification) => ({
    ...notification,
    priorityScore: calculatePriorityScore(notification),
  }));

  
  scored.sort((a, b) => b.priorityScore - a.priorityScore);

  return scored.slice(0, n);
};

const getPriorityInbox = async (token, n = 10) => {
  await Log("backend", "info", "service", `Fetching priority inbox with top ${n} notifications`);

  const notifications = await fetchNotifications(token);

  await Log(
    "backend",
    "info",
    "service",
    `Total notifications received, running priority ranking`
  );

  const topN = getTopNByPriority(notifications, n);

  await Log(
    "backend",
    "info",
    "service",
    `Priority inbox computed successfully`
  );

  return topN;
};

module.exports = { getPriorityInbox };