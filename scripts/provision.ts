import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { closeDatabase, database, transaction } from "../src/server/database";
import { digest } from "../src/server/session";

const manifest = z.object({
  name: z.string().trim().min(1).max(120),
  actors: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    role: z.enum(["coordinator", "farmer", "buyer", "reviewer"]),
  })).min(1).max(100),
});

const pool = database();
try {
  const [source] = process.argv.slice(2);
  if (!source) throw new Error("Provide a JSON workspace manifest path or an existing actor ID for a fresh invitation.");
  const invitations = await transaction(pool, async db => {
    let actors: { id: string; name: string; role: string }[];
    const actorId = z.uuid().safeParse(source);
    if (actorId.success) {
      const result = await db.query<typeof actors[number]>(
        "SELECT a.id, a.name, a.role FROM actors a JOIN workspaces w ON a.workspace_id = w.id WHERE a.id = $1 AND NOT w.demo",
        [actorId.data],
      );
      if (!result.rowCount) throw new Error("No real workspace actor has that ID.");
      actors = result.rows;
    } else {
      const workspace = manifest.parse(JSON.parse(await readFile(source, "utf8")));
      if (!workspace.actors.some(actor => actor.role === "coordinator")) throw new Error("A workspace needs a coordinator.");
      const workspaceId = randomUUID();
      await db.query("INSERT INTO workspaces (id, name, demo) VALUES ($1, $2, false)", [workspaceId, workspace.name]);
      actors = workspace.actors.map(actor => ({ ...actor, id: randomUUID() }));
      for (const actor of actors) {
        await db.query("INSERT INTO actors (id, workspace_id, name, role) VALUES ($1, $2, $3, $4)",
          [actor.id, workspaceId, actor.name, actor.role]);
      }
    }
    const result = [];
    for (const actor of actors) {
      const code = randomBytes(32).toString("base64url");
      await db.query("INSERT INTO invites VALUES ($1, $2, clock_timestamp() + interval '24 hours')", [digest(code), actor.id]);
      result.push({ ...actor, code });
    }
    return result;
  });
  for (const invite of invitations) console.log(`${invite.name} · ${invite.role} · ${invite.id}\n  One-time invite: ${invite.code}`);
} finally {
  await closeDatabase(pool);
}
