import Link from "next/link";

export default function PaginationNav({
  basePath,
  hasCursor,
  nextCursor,
}: {
  basePath: string;
  hasCursor: boolean;
  nextCursor: string | null;
}) {
  return (
    <nav
      aria-label="التنقل بين الصفحات"
      className="mt-6 flex items-center justify-between text-sm"
    >
      {hasCursor ? (
        <Link href={basePath} className="text-blue-700 underline">
          الصفحة الأولى
        </Link>
      ) : (
        <span />
      )}
      {nextCursor ? (
        <Link href={`${basePath}?cursor=${nextCursor}`} className="text-blue-700 underline">
          الطلبات الأقدم
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}