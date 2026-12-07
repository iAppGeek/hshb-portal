export {
  getAcademicYears,
  getCurrentAcademicYear,
  getAcademicYearById,
  getAcademicYearForDate,
  createAcademicYear,
  updateAcademicYear,
  setCurrentAcademicYear,
} from './academic-years'
export type { AcademicYearRow, AcademicYearInput } from './academic-years'
export {
  getAttendanceReportClass,
  getClassAttendanceReport,
  getFullAttendanceReport,
  getReportClasses,
} from './attendance-report'
export {
  getStaffByEmail,
  getStaffById,
  getAllStaff,
  getAllStaffWithClasses,
  getTeachers,
  createStaff,
  updateStaff,
  getLeavers,
  getLeaversPastRetention,
  getStaffEmployedOn,
  getStaffWorkingBetween,
} from './staff'
export type {
  Leaver,
  StaffLookup,
  StaffInput,
  StaffMember,
  StaffMemberWithEmployments,
} from './staff'
export {
  getStaffEmployments,
  updateEmployment,
  addEmployment,
  deleteEmployment,
} from './staff-employment'
export type {
  Employment,
  EmploymentChange,
  UnassignedClass,
} from './staff-employment'
export {
  getAllStudents,
  getStudentsForList,
  getStudentSummaries,
  searchStudents,
  getStudentsByTeacher,
  getStudentIdsByTeacher,
  getStudentCount,
  getStudentsWithAllergiesCount,
  getStudentsByClass,
  getStudentById,
  getStudentsByIds,
  createStudent,
  updateStudent,
  saveStudent,
  StudentChangedError,
  getNextStudentCode,
  isStudentCodeTaken,
  updateStudentClasses,
  markStudentAsLeaver,
  withdrawPhotoVideoConsent,
  findStudentMatches,
  getStudentsForLinking,
} from './students'
export type { GuardianSlot, StudentEdit, StudentMatch } from './students'
export {
  createRegistrationSubmission,
  getRegistrationSubmissions,
  getPendingRegistrationCount,
  getRegistrationSubmissionById,
  approveRegistration,
  rejectRegistration,
  deleteRegistrationSubmission,
} from './registrations'
export type {
  RegistrationStatus,
  ContactRole,
  RegistrationSummary,
  RegistrationFull,
  GuardianChange,
  ApproveRegistrationResult,
  RegistrationSubmissionInsert,
} from './registrations'
export {
  createPhotoOptOut,
  getPhotoOptOuts,
  getPendingPhotoOptOutCount,
  getPhotoOptOutById,
  applyPhotoOptOut,
  rejectPhotoOptOut,
  deletePhotoOptOut,
} from './photoOptOuts'
export type { PhotoOptOutStatus, PhotoOptOutRow } from './photoOptOuts'
export {
  getGuardianCount,
  getAllGuardians,
  getGuardiansWithChildCounts,
  createGuardian,
  getGuardianById,
  getStudentsByGuardian,
  getFamilyForGuardian,
  updateGuardian,
  findGuardianMatches,
} from './guardians'
export type {
  GuardianSummary,
  GuardianListItem,
  GuardianWithChildCount,
  GuardianFull,
  GuardianStudentLink,
  GuardianMatch,
  FamilySlot,
  FamilyChild,
  FamilyCoGuardianLink,
  FamilyCoGuardian,
  GuardianFamily,
} from './guardians'
export {
  getAllClasses,
  getClassOptionsAllYears,
  getClassEmailRosters,
  getClassesByAcademicYear,
  getClassById,
  getClassWithStudents,
  getClassesByTeacher,
  getEnrolmentsForClass,
  getEnrolmentsInRange,
  createClass,
  updateClass,
  setClassStudents,
  migrateClass,
} from './classes'
export type {
  ClassOption,
  ClassYearOption,
  MigrationAction,
  MigrateClassResult,
} from './classes'
export {
  getIncidentCount,
  getIncidents,
  getIncidentCountsByDateRange,
  createIncident,
  updateIncident,
  getIncidentById,
} from './incidents'
export type { IncidentType, IncidentRow, IncidentCounts } from './incidents'
export {
  getLessonPlanCount,
  getLessonPlanCountByDate,
  getLessonPlans,
  getLessonPlanById,
  getLessonPlanIdForClassDate,
  createLessonPlan,
  updateLessonPlan,
} from './lesson-plans'
export type { LessonPlanRow } from './lesson-plans'
export {
  savePushSubscription,
  deletePushSubscription,
  pushSubscriptionExists,
  getAdminSubscriptions,
} from './push-subscriptions'
export type {
  SavePushSubscriptionInput,
  PushSubscriptionRow,
} from './push-subscriptions'
export {
  getAttendanceByClassAndDate,
  getAttendanceByDateRange,
  getClassSessionDates,
  getRegister,
  getRegistersByDateRange,
  getStudentAttendanceDays,
  getStudentAttendanceTotals,
  getWorstAttenders,
  saveAttendance,
} from './attendance'
export type {
  RegisterRow,
  RegisterSave,
  AttendanceStatus,
  AttendanceInsert,
  AttendanceRow,
} from './attendance'
export {
  getStaffAttendanceForToday,
  getStaffAttendanceByDate,
  getStaffAttendanceByDateRange,
  signInStaff,
  signOutStaff,
  getStaffAttendedCount,
} from './staff-attendance'
export type { StaffAttendanceRow } from './staff-attendance'
export {
  getStaffPayrollList,
  getStaffPayrollByStaffId,
  upsertStaffPayroll,
} from './staff-payroll'
export type {
  StaffPayrollRow,
  StaffPayrollInput,
  StaffPayrollListItem,
} from './staff-payroll'
export {
  getFeePlans,
  getFeePlanById,
  createFeePlan,
  updateFeePlan,
} from './fee-plans'
export type {
  FeePlanRow,
  FeePlanWithClasses,
  FeePlanAcademicYear,
  FeePlanInput,
} from './fee-plans'
export {
  getStudentFeeList,
  getStudentFeeDetail,
  getStudentFeeYears,
  getPriorYearBalances,
  upsertStudentFeeAccount,
  addStudentPayment,
  deleteStudentPayment,
} from './student-fees'
export type {
  StudentFeeAccountRow,
  StudentPaymentRow,
  StudentFeeAccountInput,
  StudentPaymentInput,
  FeeClass,
  PaymentSummary,
  StudentFeeListItem,
  StudentPaymentWithRecorder,
  StudentFeeDetail,
  StudentFeeYear,
} from './student-fees'
export { getDashboardStats } from './dashboard'
export type { DashboardStats } from './dashboard'
export { logAuditEvent } from './audit-log'
export type { AuditAction, AuditEntry } from './audit-log'
export {
  assertRecordable,
  getClassRosterOn,
  getProgressClass,
  getStudentInClass,
  getClassStudentsInYear,
} from './progress-rules'
export type { ProgressClass, RosterStudent } from './progress-rules'
export {
  getBehaviourCategories,
  createBehaviourCategory,
  updateBehaviourCategory,
  setBehaviourCategoryActive,
  deleteBehaviourCategory,
  getProgressSkills,
  createProgressSkill,
  updateProgressSkill,
  setProgressSkillActive,
  deleteProgressSkill,
} from './progress-settings'
export type {
  BehaviourCategoryRow,
  ProgressSkillRow,
  Change,
} from './progress-settings'
export {
  awardPoints,
  getPointById,
  updatePoint,
  deletePoint,
  deletePoints,
  getPointTotalsForDate,
  getStudentPointSummary,
} from './behaviour-points'
export type { CategoryCount, PointRow, PointTotals } from './behaviour-points'
export {
  recordGrade,
  getGradeById,
  updateGrade,
  deleteGrade,
  getLatestGrades,
} from './skill-grades'
export type { GradeRow, SkillGradeSummary } from './skill-grades'
export { addNote, getNoteById, updateNote, deleteNote } from './student-notes'
export type { NoteRow } from './student-notes'
export {
  getProgressFeed,
  getEntryMeta,
  getEntryHistory,
  getFeedRecorders,
  getProgressChanges,
} from './progress-feed'
export type {
  FeedEntry,
  FeedFilter,
  EntryMeta,
  HistoryEntry,
  ProgressChange,
  ChangeFilter,
} from './progress-feed'
export {
  getReviewPeriods,
  createReviewPeriod,
  updateReviewPeriod,
  deleteReviewPeriod,
} from './progress-settings'
export type { ReviewPeriodRow } from './progress-settings'
export {
  addTarget,
  getTargetById,
  updateTarget,
  setTargetStatus,
  deleteTarget,
  getOpenTargets,
} from './student-targets'
export type { TargetRow } from './student-targets'
export {
  setHomework,
  getHomeworkById,
  updateHomework,
  deleteHomework,
  getHomeworkForClass,
  getHomeworkDue,
  getHomeworkSheet,
  saveHomeworkMarks,
} from './homework'
export type {
  HomeworkRow,
  HomeworkRecordRow,
  HomeworkSummary,
  HomeworkSheet,
  HomeworkMark,
  SheetChanges,
  SheetStudent,
} from './homework'
export {
  createAssessment,
  getAssessmentById,
  updateAssessment,
  deleteAssessment,
  getAssessmentsForClass,
  getAssessmentSheet,
  saveAssessmentResults,
} from './assessments'
export type {
  AssessmentRow,
  ResultRow,
  AssessmentSummary,
  AssessmentSheet,
  ResultInput,
} from './assessments'
export {
  getClassProgressSummary,
  getProgressOverview,
} from './progress-summary'
export type {
  ClassSummaryRow,
  ProgressOverviewRow,
  SummaryGrade,
} from './progress-summary'
