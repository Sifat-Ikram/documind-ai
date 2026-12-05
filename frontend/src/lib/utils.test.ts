import { formatBytes, initials, plural, safeNextPath } from "./utils";

describe("safeNextPath()", () => {
  it("keeps an in-app path", () => {
    expect(safeNextPath("/documents/123")).toBe("/documents/123");
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(safeNextPath("https://evil.example/steal")).toBe("/dashboard");
    expect(safeNextPath("//evil.example/steal")).toBe("/dashboard");
  });

  it("rejects auth pages and a missing value", () => {
    expect(safeNextPath("/login")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});

describe("formatBytes()", () => {
  it("scales units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});

describe("initials()", () => {
  it("takes the first letters of the first two words", () => {
    expect(initials("Sifat Kram")).toBe("SK");
    expect(initials("Madonna")).toBe("M");
  });
});

describe("plural()", () => {
  it("uses the singular for one", () => {
    expect(plural(1, "document")).toBe("1 document");
  });

  it("adds an s for many", () => {
    expect(plural(3, "document")).toBe("3 documents");
  });
});
