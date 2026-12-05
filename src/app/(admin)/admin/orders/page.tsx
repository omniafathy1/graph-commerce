import { Suspense } from "react";
import { runQuery } from "../../../../lib/db";
import { toNum } from "../../../../lib/toNum";
import { requireAdmin } from "../../../../lib/auth";
import {
  ACTION_LABELS,
  isOrderStatus,
  nextStatuses,
  statusLabel,
  type OrderStatus,
} from "../../../../lib/orderStatus";
import { updateOrderStatusAction } from "../../../actions/orders";
import { connection } from "next/server";
import Link from "next/link";


type AdminOrder = {
  id: string;
  email: string;
  createdAt: number;
  status: OrderStatus;
  total: number;
  items: number;
};

async function getOrders(): Promise<AdminOrder[]> {
    await connection();
  const records = await runQuery(`
    MATCH (c:Customer)-[:PLACED]->(o:Order)
    OPTIONAL MATCH (o)-[r:CONTAINS]->(p:Product)
    WITH c, o, sum(r.quantity * coalesce(r.unitPrice, p.price)) AS total, count(r) AS items
    RETURN elementId(o) AS id, c.email AS email, o.createdAt AS createdAt,
           coalesce(o.status, 'pending') AS status, total, items
    ORDER BY o.createdAt DESC
    LIMIT 50
  `);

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

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<p className="p-8 text-gray-500">جاري التحميل...</p>}>
      <AdminOrdersContent />
    </Suspense>
  );
}

async function AdminOrdersContent() {
  await connection();
  await requireAdmin();
  const orders = await getOrders();

  return (
    <main className="p-8 max-w-5xl mx-auto">
      <h1 className="mb-6 text-2xl font-bold">الطلبات (آخر {orders.length})</h1>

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
                  <Link href={`/admin/orders/${order.id}`} className="text-gray-700 underline">
                    السجل
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}