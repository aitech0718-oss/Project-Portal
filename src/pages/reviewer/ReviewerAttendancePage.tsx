import React from 'react';
import { FacultyReviewAttendanceCards } from '@/components/FacultyReviewAttendanceCards';

export function ReviewerAttendancePage() {
  return (
    <FacultyReviewAttendanceCards
      roleMode="reviewer"
      title="Reviewer Attendance"
      subtitle="Mark Present / Absent attendance for published review stages across your allotted teams."
    />
  );
}
