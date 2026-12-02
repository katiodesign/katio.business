BEGIN;
CREATE TABLE "Calendar" (
    "id" TEXT NOT NULL,
    "systemKey" TEXT,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Calendar_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkBlock" (
    "id" TEXT NOT NULL,
    "workItemId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "WorkBlock_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkChecklistItem" (
    "id" TEXT NOT NULL,
    "workItemId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,

    CONSTRAINT "WorkChecklistItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkAssignment" (
    "workItemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "WorkAssignment_pkey" PRIMARY KEY ("workItemId","userId")
);

CREATE TABLE "WorkHistory" (
    "id" TEXT NOT NULL,
    "workItemId" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CalendarPreference" (
    "userId" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CalendarPreference_pkey" PRIMARY KEY ("userId","calendarId")
);

CREATE TABLE "CalendarUserPreference" (
    "userId" TEXT NOT NULL,
    "view" TEXT NOT NULL DEFAULT 'week',
    "filters" JSONB NOT NULL DEFAULT '{}',
    "showCompleted" BOOLEAN NOT NULL DEFAULT true,
    "sidebarCollapsed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CalendarUserPreference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "WorkAvailability" (
    "userId" TEXT NOT NULL,
    "weekly" JSONB NOT NULL DEFAULT '{}',
    "exceptions" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "WorkAvailability_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "CalendarEvent" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "color" TEXT,
    "clientId" TEXT,
    "location" TEXT,
    "meetingUrl" TEXT,
    "recurrence" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "WorkItem" ADD COLUMN "calendarId" TEXT, ADD COLUMN "color" TEXT, ADD COLUMN "notesHtml" TEXT NOT NULL DEFAULT '', ADD COLUMN "completedAt" TIMESTAMP(3), ADD COLUMN "completedById" TEXT, ADD COLUMN "previousStatus" "WorkStatus";

CREATE UNIQUE INDEX "Calendar_systemKey_key" ON "Calendar"("systemKey");

CREATE INDEX "WorkBlock_startAt_endAt_idx" ON "WorkBlock"("startAt", "endAt");

CREATE INDEX "WorkBlock_workItemId_idx" ON "WorkBlock"("workItemId");

CREATE INDEX "WorkChecklistItem_workItemId_position_idx" ON "WorkChecklistItem"("workItemId", "position");

CREATE INDEX "WorkAssignment_userId_idx" ON "WorkAssignment"("userId");

CREATE INDEX "WorkHistory_workItemId_createdAt_idx" ON "WorkHistory"("workItemId", "createdAt");

CREATE INDEX "CalendarEvent_startAt_endAt_idx" ON "CalendarEvent"("startAt", "endAt");

CREATE INDEX "CalendarEvent_calendarId_idx" ON "CalendarEvent"("calendarId");

ALTER TABLE "WorkItem" ADD CONSTRAINT "WorkItem_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "Calendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "WorkItem" ADD CONSTRAINT "WorkItem_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "WorkBlock" ADD CONSTRAINT "WorkBlock_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "WorkItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkChecklistItem" ADD CONSTRAINT "WorkChecklistItem_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "WorkItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkAssignment" ADD CONSTRAINT "WorkAssignment_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "WorkItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkAssignment" ADD CONSTRAINT "WorkAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkHistory" ADD CONSTRAINT "WorkHistory_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "WorkItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarPreference" ADD CONSTRAINT "CalendarPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarPreference" ADD CONSTRAINT "CalendarPreference_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "Calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarUserPreference" ADD CONSTRAINT "CalendarUserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkAvailability" ADD CONSTRAINT "WorkAvailability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "Calendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Mantener integridad incluso cuando se escriba fuera de las acciones de la aplicación.
ALTER TABLE "WorkBlock" ADD CONSTRAINT "WorkBlock_valid_range" CHECK ("endAt" > "startAt");
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_valid_range" CHECK ("endAt" > "startAt");
ALTER TABLE "WorkChecklistItem" ADD CONSTRAINT "WorkChecklistItem_position_nonnegative" CHECK ("position" >= 0);
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkHistory" ADD CONSTRAINT "WorkHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;
