/**
 * The ONLY module screens import data from: `import * as api from '../api'`.
 *
 * - No Supabase settings (VITE_SUPABASE_URL unset) → browser-only demo (mock.ts).
 * - Supabase settings present → the real backend (live.ts).
 *
 * The `_mustMatch` line below fails the build if live.ts is missing anything mock.ts has.
 */
import { supabaseConfigured } from '../lib/supabase';
import * as mock from './mock';
import * as live from './live';
import { DEMO_NEW_IN_SEASON } from '../lib/cosmetics';

export { ApiError } from './shared';
export type { AdminOverview, AdminUserRow, EventInput, QueueItem, SignupInput, SignupResult, TeamMember } from './shared';

type PublicApi = Omit<typeof mock, 'seed' | '__test'>;
const _mustMatch: PublicApi = live;
void _mustMatch;

const useLive = supabaseConfigured;
const impl: PublicApi = useLive ? live : mock;

// 0041 browser demo only: preview the "NEW THIS YEAR" ribbon on the Kwanzaa accessories (added in 0036) for the
// 2026–27 season. Real items have no newInSeason this year, so the real backend never shows it.
if (!useLive) Object.assign(DEMO_NEW_IN_SEASON, { kikombe_cha_umoja: '2026-27', zawadi: '2026-27', kwanzaa_scarf: '2026-27' });

export const {
  isMock,
  subscribe,
  // auth
  currentUser,
  onAuthChange,
  login,
  logout,
  signup,
  resendConfirmation,
  requestPasswordReset,
  updatePassword,
  updateProfile,
  setEmailPrefs,
  // participant
  getDashboard,
  listActivities,
  listEvents,
  checkIn,
  canSubmit,
  submitProof,
  mySubmissions,
  myLedger,
  leaderboard,
  campusLeaders,
  campusCup,
  myRank,
  prizeStatus,
  submitClaimInfo,
  suggestPrize,
  notifications,
  unreadCountSync,
  markNotificationsRead,
  // admin
  reviewQueue,
  reviewSubmission,
  searchUsers,
  userLedger,
  adjustPoints,
  awardActivity,
  adminListEvents,
  adminEventAttendees,
  createEvent,
  updateEvent,
  deleteEvent,
  adminOverview,
  listSuggestions,
  weeklyReportPreview,
  sendAnnouncement,
  myBadges,
  myUnlocks,
  equipLook,
  monthlyShoutout,
  // staff only (0020): Hero of the Week, Council wardrobe + badges, Golden Yak
  myStaffRewards,
  heroBoard,
  crownHero,
  clearHero,
  grantStaffReward,
  councilBoard,
  // 0022: event RSVPs, monthly check-in streaks, "My Quest Card"
  setRsvp,
  adminEventRsvps,
  myStreak,
  myRecap,
  // 0024: quick game-win award from Who came
  awardGameWin,
  adminEventGameWins,
  // 0025: admin tools (staff; participants export is YACquest Chair only)
  reviewSubmissionsBulk,
  adminEventCheckins,
  adminStats,
  adminParticipantsExport,
  listAnnouncementTemplates,
  saveAnnouncementTemplate,
  deleteAnnouncementTemplate,
  listPlayerNotes,
  addPlayerNote,
  deletePlayerNote,
  undoPointsChange,
  // 0026: event follow-ups, welcome tour, photo wall, my friends
  sendEventFollowupNow,
  markTourDone,
  setPhotoWallOptOut,
  eventPhotos,
  eventPhotoCounts,
  hideEventPhoto,
  myFriends,
  submitFeedback,
  // 0027: report a problem, delete my account
  submitBugReport,
  deleteMyAccount,
  listFeedback,
  markFeedbackReviewed,
  listAnnouncements,
  // 0038: weekly all-member email cap, recipient count, cancel window
  announcementAudienceCount,
  announcementEmailCap,
  setAnnouncementEmailSettings,
  cancelAnnouncement,
  // 0028: pace tracker (staff), Wrapped, end-of-year checklist (staff), seasonal wardrobe
  adminPace,
  myWrapped,
  eoyChecklist,
  setEoyItem,
  claimSeasonalItems,
  // 0030: in-app event feedback survey (+5 for attendees); results are staff only
  mySurveyStatus,
  submitEventSurvey,
  adminEventSurvey,
  // chair
  listTeam,
  setRole,
  adminRenameUser,
  transferChair,
  // 0040: pre-approved admins (YACquest Chairs only)
  listPreapprovedAdmins,
  addPreapprovedAdmins,
  removePreapprovedAdmin,
  stepDownChair,
  listClaims,
  markFulfilled,
  exportLedgerCsv,
  resetCycle,
  archives,
  resetDemoData,
  // chair: weekly email, prize alerts, action log
  getReportSettings,
  updateReportSettings,
  sendWeeklyReportNow,
  sendTestEmail,
  emailLog,
  retryEmail,
  adminActionLog,
  // 0032: personalized emails — stats + drill-down (staff), queue state, bounces, unsubscribe (no login)
  emailStats,
  emailCampaignRecipients,
  emailHistoryFor,
  emailQueueStatus,
  emailHealth,
  emailBouncingUsers,
  adminClearEmailBounce,
  myEmailStatus,
  clearMyEmailBounce,
  unsubscribeByToken,
  // 0033: Brew & Quest — my passes + new-outfit alert, mark my pass used; staff pass list + mark used
  myEventRewards,
  markEventUnlocksSeen,
  markPassUsed,
  adminEventPasses,
  adminMarkPassUsed,
  // 0034: quick start (email confirmation), promo (teaser, scoreboard, recap), reusable campaigns
  verifyEmail,
  resendVerification,
  rewardTeaser,
  rewardScoreboard,
  adminEventRecap,
  listRewardCampaigns,
  saveRewardCampaign,
  deleteRewardCampaign,
  adminVerificationStats,
} = impl;
