import { statusLabel } from "./orderStatus";

export type OrderEmail = { subject: string; text: string };

const SENTENCES: Record<string, string> = {
  paid: "تم تأكيد دفع طلبك.",
  shipped: "تم شحن طلبك وهو في الطريق إليك.",
  delivered: "تم تسليم طلبك. نتمنى أن ينال إعجابك.",
  cancelled: "تم إلغاء طلبك.",
};

export function renderOrderStatusEmail(input: {
  name: string;
  toStatus: string;
}): OrderEmail {
  // The name is user-controlled: it goes only into the body, without line breaks or excess length
  const name = input.name.replace(/[\r\n]+/g, " ").trim().slice(0, 100) || "عميلنا العزيز";
  const sentence =
    SENTENCES[input.toStatus] ?? `حالة طلبك الآن: ${statusLabel(input.toStatus)}.`;

  return {
    subject: `تحديث على طلبك: ${statusLabel(input.toStatus)}`,
    text: `أهلًا ${name}،\n\n${sentence}\n\nشكرًا لتسوقك معنا.`,
  };
}