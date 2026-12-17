import { inboundTextRoute } from "@/lib/webhooks/inbound-text-route";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return inboundTextRoute(req, "whatsapp");
}
