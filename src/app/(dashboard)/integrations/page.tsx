import { ComingSoon } from "@/components/shared/coming-soon";

export default function IntegrationsPage() {
  return (
    <ComingSoon title="Integrations" phase={2}>
      Twilio, email, Google Calendar and lead sources. Until connected, everything runs in mock mode and nothing is sent.
    </ComingSoon>
  );
}
