// @vitest-environment jsdom
import "./setup";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import Workspace from "../../src/ui/workspace";
import type { Envelope } from "../../src/server/contracts";
import { agreement, buyer, farmer, workspace } from "./fixture";
import { json } from "./setup";

function mockWorkspace(initial = workspace()) {
  let current = initial;
  let interruptedReads = 0;
  const posts: Envelope[] = [];
  const view = { set: (next: typeof current) => { current = next; }, interrupt: () => { interruptedReads++; } };
  const onCommand = vi.fn(async (_envelope: Envelope) => json({ entityId: "agreement-one", version: 2 }));
  vi.stubGlobal("fetch", vi.fn(async (_path: string, options: RequestInit) => {
    if (!options.method) {
      if (interruptedReads) { interruptedReads--; return json({ error: "Board temporarily unavailable." }, 503); }
      return json({ workspace: current });
    }
    const body = JSON.parse(String(options.body));
    if (body.action === "preview") return json({
      fingerprint: "a".repeat(64), result: { status: "feasible", reportedGrams: 160_000,
        compatibleGrams: 160_000, candidate: { ...agreement().candidate, blockers: [] }, alternatives: [], searched: 1, blockers: [] },
    });
    if (body.action === "switch") { view.set(workspace(farmer, { agreements: current.agreements })); return json({ ok: true }); }
    posts.push(body.envelope as Envelope);
    return onCommand(body.envelope);
  }));
  return { view, posts, onCommand };
}

const nav = () => within(screen.getByRole("navigation"));
const accept = () => screen.getByRole("button", { name: "Accept these terms" });

it("retains a publish acknowledgement after a failed refresh and selects the returned agreement ID", async () => {
  const { view, posts, onCommand } = mockWorkspace();
  const competitor = agreement({ id: "other", offer: { ...agreement().offer, name: "Concurrently updated contract" } });
  onCommand.mockImplementationOnce(async () => {
    view.set(workspace(undefined, { agreements: [competitor, agreement()] }));
    view.interrupt();
    return json({ entityId: agreement().id, version: 2 });
  });
  const user = userEvent.setup();
  render(<Workspace />);
  await screen.findByRole("heading", { name: "Shipment desk" });
  await user.click(nav().getByRole("button", { name: "Build a proposal" }));
  await user.click(screen.getByRole("button", { name: "Calculate proposal" }));
  await user.click(await screen.findByRole("button", { name: "Publish for acceptance" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Saved. Refresh the workspace to see the change.");
  expect(screen.getByText("Refresh to view the saved proposal.")).toBeVisible();
  expect(posts).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "Refresh workspace" }));
  expect(await screen.findByRole("heading", { name: "Sahyadri contract" })).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Proposal to review" })).toHaveValue(agreement().id);
  expect(posts).toHaveLength(1);
  expect(sessionStorage.getItem("mandi-pending-command")).toBeNull();
});

it("preserves an uncertain envelope across remounts and replays the same key once", async () => {
  const { view, posts, onCommand } = mockWorkspace(workspace(farmer, { agreements: [agreement()] }));
  onCommand.mockRejectedValueOnce(new TypeError("Connection lost"));
  onCommand.mockImplementationOnce(async () => {
    const record = agreement();
    view.set(workspace(farmer, { agreements: [{ ...record, ready: { ...record.ready, acceptedIds: [farmer.id] } }] }));
    return json({ entityId: record.id, version: record.version });
  });
  const user = userEvent.setup();
  const mounted = render(<Workspace />);
  await screen.findByRole("heading", { name: "Shipment desk" });
  await user.click(nav().getByRole("button", { name: "Agreements" }));
  await user.click(accept());
  expect(await screen.findByRole("button", { name: "Retry last action" })).toBeEnabled();
  expect(accept()).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "Sample role" })).toBeDisabled();
  expect(posts).toHaveLength(1);
  mounted.unmount();
  render(<Workspace />);
  await user.click(await screen.findByRole("button", { name: "Retry last action" }));
  await screen.findByText("Saved to the workspace.");
  await user.click(nav().getByRole("button", { name: "Agreements" }));
  expect(screen.getByText("Acceptance recorded")).toBeVisible();
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual(posts[0]);
});

it("requires a fresh review on 409 and reconciliation when the original actor differs", async () => {
  const { view, posts, onCommand } = mockWorkspace(workspace(farmer, { agreements: [agreement()] }));
  onCommand.mockResolvedValueOnce(json({ error: "Review the current revision." }, 409));
  const user = userEvent.setup();
  const mounted = render(<Workspace />);
  await screen.findByRole("heading", { name: "Shipment desk" });
  await user.click(nav().getByRole("button", { name: "Agreements" }));
  await user.click(accept());
  expect(await screen.findByRole("alert")).toHaveTextContent("Review the current revision.");
  expect(screen.queryByRole("button", { name: "Retry last action" })).not.toBeInTheDocument();
  expect(accept()).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Refresh workspace" }));
  await waitForEnabled();
  expect(posts).toHaveLength(1);
  mounted.unmount();
  sessionStorage.setItem("mandi-pending-command", JSON.stringify({ envelope: posts[0] }));
  view.set(workspace(buyer, { agreements: [agreement()] }));
  render(<Workspace />);
  expect(await screen.findByRole("button", { name: "Retry last action" })).toBeDisabled();
  await user.selectOptions(screen.getByRole("combobox", { name: "Sample role" }), farmer.id);
  await screen.findByText("Sample role changed.");
  expect(screen.getByRole("button", { name: "Retry last action" })).toBeEnabled();
  expect(posts).toHaveLength(1);
});

async function waitForEnabled() {
  await screen.findByRole("button", { name: "Accept these terms" });
  expect(accept()).toBeEnabled();
}
