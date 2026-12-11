"use client";

import { DailyAttendanceMarker } from "@/components/shared/DailyAttendanceMarker";

export default function CoachAttendancePage() {
  return (
    <DailyAttendanceMarker
      title="Mark Class Attendance"
      description="Mark present/absent/late status for athletes in your scheduled classes."
    />
  );
}
