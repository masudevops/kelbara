import { router, publicProcedure } from "../trpc";
import { userRouter } from "./user";
import { organizationRouter } from "./organization";
import { boardRouter } from "./board";
import { boardAccessRouter } from "./boardAccess";
import { columnRouter } from "./column";
import { cardTypeRouter } from "./cardType";
import { customFieldRouter } from "./customField";
import { cardRouter } from "./card";
import { commentRouter } from "./comment";
import { checklistRouter } from "./checklist";
import { labelRouter } from "./label";
import { contactRouter } from "./contact";
import { membershipRouter } from "./membership";
import { dashboardRouter } from "./dashboard";
import { attachmentRouter } from "./attachment";
import { searchRouter } from "./search";
import { notificationRouter } from "./notification";
import { automationRouter } from "./automation";
import { workflowTemplateRouter } from "./workflowTemplate";
import { auditLogRouter } from "./auditLog";
import { dependencyRouter } from "./dependency";
import { workstreamRouter } from "./workstream";

export const appRouter = router({
  health: publicProcedure.query(() => ({
    ok: true,
    timestamp: new Date().toISOString(),
  })),
  user: userRouter,
  organization: organizationRouter,
  board: boardRouter,
  boardAccess: boardAccessRouter,
  column: columnRouter,
  cardType: cardTypeRouter,
  workstream: workstreamRouter,
  customField: customFieldRouter,
  card: cardRouter,
  dependency: dependencyRouter,
  comment: commentRouter,
  checklist: checklistRouter,
  label: labelRouter,
  contact: contactRouter,
  membership: membershipRouter,
  dashboard: dashboardRouter,
  attachment: attachmentRouter,
  search: searchRouter,
  notification: notificationRouter,
  automation: automationRouter,
  workflowTemplate: workflowTemplateRouter,
  auditLog: auditLogRouter,
});

export type AppRouter = typeof appRouter;
