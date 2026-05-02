const axios = require("axios");
const { Log } = require("../../logging_middleware/src/index");

const DEPOTS_URL = "http://20.207.122.201/evaluation-service/depots";
const VEHICLES_URL = "http://20.207.122.201/evaluation-service/vehicles";


const fetchDepots = async (token) => {
  try {
    const response = await axios.get(DEPOTS_URL, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await Log("backend", "info", "service", "Depots fetched successfully");
    return response.data.depots;
  } catch (error) {
    await Log("backend", "error", "service", `Failed to fetch depots: ${error.message}`);
    throw error;
  }
};


const fetchVehicles = async (token) => {
  try {
    const response = await axios.get(VEHICLES_URL, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await Log("backend", "info", "service", "Vehicles fetched successfully");
    return response.data.vehicles;
  } catch (error) {
    await Log("backend", "error", "service", `Failed to fetch vehicles: ${error.message}`);
    throw error;
  }
};



const knapsack = (capacity, tasks) => {
  const n = tasks.length;


  const dp = Array.from({ length: n + 1 }, () => new Array(capacity + 1).fill(0));

  for (let i = 1; i <= n; i++) {
    const { Duration, Impact } = tasks[i - 1];
    for (let w = 0; w <= capacity; w++) {
      
      dp[i][w] = dp[i - 1][w];
      
      if (Duration <= w) {
        dp[i][w] = Math.max(dp[i][w], dp[i - 1][w - Duration] + Impact);
      }
    }
  }


  const selectedTasks = [];
  let w = capacity;
  for (let i = n; i >= 1; i--) {
    if (dp[i][w] !== dp[i - 1][w]) {
      selectedTasks.push(tasks[i - 1]);
      w -= tasks[i - 1].Duration;
    }
  }

  return {
    maxImpact: dp[n][capacity],
    selectedTasks,
  };
};


const runScheduler = async (token) => {
  await Log("backend", "info", "service", "Vehicle maintenance scheduler started");

  const depots = await fetchDepots(token);
  const vehicles = await fetchVehicles(token);

  await Log(
    "backend",
    "info",
    "service",
    `Processing ${depots.length} depots and ${vehicles.length} vehicle tasks`
  );

  const results = [];

  for (const depot of depots) {
    const { ID, MechanicHours } = depot;

    await Log(
      "backend",
      "info",
      "service",
      `Running knapsack optimization for a depot with available mechanic hours`
    );

    const { maxImpact, selectedTasks } = knapsack(MechanicHours, vehicles);

    const result = {
      depotID: ID,
      mechanicHoursAvailable: MechanicHours,
      totalHoursUsed: selectedTasks.reduce((sum, t) => sum + t.Duration, 0),
      maxImpactScore: maxImpact,
      tasksSelected: selectedTasks.length,
      tasks: selectedTasks,
    };

    results.push(result);

    await Log(
      "backend",
      "info",
      "service",
      `Depot ${ID} — max impact: ${maxImpact}, tasks selected: ${selectedTasks.length}`
    );
  }

  await Log("backend", "info", "service", "Scheduler completed successfully");
  return results;
};

module.exports = { runScheduler };