import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeAll, expect, it, vi } from "vitest";
import { createSubmission } from "../../api/client.ts";
import { AddWashroomDialog } from "./AddWashroomDialog.tsx";

vi.mock("../../api/client.ts", () => ({
  createSubmission: vi.fn(async () => ({ id: "s1", status: "pending" })),
}));

// jsdom has no modal dialogs.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
});

it("sends only the facts the person answered", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AddWashroomDialog building={{ id: "b1", name: "Nest" }} open onClose={() => undefined} />
    </QueryClientProvider>,
  );
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  fill("Name", "Level 2");
  fill("Floor", "2");
  fill("Type", "all_gender");
  fill("How to get there", "Past the stairs.");
  fill("Grab bars", "yes");
  fill("Accessible stall", "no");
  fill("Accessible stall", "");
  fireEvent.click(screen.getByRole("button", { name: "Send for review" }));

  expect(await screen.findByText(/an admin will review it/i)).toBeTruthy();
  expect(createSubmission).toHaveBeenCalledWith("b1", {
    name: "Level 2",
    floor: "2",
    genderType: "all_gender",
    hours: "",
    directions: "Past the stairs.",
    facts: { grabBars: "yes" },
  });
  // The form is gone, so focus must not be lost with it.
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Done" }));
});
