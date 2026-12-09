// @vitest-environment jsdom
import "./setup";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import Page from "../../app/page";
import { json } from "./setup";

it("loads the hosted landing page with sample access and an English, Hindi, and Marathi language choice", async () => {
  const fetch = vi.fn().mockResolvedValue(json({ workspace: null, demoOnly: true }));
  vi.stubGlobal("fetch", fetch);
  const user = userEvent.setup();
  render(<Page />);
  expect(screen.getByRole("button", { name: "Loading workspace…" })).toBeDisabled();
  await screen.findByRole("button", { name: "Open sample workspace" });
  expect(screen.queryByText("Join with an invitation")).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledWith("/api/workspace", { cache: "no-store" });
  await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "mr");
  await waitFor(() => expect(document.documentElement).toHaveAttribute("lang", "mr"));
  expect(screen.getByRole("button", { name: "नमुना कार्यक्षेत्र उघडा" })).toBeEnabled();
});
