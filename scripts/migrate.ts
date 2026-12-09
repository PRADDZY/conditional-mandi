import { database, migrate } from "../src/server/database";

const pool = database();
try {
  await migrate(pool);
  console.log("Conditional Mandi migrations applied.");
} finally {
  await pool.end();
}
