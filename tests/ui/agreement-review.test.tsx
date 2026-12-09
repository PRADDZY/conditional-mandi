// @vitest-environment jsdom
import "./setup";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { AgreementPanel } from "../../src/ui/shipment";
import { LanguagePicker, LanguageProvider } from "../../src/ui/language";
import { agreement, buyer, workspace } from "./fixture";

it("presents the gross rate and invoice beside consent, with each historical rate in its own unit", async () => {
  const original = { rupees: "2900", unit: "quintal" } as const;
  const current = { rupees: "29", unit: "kg" } as const;
  const base = agreement();
  const item = agreement({
    candidate: { ...base.candidate, allocations: [] },
    history: [
      { version: 2, grams: 160_000, rate: current, changes: [
        { label: "Buyer gross rate", before: { kind: "rate", value: original }, after: { kind: "rate", value: current } },
      ], compositionChanged: false },
      { version: 1, grams: 160_000, rate: original, changes: [], compositionChanged: false },
    ],
  });
  const user = userEvent.setup();
  const send = vi.fn().mockResolvedValue({ entityId: item.id, version: 2 });
  render(<LanguageProvider><LanguagePicker /><AgreementPanel board={workspace(buyer)} agreement={item}
    send={send} busy={false} onRevise={vi.fn()} /></LanguageProvider>);
  expect(screen.getByRole("heading", { name: "Sahyadri contract" })).toBeInTheDocument();
  expect(screen.getByText("₹29/kg", { exact: true })).toBeVisible();
  expect(screen.getAllByText("₹4,640", { exact: true })[0]).toBeVisible();
  expect(screen.getByText("Buyer gross rate changed from ₹2900/quintal to ₹29/kg")).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: "Minimum" })).not.toBeInTheDocument();
  await user.click(screen.getByText("Revision history", { exact: true }));
  expect(screen.getByText("Version 1 · 160 kg · ₹2900/quintal")).toBeInTheDocument();
  await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "mr");
  expect(screen.getByText("₹29/kg", { exact: true })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "या अटी स्वीकारा" }));
  expect(send).toHaveBeenCalledWith({ type: "accept", agreementId: item.id, version: 2 });
});
