-- CreateEnum
CREATE TYPE "EventKind" AS ENUM ('TEACHING', 'EXAM', 'MEETING', 'OTHER');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'MISSED', 'AT_RISK');

-- CreateTable
CREATE TABLE "School" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "School_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Term" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Term_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Teacher" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "homeBlock" TEXT NOT NULL DEFAULT 'Main Block',
    "calledOut" TEXT,

    CONSTRAINT "Teacher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "block" TEXT NOT NULL,
    "capacity" INTEGER,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" TEXT,

    CONSTRAINT "ClassGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleEvent" (
    "id" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "kind" "EventKind" NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'CONFIRMED',
    "title" TEXT NOT NULL,
    "subjectId" TEXT,
    "teacherId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "classGroupId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduleEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Term_schoolId_idx" ON "Term"("schoolId");

-- CreateIndex
CREATE INDEX "Teacher_department_idx" ON "Teacher"("department");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_code_key" ON "Subject"("code");

-- CreateIndex
CREATE INDEX "ScheduleEvent_termId_startsAt_idx" ON "ScheduleEvent"("termId", "startsAt");

-- CreateIndex
CREATE INDEX "ScheduleEvent_teacherId_startsAt_idx" ON "ScheduleEvent"("teacherId", "startsAt");

-- CreateIndex
CREATE INDEX "ScheduleEvent_roomId_startsAt_idx" ON "ScheduleEvent"("roomId", "startsAt");

-- CreateIndex
CREATE INDEX "ScheduleEvent_classGroupId_startsAt_idx" ON "ScheduleEvent"("classGroupId", "startsAt");

-- CreateIndex
CREATE INDEX "ScheduleEvent_subjectId_startsAt_idx" ON "ScheduleEvent"("subjectId", "startsAt");

-- CreateIndex
CREATE INDEX "ScheduleEvent_startsAt_endsAt_idx" ON "ScheduleEvent"("startsAt", "endsAt");

-- AddForeignKey
ALTER TABLE "Term" ADD CONSTRAINT "Term_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_classGroupId_fkey" FOREIGN KEY ("classGroupId") REFERENCES "ClassGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Database-level double-booking protection (hand-added; Prisma schema cannot express EXCLUDE).
-- A teacher or a room can never have two overlapping events, even if an API bug
-- bypasses the application-level clash check in lib/scheduling/clash.ts.
-- The class-group equivalent is enforced in the application layer for now: the
-- seed timetable still contains two same-class overlaps inherited from the
-- Panelo demo data, so that constraint joins in a later migration once the
-- seed schedule is clash-free by class as well.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "no_teacher_overlap"
EXCLUDE USING gist ("teacherId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&);

ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "no_room_overlap"
EXCLUDE USING gist ("roomId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&);
