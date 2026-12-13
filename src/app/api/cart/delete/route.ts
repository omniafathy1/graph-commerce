import { NextResponse } from "next/server";
import { runQuery } from "../../../../lib/db";
import { getCurrentUser } from "../../../../lib/auth";
import { isSameOriginRequest } from "../../../../../src/lib/csrf";
import { parseProductIdBody } from "@/src/lib/schemas";

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request.headers)) {
  return NextResponse.json(
    { success: false, error: "طلب غير مسموح" },
    { status: 403 }
  );
}

  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json(
      { success: false, error: "لازم تسجل دخول الأول" },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "طلب غير صالح" }, { status: 400 });
  }

  const parsed = parseProductIdBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
  }
  const { productId } = parsed.data;

  try {
    await runQuery(
      `MATCH (c:Customer)-[r:HAS_IN_CART]->(p:Product)
       WHERE elementId(c) = $customerId AND elementId(p) = $productId
       DELETE r`,
      { customerId: user.customerId, productId }
    );
  } catch (error) {
    console.error("Cart delete error:", error);
    return NextResponse.json(
      { success: false, error: "حصل خطأ، حاول تاني" },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}