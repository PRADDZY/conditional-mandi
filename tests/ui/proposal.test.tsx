// @vitest-environment jsdom
import "./setup";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { SearchResult } from "../../src/domain/engine";
import { observations } from "../../src/domain/market";
import { ProposalBuilder } from "../../src/ui/shipment";
import { agreement, farmLot, workspace } from "./fixture";
import { json } from "./setup";

const candidate = { ...agreement().candidate, blockers: [] };
const result: SearchResult = { status: "feasible", candidate, reportedGrams: 160_000,
  compatibleGrams: 160_000, searched: 1, alternatives: [], blockers: [] };

it("explains a failed or incomplete calculation while withholding publication", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json({ error: "Calculation unavailable." }, 503))
    .mockResolvedValueOnce(json({ fingerprint: "a", result: { ...result, status: "infeasible", blockers: [
      { code: "minimum", difference: 340_000 }, { code: "farmer-floor", lotId: farmLot.id, difference: 3500 },
    ], repairRate: { rupees: "29", unit: "kg" } } }))
    .mockResolvedValueOnce(json({ fingerprint: "b", result: { ...result, status: "feasible-ranking-incomplete" } }));
  vi.stubGlobal("fetch", fetch);
  const send = vi.fn();
  render(<ProposalBuilder board={workspace()} busy={false} send={send} />);
  const user = userEvent.setup();
  const calculate = screen.getByRole("button", { name: "Calculate proposal" });
  await user.click(calculate);
  expect(await screen.findByRole("alert")).toHaveTextContent("Calculation unavailable.");
  await user.click(calculate);
  expect(await screen.findByRole("heading", { name: "No feasible proposal in this scope" })).toBeVisible();
  expect(screen.getByText("340 kg below the buyer minimum")).toBeVisible();
  expect(screen.getByText(/Anita Jadhav is ₹35 below/)).toBeVisible();
  expect(screen.getByText(/Compare a buyer offer of ₹29\/kg/)).toBeVisible();
  await user.click(calculate);
  expect(await screen.findByRole("heading", { name: "Feasible composition found, ranking incomplete" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Publish for acceptance" })).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it("requires recalculation after scope changes and publishes an explicitly recalculated alternative", async () => {
  const options = { ...result, alternatives: [candidate] };
  const fetch = vi.fn().mockResolvedValueOnce(json({ fingerprint: "initial", result: options }))
    .mockResolvedValueOnce(json({ fingerprint: "current", result: options }))
    .mockResolvedValueOnce(json({ fingerprint: "alternative", result }));
  vi.stubGlobal("fetch", fetch);
  const send = vi.fn();
  render(<ProposalBuilder board={workspace()} busy={false} send={send} />);
  const user = userEvent.setup();
  const calculate = screen.getByRole("button", { name: "Calculate proposal" });
  await user.click(calculate);
  expect(await screen.findByRole("button", { name: "Publish for acceptance" })).toBeVisible();
  const include = screen.getByRole("checkbox", { name: /Anita Jadhav/ });
  await user.click(include);
  expect(calculate).toBeDisabled();
  await user.click(include);
  expect(screen.queryByRole("region", { name: "Calculation result" })).toBeNull();
  await user.click(calculate);
  const shown = await screen.findByRole("region", { name: "Calculation result" });
  await user.click(within(shown).getByText("Other feasible compositions"));
  await user.click(within(shown).getByRole("button", { name: /160 kg · ₹4,160/ }));
  const body = JSON.parse(fetch.mock.calls[2][1].body);
  expect(body.selection.exactLotIds).toEqual([farmLot.id]);
  await user.click(await screen.findByRole("button", { name: "Publish for acceptance" }));
  expect(send).toHaveBeenCalledWith({ type: "publish", selection: body.selection, fingerprint: "alternative" });
});

it("keeps Gemini guidance scoped to the calculated fingerprint and shows a recoverable outage", async () => {
  const recommendation = { action: "compare-market", observationIds: [observations[0].id, "unknown"] };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ fingerprint: "current", result }))
    .mockResolvedValueOnce(json({ error: "Gemini unavailable." }, 503))
    .mockResolvedValueOnce(json({ fingerprint: "earlier", recommendation }))
    .mockResolvedValueOnce(json({ fingerprint: "current", recommendation })));
  render(<ProposalBuilder board={workspace()} busy={false} send={vi.fn()} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Calculate proposal" }));
  const guidance = await screen.findByRole("button", { name: "Ask Gemini for next steps" });
  await user.click(guidance);
  expect(await screen.findByRole("alert")).toHaveTextContent("Gemini unavailable.");
  await user.click(guidance);
  expect(screen.queryByText("Gemini recommendation")).toBeNull();
  await user.click(guidance);
  expect(await screen.findByText("Gemini recommendation")).toBeVisible();
  expect(screen.getByRole("link", { name: "MSAMB" })).toHaveAttribute("href", observations[0].source);
  expect(screen.queryByText("unknown")).toBeNull();
});
