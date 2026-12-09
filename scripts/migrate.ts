import { closeDatabase, database } from "../src/server/database";
import { migrate } from "./migrations";

const pool = database();
try {
  await migrate(pool);
  console.log("Conditional Mandi migrations applied.");
} finally {
  await closeDatabase(pool);
}
