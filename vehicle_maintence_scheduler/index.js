require("dotenv").config();
const { runScheduler } = require("./src/scheduler");
const { getValidToken } = require("../logging_middleware/src/auth");
const { Log } = require("../logging_middleware/src/index");

const main = async () => {
  try {
    await Log("backend", "info", "service", "Vehicle maintenance scheduler service starting up");
    
    const token = await getValidToken();
    const results = await runScheduler(token);

    console.log("\nSCHEDULER RESULTS\n");
    results.forEach((result) => {
      console.log(`Depot ID       : ${result.depotID}`);
      console.log(`Hours Available: ${result.mechanicHoursAvailable}`);
      console.log(`Hours Used     : ${result.totalHoursUsed}`);
      console.log(`Max Impact     : ${result.maxImpactScore}`);
      console.log(`Tasks Selected : ${result.tasksSelected}`);
      console.log("Tasks:");
      result.tasks.forEach((t) => {
        console.log(`  - TaskID: ${t.TaskID} | Duration: ${t.Duration}h | Impact: ${t.Impact}`);
      });
      console.log("\n");
    });

    await Log("backend", "info", "service", "Scheduler results displayed successfully");
  } catch (error) {
    await Log("backend", "fatal", "service", `Scheduler service crashed: ${error.message}`);
    console.error("Fatal error:", error.message);
  }
};

main();