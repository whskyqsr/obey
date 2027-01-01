import { describe, expect, it } from "vitest";
import { plainError } from "./client";

describe("plainError", () => {
  it("makes the server's phrase a sentence", () => {
    expect(plainError("pick a time in the future")).toBe("Pick a time in the future.");
    expect(plainError("We just sent one. Wait a minute before asking for another.")).toBe("We just sent one. Wait a minute before asking for another.");
  });
  it("says what happened to a task that already changed", () => {
    expect(plainError("occurrence is cancelled", 409)).toBe("That task was already skipped.");
    expect(plainError("occurrence is completed", 409)).toBe("That task is already done.");
  });
  it("hides developer wording", () => {
    expect(plainError("invalid dueAt")).toBe("Something went wrong. Try again.");
    expect(plainError("assignee is not in this relationship")).toBe("Assignee is not in this dynamic.");
    expect(plainError("anything", 500)).toBe("Something went wrong on our side. Try again.");
  });
});
