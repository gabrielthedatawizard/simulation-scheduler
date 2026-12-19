-- AlterTable
ALTER TABLE "Term" ADD COLUMN "dayStartMinutes" INTEGER NOT NULL DEFAULT 420;
ALTER TABLE "Term" ADD COLUMN "dayEndMinutes" INTEGER NOT NULL DEFAULT 1140;
ALTER TABLE "Term" ADD COLUMN "periodMinutes" INTEGER NOT NULL DEFAULT 60;

-- AlterTable
ALTER TABLE "Room" ADD COLUMN "roomType" TEXT NOT NULL DEFAULT 'Standard';

-- AlterTable
ALTER TABLE "ClassGroup" ADD COLUMN "size" INTEGER;

-- CreateTable
CREATE TABLE "LessonRequirement" (
    "id" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classGroupId" TEXT NOT NULL,
    "subjectId" TEXT,
    "teacherId" TEXT,
    "kind" "EventKind" NOT NULL DEFAULT 'TEACHING',
    "lessonsPerWeek" INTEGER NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherAvailability" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LessonRequirement_termId_classGroupId_idx" ON "LessonRequirement"("termId", "classGroupId");

-- CreateIndex
CREATE INDEX "LessonRequirement_subjectId_idx" ON "LessonRequirement"("subjectId");

-- CreateIndex
CREATE INDEX "LessonRequirement_teacherId_idx" ON "LessonRequirement"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherAvailability_teacherId_weekday_startMinute_endMinute_key" ON "TeacherAvailability"("teacherId", "weekday", "startMinute", "endMinute");

-- CreateIndex
CREATE INDEX "TeacherAvailability_teacherId_weekday_idx" ON "TeacherAvailability"("teacherId", "weekday");

-- AddForeignKey
ALTER TABLE "LessonRequirement" ADD CONSTRAINT "LessonRequirement_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRequirement" ADD CONSTRAINT "LessonRequirement_classGroupId_fkey" FOREIGN KEY ("classGroupId") REFERENCES "ClassGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRequirement" ADD CONSTRAINT "LessonRequirement_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRequirement" ADD CONSTRAINT "LessonRequirement_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherAvailability" ADD CONSTRAINT "TeacherAvailability_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
