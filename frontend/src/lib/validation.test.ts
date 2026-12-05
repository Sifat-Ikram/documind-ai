import { loginSchema, passwordSchema, registerSchema } from "./validation";

describe("passwordSchema", () => {
  it("accepts a password with mixed case, a number and length", () => {
    expect(passwordSchema.safeParse("Str0ngPassw0rd").success).toBe(true);
  });

  it("rejects a short password", () => {
    expect(passwordSchema.safeParse("Ab1").success).toBe(false);
  });

  it("rejects a password without a number", () => {
    expect(passwordSchema.safeParse("NoNumbersHere").success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("normalises the email", () => {
    const parsed = loginSchema.parse({
      email: "  User@Example.COM ",
      password: "anything",
    });
    expect(parsed.email).toBe("user@example.com");
  });

  it("rejects a malformed email", () => {
    expect(
      loginSchema.safeParse({ email: "not-an-email", password: "x" }).success,
    ).toBe(false);
  });
});

describe("registerSchema", () => {
  it("requires a name", () => {
    const result = registerSchema.safeParse({
      name: "",
      email: "user@example.com",
      password: "Str0ngPassw0rd",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a complete form", () => {
    const result = registerSchema.safeParse({
      name: "Sifat Kram",
      email: "user@example.com",
      password: "Str0ngPassw0rd",
    });
    expect(result.success).toBe(true);
  });
});
