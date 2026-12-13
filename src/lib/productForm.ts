import { z } from "zod";
import { field, firstIssue } from "./validation";

const NAME_MSG = "اسم المنتج مطلوب (100 حرف كحد أقصى)";
const DESCRIPTION_MSG = "الوصف طويل أوي (1000 حرف كحد أقصى)";
const PRICE_MSG = "السعر لازم يكون رقم صحيح أكبر من صفر";
const CATEGORY_MSG = "اختار تصنيف";
const STOCK_MSG = "المخزون لازم يكون رقم صحيح (0 أو أكتر)";

const ProductSchema = z.object({
  name: z.string().trim().min(1, NAME_MSG).max(100, NAME_MSG),
  description: z.string().trim().max(1000, DESCRIPTION_MSG),
  price: z
    .string()
    .trim()
    .regex(/^\d+$/, PRICE_MSG)
    .transform(Number)
    .refine((n) => Number.isSafeInteger(n) && n > 0, PRICE_MSG),
  category: z.string().trim().min(1, CATEGORY_MSG),
  stock: z
    .string()
    .trim()
    .regex(/^\d*$/, STOCK_MSG)
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((n) => n === null || Number.isSafeInteger(n), STOCK_MSG),
});

export type ProductInput = z.infer<typeof ProductSchema>;

export type ParsedProduct =
  | { ok: false; error: string; values: Record<string, string> }
  | { ok: true; data: ProductInput };

export function parseProductForm(formData: FormData): ParsedProduct {
  const raw = {
    name: field(formData, "name"),
    description: field(formData, "description"),
    price: field(formData, "price"),
    category: field(formData, "category"),
    stock: field(formData, "stock"),
  };

  // Values returned to the form if there is an error
  const values = {
    name: raw.name.trim(),
    description: raw.description.trim(),
    category: raw.category.trim(),
    price: raw.price.trim(),
    stock: raw.stock.trim(),
  };

  const result = ProductSchema.safeParse(raw);
  if (!result.success) {
    return { ok: false, error: firstIssue(result.error), values };
  }
  return { ok: true, data: result.data };
}