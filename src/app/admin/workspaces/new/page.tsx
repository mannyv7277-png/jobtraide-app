import { PageHeader } from "@/components/shared/page-header";
import { OnboardingWizard } from "@/components/admin/onboarding-wizard";

export default function NewWorkspacePage() {
  return (
    <div>
      <PageHeader title="New workspace" description="Set up a new client. They start in “Ask before sending” and in mock mode until channels are connected." />
      <OnboardingWizard />
    </div>
  );
}
