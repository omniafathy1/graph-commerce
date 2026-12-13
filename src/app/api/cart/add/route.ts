import { NextResponse } from "next/server";
import { runQuery } from "../../../../lib/db";
import { getCurrentUser } from "../../../../lib/auth";
import { isSameOriginRequest } from "../../../../../src/lib/csrf";
import { parseProductIdBody } from "@/src/lib/schemas";

export async function POST(request: Request) {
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
    
  await runQuery(
    `
    MATCH (c:Customer), (p:Product)
    WHERE elementId(c) = $customerId AND elementId(p) = $productId
    MERGE (c)-[r:HAS_IN_CART]->(p)
    ON CREATE SET r.quantity = 1
    ON MATCH SET r.quantity = r.quantity + 1
    `,
    { customerId: user.customerId, productId }
  );

  return NextResponse.json({ success: true });
}