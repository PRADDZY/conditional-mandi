// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FulfilmentPanel } from "../../src/ui/fulfilment";
import { agreement, buyer, coordinator, farmer, now, reviewer, workspace } from "./fixture";

const ready = { ...agreement().ready, status: "settling" as const };
const payment = { id: "reported", payer_id: coordinator.id, payee_id: farmer.id, paise: "10000", reported_at: new Date(now),
  received_at: null, reference: "payout-1" };
const balance = { payeeId: farmer.id, kind: "fpo-to-farmer" as const, amountDuePaise: 25000, reportedPaise: 10000,
  receivedPaise: 0, unreportedPaise: 15000, unreceivedPaise: 25000, status: "receipt-overdue" as const, dueAt: "2026-12-09T12:30:00Z" };

it("renders projected balances and lets only the recipient confirm a reported payment", async () => {
  const send = vi.fn();
  const shipment = agreement({ state: "settling", ready, payments: [payment], settlement: [balance] });
  render(<FulfilmentPanel board={workspace(farmer)} agreement={shipment} busy={false} send={send} />);
  expect(screen.getByText(/Receipt overdue/)).toBeVisible();
  expect(screen.getByText(/6:00\s*pm IST/i)).toBeVisible();
  expect(screen.getByText("Still unreported").nextElementSibling).toHaveTextContent("₹150");
  expect(screen.getByText("Still unreceived").nextElementSibling).toHaveTextContent("₹250");
  expect(screen.getByText("Confirmed received").nextElementSibling).toHaveTextContent("₹0");
  expect(screen.getByText("Payment reported")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Report payment" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Confirm receipt" }));
  expect(send).toHaveBeenCalledWith({ type: "confirmReceipt", agreementId: shipment.id, version: shipment.version, paymentId: payment.id });
});

it("uses the server’s unreported amount as the maximum for the payer form", async () => {
  const send = vi.fn();
  const shipment = agreement({ state: "settling", ready, settlement: [{ ...balance, kind: "buyer-to-fpo", payeeId: coordinator.id }] });
  render(<FulfilmentPanel board={workspace(buyer)} agreement={shipment} busy={false} send={send} />);
  const user = userEvent.setup();
  await user.click(screen.getByText(/Report buyer payment/));
  const amount = screen.getByRole("spinbutton", { name: "Payment amount (₹)" });
  expect(amount).toHaveAttribute("max", "150");
  await user.clear(amount);
  await user.type(amount, "64.25");
  fireEvent.change(screen.getByRole("textbox", { name: "Payment reference" }), { target: { value: "bank-2" } });
  await user.click(screen.getByRole("button", { name: "Report payment" }));
  expect(send).toHaveBeenCalledWith({ type: "reportPayment", agreementId: shipment.id, version: shipment.version,
    payeeId: coordinator.id, paise: 6425, reference: "bank-2" });
  expect(screen.queryByRole("button", { name: "Confirm receipt" })).toBeNull();
});

it("records handover, inspects exact lot weights and gives issue resolution to the reviewer", async () => {
  const send = vi.fn();
  const pickup = agreement({ ready: { ...ready, status: "ready" } });
  const context = { agreementId: pickup.id, version: pickup.version };
  const view = render(<FulfilmentPanel board={workspace()} agreement={pickup} busy={false} send={send} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole("textbox", { name: "Handover evidence reference" }), "WEIGHT-1");
  await user.click(screen.getByRole("button", { name: "Record handover" }));
  expect(send).toHaveBeenLastCalledWith({ type: "handover", ...context, reference: "WEIGHT-1" });
  const transit = agreement({ ready: { ...ready, status: "in_transit" }, state: "in_transit", fulfilment: [
    { type: "handover", occurred_at: new Date(now), data: { reference: "WEIGHT-1", weighedGrams: 160000, handedOverGrams: 160000 } },
  ] });
  view.rerender(<FulfilmentPanel board={workspace(buyer)} agreement={transit} busy={false} send={send} />);
  expect(screen.getByText("WEIGHT-1", { exact: true })).toBeVisible();
  const accepted = screen.getByRole("spinbutton", { name: "Lot 1 accepted (kg)" });
  fireEvent.change(accepted, { target: { value: "159.125" } });
  await user.type(screen.getByRole("textbox", { name: "Delivery evidence reference" }), "INSPECT-1");
  await user.click(screen.getByRole("button", { name: "Record delivery" }));
  expect(send).toHaveBeenLastCalledWith({ type: "deliver", ...context, reference: "INSPECT-1",
    accepted: [{ lotId: transit.deliveryLots[0].id, grams: 159125 }] });
  await user.click(screen.getByText("Raise a fulfilment or payment issue"));
  await user.type(screen.getByRole("textbox", { name: "Issue details and evidence" }), "Check rejected weight.");
  await user.click(screen.getByRole("button", { name: "Record issue" }));
  expect(send).toHaveBeenLastCalledWith({ type: "raiseIssue", ...context, description: "Check rejected weight." });
  const issue = { id: "issue", actor_id: buyer.id, description: "Check rejected weight.",
    created_at: new Date(now), resolved_at: null, resolution: null };
  const withIssue = { ...transit, issues: [issue] };
  view.rerender(<FulfilmentPanel board={workspace(buyer)} agreement={withIssue} busy={false} send={send} />);
  expect(screen.queryByRole("button", { name: "Resolve issue" })).toBeNull();
  view.rerender(<FulfilmentPanel board={workspace(reviewer)} agreement={withIssue} busy={false} send={send} />);
  await user.type(screen.getByRole("textbox", { name: "Resolution and custody decision" }), "Confirmed the buyer retains the lot.");
  await user.click(screen.getByRole("button", { name: "Resolve issue" }));
  expect(send).toHaveBeenLastCalledWith({ type: "resolveIssue", ...context, issueId: issue.id, resolution: "Confirmed the buyer retains the lot." });
});
