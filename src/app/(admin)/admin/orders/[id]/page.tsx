import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "../../../../../lib/auth";
import { getOrderHistory } from "../../../../../lib/orderEvents";
import { statusLabel } from "../../../../../lib/orderStatus";
import { logger } from "../../../../../lib/logger";
import { decodeRouteParam } from "../../../../../../src/lib/routeParam";

const ACTOR_LABELS: Record<string, string> = { admin: "أدمن", customer: "العميل" };

export default function OrderHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-gray-500">جاري التحميل...</p>}>
      <OrderHistoryContent params={params} />
    </Suspense>
  );
}

async function OrderHistoryContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id: rawId } = await params;
  const id = decodeRouteParam(rawId);
  const history = await getOrderHistory(id);
  
  logger.info({ id, found: history !== null }, "TEMP order history lookup");

  if (!history) notFound();

  const format = (ms: number) => new Date(ms).toLocaleString("ar-EG");

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/admin/orders" className="text-sm text-blue-700 underline">
        ← الطلبات
      </Link>
      <h1 className="mb-6 mt-4 text-2xl font-bold">سجل الطلب</h1>

      <ol className="space-y-4 border-s ps-4">
        <li>
          <p className="font-medium">تم إنشاء الطلب</p>
          <p className="text-sm text-gray-700">{format(history.createdAt)}</p>
        </li>
        {history.events.map((e) => (
          <li key={e.id}>
            <p className="font-medium">
              {statusLabel(e.fromStatus)} ← {statusLabel(e.toStatus)}
            </p>
            <p className="text-sm text-gray-700">
              {ACTOR_LABELS[e.actor] ?? e.actor}
              {e.actorEmail ? ` (${e.actorEmail})` : " (حساب غير متاح)"} ·{" "}
              {format(e.at)}
            </p>
          </li>
        ))}
      </ol>
    </main>
  );
}