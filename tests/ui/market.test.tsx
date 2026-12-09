// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MarketPanel } from "../../src/ui/market";
import { buyer, coordinator, now, reviewer, workspace } from "./fixture";

it("keeps historical prices and executable offers distinct when terms are filtered", () => {
  const board = workspace();
  render(<MarketPanel board={board} busy={false} send={vi.fn()} />);
  const history = within(screen.getByRole("region", { name: "Historical wholesale observations" }));
  const offers = within(screen.getByRole("region", { name: "Buyer offers" }));
  expect(history.getByRole("row", { name: /Solapur.*2026-12-08.*₹2,600/ })).toBeVisible();
  expect(offers.getByRole("row", { name: /Sahyadri contract.*₹29\/kg/ })).toBeVisible();
  fireEvent.change(screen.getByRole("textbox", { name: "Location" }), { target: { value: " Solapur " } });
  expect(history.queryByRole("row", { name: /Dhule/ })).toBeNull();
  expect(screen.getByText("No offers match those filters.")).toBeVisible();
  fireEvent.change(screen.getByRole("textbox", { name: "Location" }), { target: { value: "Nashik" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Commodity or variety" }), { target: { value: "red onion" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Quality specification" }), { target: { value: "grade A" } });
  expect(screen.getByText("No observations match those filters.")).toBeVisible();
  const quantity = screen.getByRole("spinbutton", { name: "Shipment quantity (kg)" });
  fireEvent.change(quantity, { target: { value: "499" } });
  expect(screen.getByText("No offers match those filters.")).toBeVisible();
  fireEvent.change(quantity, { target: { value: "500" } });
  expect(offers.getByRole("row", { name: /Sahyadri contract/ })).toBeVisible();
});

it("submits buyer evidence with the entered scope and reserves review for the reviewer", async () => {
  const send = vi.fn();
  const mount = render(<MarketPanel board={workspace(buyer)} busy={false} send={send} />);
  const user = userEvent.setup();
  await user.click(screen.getByText("Submit buyer evidence"));
  await user.type(screen.getByRole("textbox", { name: "Evidence source or reference" }), "Registration 1");
  await user.type(screen.getByRole("textbox", { name: "Evidence scope" }), "Wholesale onion orders");
  await user.click(screen.getByRole("button", { name: "Submit for review" }));
  const expiresAt = new Date(+new Date(now) + 7 * 86_400_000).toISOString();
  expect(send).toHaveBeenCalledWith({ type: "submitBuyerEvidence", evidence: "Registration 1", scope: "Wholesale onion orders", expiresAt });
  const review = { buyer_id: buyer.id, status: "submitted" as const, evidence: "Registration 1", scope: "Wholesale onion orders",
    reviewer_id: null, reviewed_at: null, expires_at: new Date(expiresAt), expired: false };
  mount.rerender(<MarketPanel board={workspace(coordinator, { reviews: [review] })} busy={false} send={send} />);
  expect(screen.queryByRole("button", { name: "Mark reviewed" })).toBeNull();
  mount.rerender(<MarketPanel board={workspace(reviewer, { reviews: [review] })} busy={false} send={send} />);
  await user.click(screen.getByRole("button", { name: "Mark reviewed" }));
  expect(send).toHaveBeenLastCalledWith({ type: "reviewBuyer", buyerId: buyer.id, decision: "reviewed" });
  await user.click(screen.getByRole("button", { name: "Reject evidence" }));
  expect(send).toHaveBeenLastCalledWith({ type: "reviewBuyer", buyerId: buyer.id, decision: "rejected" });
  mount.rerender(<MarketPanel board={workspace(reviewer, { reviews: [{ ...review, expired: true }] })} busy={false} send={send} />);
  expect(screen.getByText("Expired", { exact: true })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Mark reviewed" })).toBeNull();
});
