import { z } from "zod";

export const dashboardOverviewSchema = z.object({
  organizationId: z.string(),
  /// The viewer's calendar date ("YYYY-MM-DD", browser time zone). Due
  /// dates are calendar dates, so overdue / due-soon compare against this.
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const dashboardStatsSchema = z.object({
  organizationId: z.string(),
});
