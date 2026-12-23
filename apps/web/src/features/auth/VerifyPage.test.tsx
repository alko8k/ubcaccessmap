import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../../lib/auth.tsx";
import { VerifyPage } from "./VerifyPage.tsx";

let verifyResponse: () => Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();

const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

const signedIn = () =>
  Response.json({
    user: { id: "u1", displayName: "someone", role: "USER", emailDomain: "student.ubc.ca" },
  });

beforeEach(() => {
  verifyResponse = async () => signedIn();
  fetchMock.mockReset();
  fetchMock.mockImplementation((url) =>
    url === "/api/auth/verify" ? verifyResponse() : Promise.resolve(Response.json({ user: null })),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// StrictMode runs effects twice, which is what used to burn the link in development.
function renderPage(path = "/auth/verify?token=a-long-enough-test-token") {
  render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider>
            <VerifyPage />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}

describe("VerifyPage", () => {
  it("leaves the link unused until the button is pressed", async () => {
    renderPage();
    // The session check is a GET; once it has gone out, effects have run.
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(screen.getByRole("button", { name: "Sign me in" })).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it("sends one request for a double click, and keeps the button focusable meanwhile", async () => {
    let respond: (response: Response) => void = () => undefined;
    verifyResponse = () => new Promise((resolve) => (respond = resolve));
    renderPage();

    const button = screen.getByRole("button", { name: "Sign me in" });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);

    await screen.findByRole("button", { name: "Signing you in…" });
    fireEvent.click(button);
    expect(posts()).toHaveLength(1);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);

    respond(signedIn());
    const heading = await screen.findByRole("heading", { name: "You’re signed in" });
    expect(document.activeElement).toBe(heading);
    expect(posts()).toHaveLength(1);
  });

  it("offers a new link when this one is used up or expired", async () => {
    verifyResponse = async () =>
      Response.json({ error: "That sign-in link has expired." }, { status: 401 });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Sign me in" }));

    const heading = await screen.findByRole("heading", { name: "That link didn’t work" });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText("That sign-in link has expired.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Send a new link" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("lets the person try again when the server couldn't be reached", async () => {
    verifyResponse = () => Promise.reject(new TypeError("Failed to fetch"));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Sign me in" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/try again/i);

    verifyResponse = async () => signedIn();
    fireEvent.click(screen.getByRole("button", { name: "Sign me in" }));
    await screen.findByRole("heading", { name: "You’re signed in" });
    expect(posts()).toHaveLength(2);
  });

  it("says so when the link has no token", () => {
    renderPage("/auth/verify");
    expect(screen.getByText("That sign-in link is missing a token.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
