import { useEffect, useRef, useState } from "react";
import type { Command, CommandReceipt, Envelope } from "../server/contracts";
import { request, RequestError } from "./client";

const journalKey = "mandi-pending-command";
type Pending = { envelope: Envelope; receipt?: CommandReceipt };
type CommandState =
  | { phase: "idle" | "saved" }
  | { phase: "sending" | "refreshing"; record?: Pending }
  | { phase: "uncertain" | "refresh-failed"; record: Pending; message: string }
  | { phase: "conflict" | "rejected"; message: string };

function remember(record?: Pending) {
  try {
    if (record) sessionStorage.setItem(journalKey, JSON.stringify(record));
    else sessionStorage.removeItem(journalKey);
  } catch { /* The in-memory record remains available when browser storage is disabled. */ }
}

function remembered(): Pending | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(journalKey) ?? "null") as Pending | null;
    return value?.envelope?.actorId && value.envelope.key && value.envelope.command ? value : undefined;
  } catch {
    return undefined;
  }
}

export function useCommands({ actorId, refresh, onAcknowledged }: {
  actorId?: string; refresh: () => Promise<unknown>; onAcknowledged: (command: Command, receipt: CommandReceipt) => void;
}) {
  const [state, setState] = useState<CommandState>({ phase: "idle" });
  const current = useRef(state);
  const transition = (next: CommandState) => { current.current = next; setState(next); };
  const active = state.phase === "sending" || state.phase === "refreshing";
  const blocked = active || state.phase === "uncertain" || state.phase === "refresh-failed" || state.phase === "conflict";

  useEffect(() => {
    const record = remembered();
    if (!record) return;
    if (record.receipt) {
      onAcknowledged(record.envelope.command, record.receipt);
      transition({ phase: "refresh-failed", record, message: "Saved. Refresh the workspace to see the change." });
    } else transition({ phase: "uncertain", record, message: "Waiting for confirmation of the last action." });
    // The journal is restored once per tab mount. Live updates come from the controller.
  }, []);

  async function reload(record?: Pending) {
    transition({ phase: "refreshing", record });
    try {
      await refresh();
      remember();
      transition({ phase: record ? "saved" : "idle" });
    } catch {
      if (record) transition({ phase: "refresh-failed", record, message: "Saved. Refresh the workspace to see the change." });
      else transition({ phase: "conflict", message: "Refresh the workspace and review the current terms." });
    }
  }

  async function deliver(record: Pending, retrying: boolean) {
    transition({ phase: "sending", record });
    remember(record);
    let receipt: CommandReceipt;
    try {
      receipt = await request<CommandReceipt>({ action: "command", envelope: record.envelope });
    } catch (error) {
      const definite = error instanceof RequestError && error.status < 500
        && !(retrying && (error.status === 401 || error.code === "actor-changed"));
      if (definite) {
        remember();
        transition({ phase: error.status === 409 ? "conflict" : "rejected", message: error.message });
      } else {
        transition({ phase: "uncertain", record,
          message: error instanceof RequestError && error.code === "actor-changed"
            ? "Restore the original role before retrying the last action."
            : "Waiting for confirmation of the last action." });
      }
      return null;
    }
    const acknowledged = { ...record, receipt };
    remember(acknowledged);
    transition({ phase: "refreshing", record: acknowledged });
    onAcknowledged(record.envelope.command, receipt);
    await reload(acknowledged);
    return receipt;
  }

  async function submit(command: Command) {
    const phase = current.current.phase;
    if (!actorId || (phase !== "idle" && phase !== "saved" && phase !== "rejected")) return null;
    return deliver({ envelope: { actorId, key: crypto.randomUUID(), command } }, false);
  }

  async function retry() {
    const latest = current.current;
    if (latest.phase === "uncertain") {
      if (actorId !== latest.record.envelope.actorId) {
        transition({ ...latest, message: "Restore the original role before retrying the last action." });
        return;
      }
      await deliver(latest.record, true);
    } else if (latest.phase === "refresh-failed") {
      await reload(latest.record);
    } else if (latest.phase === "conflict") {
      await reload();
    }
  }

  function clearFeedback() {
    if (current.current.phase === "saved" || current.current.phase === "rejected") transition({ phase: "idle" });
  }
  return { state, active, blocked, submit, retry, clearFeedback };
}
