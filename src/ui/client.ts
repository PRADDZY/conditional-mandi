import type { Command } from "../server/contracts";

export type Send = (command: Command) => Promise<boolean>;

export async function request<T>(body?: unknown): Promise<T> {
  const response = await fetch("/api/workspace", body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new RequestError(data.error ?? "The request could not be completed.", response.status);
  return data as T;
}

export class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
