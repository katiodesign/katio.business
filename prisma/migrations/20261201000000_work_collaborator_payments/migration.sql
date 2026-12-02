CREATE TABLE "WorkCollaboratorPayment" (
    "id" UUID NOT NULL,
    "workItemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL CHECK ("amount" > 0),
    "paidAt" TIMESTAMP(3) NOT NULL,
    "method" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkCollaboratorPayment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WorkCollaboratorPayment_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "WorkItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WorkCollaboratorPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "WorkCollaboratorPayment_workItemId_paidAt_idx" ON "WorkCollaboratorPayment"("workItemId", "paidAt");
CREATE INDEX "WorkCollaboratorPayment_userId_idx" ON "WorkCollaboratorPayment"("userId");
