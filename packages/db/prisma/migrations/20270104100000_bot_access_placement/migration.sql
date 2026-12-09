-- Where someone keeps a bot shared with them in their own sidebar: section, pin and order.
ALTER TABLE "bot_access" ADD COLUMN "sectionId" TEXT;
ALTER TABLE "bot_access" ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "bot_access" ADD COLUMN "position" INTEGER;
ALTER TABLE "bot_access" ADD CONSTRAINT "bot_access_sectionId_fkey" FOREIGN KEY ("sectionId")
  REFERENCES "bot_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "bot_access_sectionId_idx" ON "bot_access"("sectionId");
