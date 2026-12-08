import { Suspense } from "react";
import Link from "next/link";
import { runQuery } from "../../../../lib/db";
import { toNum } from "../../../../lib/toNum";
import { requireAdmin } from "../../../../lib/auth";
import { decodeCursor, paginate, type Cursor } from "../../../../lib/pagination";
import {
  ACTION_LABELS,
  isOrderStatus,
  nextStatuses,
  statusLabel,
  type OrderStatus,
} from "../../../../lib/orderStatus";
import { updateOrderStatusAction } from "../../../actions/orders";

const PAGE_SIZE = 20;

type AdminOrder = {
  id: string;
  email: string;
  createdAt: number;
  status: OrderStatus;
  total: number;
  items: number;
};

async function getOrders(cursor: Cursor | null): Promise<AdminOrder[]> {
  const records = await runQuery(
    `
    MATCH (c:Customer)-[:PLACED]->(o:Order)
    WHERE $hasCursor = false
       OR o.createdAt < $at
       OR (o.createdAt = $at AND elementId(o) < $id)
    OPTIONAL MATCH (o)-[r:CONTAINS]->(p:Product)
    WITH c, o, sum(r.quantity * coalesce(r.unitPrice, p.price)) AS total, count(r) AS items
    RETURN elementId(o) AS id, c.email AS email, o.createdAt AS createdAt,
           coalesce(o.status, 'pending') AS status, total, items
    ORDER BY createdAt DESC, id DESC
    LIMIT toInteger($limit)
    `,
    {
      hasCursor: cursor !== null,
      at: cursor?.at ?? 0,
      id: cursor?.id ?? "",
      limit: PAGE_SIZE + 1, 
    }
  );

  return records.map((r) => {
    const status = r.get("status");
    return {
      id: r.get("id") as string,
      email: r.get("email") as string,
      createdAt: toNum(r.get("createdAt")),
      status: isOrderStatus(status) ? status : "pending",
      total: toNum(r.get("total")),
      items: toNum(r.get("items")),
    };
  });
}

export default function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-gray-500">جاري التحميل...</p>}>
      <AdminOrdersContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminOrdersContent({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  await requireAdmin();

  const { cursor: rawCursor } = await searchParams;
  // cursor غلط أو متعدّل: نرجع للصفحة الأولى بدل ما نوقّع الصفحة
  const cursor = decodeCursor(typeof rawCursor === "string" ? rawCursor : null);

  const { items: orders, nextCursor } = paginate(await getOrders(cursor), PAGE_SIZE);

  return (
    <main className="mx-auto max-w-5xl p-8">
      <h1 className="mb-6 text-2xl font-bold">الطلبات</h1>

      {orders.length === 0 ? (
        <p className="text-gray-700">مفيش طلبات هنا.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2 text-start">العميل</th>
                <th className="p-2 text-start">التاريخ</th>
                <th className="p-2 text-start">المنتجات</th>
                <th className="p-2 text-start">الإجمالي</th>
                <th className="p-2 text-start">الحالة</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-b">
                  <td className="p-2">{order.email}</td>
                  <td className="p-2">
                    {new Date(order.createdAt).toLocaleString("ar-EG")}
                  </td>
                  <td className="p-2">{order.items}</td>
                  <td className="p-2">{order.total} جنيه</td>
                  <td className="p-2">{statusLabel(order.status)}</td>
                  <td className="flex gap-3 p-2">
                    {nextStatuses(order.status).map((to) => (
                      <form key={to} action={updateOrderStatusAction}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="to" value={to} />
                        <button
                          className={
                            to === "cancelled"
                              ? "text-red-700 underline"
                              : "text-blue-700 underline"
                          }
                        >
                          {ACTION_LABELS[to]}
                        </button>
                      </form>
                    ))}
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="text-gray-700 underline"
                    >
                      السجل
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <nav className="mt-6 flex items-center justify-between text-sm">
        {cursor ? (
          <Link href="/admin/orders" className="text-blue-700 underline">
            الصفحة الأولى
          </Link>
        ) : (
          <span />
        )}
        {nextCursor ? (
          <Link
            href={`/admin/orders?cursor=${nextCursor}`}
            className="text-blue-700 underline"
          >
            الطلبات الأقدم
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </main>
  );
}