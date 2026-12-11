"use client";

import { StudentLeavesManager } from "@/components/shared/StudentLeavesManager";

export default function CoachLeavesPage() {
  return (
    <StudentLeavesManager
      title="Student Leave Requests"
      description="Review and approve student leaves for your batches."
    />
  );
}
