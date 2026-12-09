// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FulfilmentPanel } from "../../src/ui/fulfilment";
import { agreement, buyer, coordinator, farmer, now, workspace } from "./fixture";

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
