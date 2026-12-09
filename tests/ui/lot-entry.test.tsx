// @vitest-environment jsdom
import "./setup";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { LotForm } from "../../src/ui/forms";
import { extraction, farmLot, farmer, workspace } from "./fixture";
import { json } from "./setup";

async function open(lot?: typeof farmLot) {
  const send = vi.fn().mockResolvedValue(true);
  const user = userEvent.setup();
  render(<LotForm board={workspace()} send={send} busy={false} lot={lot} />);
  await user.click(screen.getByText(lot ? "Correct lot terms" : "Record a lot"));
  await screen.findByRole("spinbutton", { name: "Firm quantity (kg)" });
  return { user, send };
}

const quantity = () => screen.getByRole("spinbutton", { name: "Firm quantity (kg)" });
const statement = () => screen.getByRole("textbox", { name: "Farmer’s original statement" });
const minimum = () => screen.getByRole("spinbutton", { name: "Minimum rate (₹)" });
const save = () => screen.getByRole("button", { name: "Save for farmer review" });

it("keeps ambiguous inferred terms unresolved and moves focus to the validation message", async () => {
  const fetched = vi.fn().mockResolvedValue(json({ extraction: extraction({
    quantityKg: { value: "100", evidence: "100 kg" }, variety: { value: "red onion", evidence: "red onion" },
    paymentTrigger: { value: "delivery", evidence: "pay quickly" },
  }) }));
  vi.stubGlobal("fetch", fetched);
  const { user, send } = await open();
  await user.type(statement(), "100 kg red onion; pay quickly");
  await user.click(screen.getByRole("button", { name: "Draft fields with Gemini" }));
  await user.click(await screen.findByRole("button", { name: "Apply suggested fields" }));
  expect(quantity()).toHaveValue(100);
  expect(quantity()).toHaveAccessibleDescription(/Statement.*100 kg/);
  expect(screen.getByRole("spinbutton", { name: "Payment within (hours)" })).toHaveValue(null);
  expect(screen.getByRole("combobox", { name: "Payment trigger" })).toHaveValue("");
  expect(screen.getByRole("combobox", { name: "Rate basis" })).toHaveValue("");
  expect(screen.getByRole("combobox", { name: "Minimum rate unit" })).toHaveValue("");
  expect(screen.getByLabelText("Pickup from (IST)")).toHaveValue("");
  expect(send).not.toHaveBeenCalled();
  await user.click(save());
  expect(await screen.findByRole("alert")).toHaveFocus();
  expect(screen.getByRole("alert")).toHaveTextContent("Payment trigger");
  expect(quantity()).toHaveValue(100);
});

it("only copies shared terms on request, marks their source and requires a net rate before saving", async () => {
  const { user, send } = await open();
  const hub = screen.getByRole("textbox", { name: "Collection hub" });
  expect(hub).toHaveValue("");
  await user.click(screen.getByRole("button", { name: "Copy shared terms from Anita Jadhav" }));
  expect(hub).toHaveAccessibleDescription("Copied from Anita Jadhav");
  await user.clear(hub);
  await user.type(hub, "South hub");
  expect(hub).toHaveAccessibleDescription("Entered manually");
  await user.type(quantity(), "100");
  await user.type(minimum(), "26");
  await user.selectOptions(screen.getByRole("combobox", { name: "Rate basis" }), "gross");
  await user.selectOptions(screen.getByRole("combobox", { name: "Minimum rate unit" }), "kg");
  await user.click(save());
  expect(screen.getByRole("alert")).toHaveTextContent("Confirm a minimum net rate after costs.");
  expect(send).not.toHaveBeenCalled();
  await user.selectOptions(screen.getByRole("combobox", { name: "Rate basis" }), "net");
  await user.click(screen.getByRole("checkbox"));
  await user.click(save());
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    type: "draftLot", farmerId: farmer.id, terms: expect.objectContaining({
      grams: 100_000, hub: "South hub", minimum: { rupees: "26", unit: "kg" },
      payment: farmLot.terms.payment, negotiable: true,
    }),
  }));
});

it("keeps the corrected lot's terms and ignores a Gemini response for an edited draft", async () => {
  const lot = { ...farmLot, version: 3, terms: { ...farmLot.terms, hub: "Original lot hub" } };
  const { user, send } = await open(lot);
  const hub = screen.getByRole("textbox", { name: "Collection hub" });
  expect(hub).toHaveValue("Original lot hub");
  expect(hub).toHaveAccessibleDescription("Current lot");
  let resolve: (value: Response) => void = () => {};
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(done => { resolve = done; })));
  await user.click(screen.getByRole("button", { name: "Draft fields with Gemini" }));
  await user.clear(quantity());
  await user.type(quantity(), "125");
  await act(async () => resolve(json({ extraction: extraction({ quantityKg: { value: "160", evidence: "160 kg" } }) })));
  expect(await screen.findByRole("alert")).toHaveTextContent("The fields changed.");
  expect(screen.queryByRole("button", { name: "Apply suggested fields" })).not.toBeInTheDocument();
  expect(quantity()).toHaveValue(125);
  await user.click(save());
  expect(send).toHaveBeenCalledWith({ type: "correctLot", lotId: lot.id, version: 3, terms: expect.objectContaining({
    grams: 125_000, hub: "Original lot hub", minimum: lot.terms.minimum,
  }) });
  await waitFor(() => expect(screen.getByText("Correct lot terms").closest("details")).not.toHaveAttribute("open"));
});
