import { z } from "zod";
import { normalizeEmail } from "./email";
import { field, firstIssue, type Parsed } from "./validation";

const EMAIL_MSG = "الإيميل غير صالح";

const email = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.string().email(EMAIL_MSG).max(254, EMAIL_MSG));

// bcrypt uses only the first 72 bytes; Arabic characters use two bytes each
const MAX_PASSWORD_BYTES = 72;

const SignupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "الاسم مطلوب")
    .max(100, "الاسم طويل أوي (100 حرف كحد أقصى)"),
  email,
  // Do not trim passwords; spaces are part of the credential
  password: z
    .string()
    .min(6, "الباسورد 6 حروف على الأقل")
    .refine(
      (p) => new TextEncoder().encode(p).length <= MAX_PASSWORD_BYTES,
      "الباسورد طويل أوي (72 بايت كحد أقصى، حوالي 36 حرف عربي)"
    ),
});

const LoginSchema = z.object({
  email,
  password: z.string().min(1, "الإيميل والباسورد مطلوبين"),
});

const ProductIdBody = z.object({ productId: z.string().min(1).max(200) });

export type SignupInput = z.infer<typeof SignupSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;

export function parseSignup(formData: FormData): Parsed<SignupInput> {
  const result = SignupSchema.safeParse({
    name: field(formData, "name"),
    email: field(formData, "email"),
    password: field(formData, "password"),
  });
  return result.success
    ? { ok: true, data: result.data }
    : { ok: false, error: firstIssue(result.error) };
}

export function parseLogin(formData: FormData): Parsed<LoginInput> {
  const result = LoginSchema.safeParse({
    email: field(formData, "email"),
    password: field(formData, "password"),
  });
  return result.success
    ? { ok: true, data: result.data }
    : { ok: false, error: firstIssue(result.error) };
}

/** Parse a JSON body, requiring productId and stripping any extra fields */
export function parseProductIdBody(body: unknown): Parsed<{ productId: string }> {
  const result = ProductIdBody.safeParse(body);
  return result.success
    ? { ok: true, data: result.data }
    : { ok: false, error: "طلب غير صالح" };
}