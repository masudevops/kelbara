import { requireServerCaller, getOrgBySlugOrNotFound } from "@/server/caller";
import { DashboardView } from "@/components/dashboard/DashboardView";

export default async function WorkspaceHome({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const caller = await requireServerCaller();
  const organization = await getOrgBySlugOrNotFound(caller, orgSlug);

  // Data loads client-side: "today" depends on the viewer's time zone.
  return <DashboardView organizationId={organization.id} orgSlug={orgSlug} />;
}
