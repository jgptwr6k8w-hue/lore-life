import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  signInAnonymously,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  signInWithCredential,
  linkWithCredential,
  EmailAuthProvider,
  signOut,
  deleteUser,
  updateProfile
} from 'firebase/auth';
import {
  doc,
  getDoc,
  writeBatch,
  getDocs,
  onSnapshot,
  collection,
  query,
  where,
  orderBy,
  limit,
  documentId
} from 'firebase/firestore';
import { addDoc, setDoc, updateDoc, deleteDoc } from './firestoreOffline.js';
import { auth, db, appId } from './firebase.js';
import { prepareMedia, uploadMedia, deletePostMedia, MAX_PHOTOS } from './media.js';
import { hasOffensiveWords } from './moderation.js';
import { m, AnimatePresence } from 'motion/react';
// For places where `m` is already a message variable.
const MotionDiv = m.div;

// Photo and video posting shows once media storage is switched on (VITE_MEDIA_ENABLED=true on Vercel).
const MEDIA_ENABLED = import.meta.env.VITE_MEDIA_ENABLED === 'true';
import { isNative, apiUrl, registerForPush, syncScheduleReminders, syncGoalReminders, saveWidgetGoals, clearScheduleReminders, nativeAppleSignIn } from './native.js';
import {
  Sparkles,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  Wallet,
  Dumbbell,
  HeartHandshake,
  Users,
  MessageCircle,
  Palette,
  Sun,
  Moon,
  Plus,
  Trash2,
  Lock,
  Globe,
  Send,
  Heart,
  MessageSquare,
  UserPlus,
  Check,
  X,
  Image as ImageIcon,
  Eraser,
  PenTool,
  Highlighter,
  Brush,
  Droplets,
  Target,
  Brain,
  FileText,
  Clock,
  TrendingUp,
  TrendingDown,
  Award,
  LogOut,
  LogIn,
  User,
  Copy,
  RefreshCw,
  Edit3,
  Download,
  Sliders,
  ChevronRight,
  Search,
  Languages,
  AtSign,
  AlertCircle,
  Settings as SettingsIcon,
  Smile,
  Home as HomeIcon,
  PlusSquare,
  Mic,
  Paperclip,
  Film,
  CheckCheck,
  WifiOff,
  UserX,
  Shield,
  Flag,
  Ban,
  MoreHorizontal,
  UserMinus,
  BadgeCheck
} from 'lucide-react';

// Removes Markdown symbols so سند's replies read like normal human text.
function plainText(text) {
  return String(text || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|\s)\*(\S[^*]*?)\*(?=\s|$)/g, '$1$2')
    .replace(/^[ \t]{0,3}#{1,6}[ \t]*/gm, '')
    .replace(/^[ \t]*[-*•][ \t]+/gm, '')
    .replace(/^[ \t]*\d+[.)][ \t]+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ============================================================================
// GEMINI AI HELPER
// Calls our own /api/gemini endpoint (Netlify Function in production, Vite
// middleware in dev) so the Gemini API key never ships to the browser.
// ============================================================================
async function callGeminiAPI({ prompt, systemInstruction = '', temperature = 0.7 }) {
  const lang = document.documentElement.dir === 'rtl' ? 'ar' : 'en';
  const payload = { prompt, systemInstruction, temperature, lang, appId };

  let delay = 1000;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      // سند is for signed-in members; the server checks this token and a daily allowance.
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      const response = await fetch(apiUrl('/api/gemini'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        if (response.status === 429 && attempt < 3) {
          await new Promise(r => setTimeout(r, delay));
          delay *= 2;
          continue;
        }
        const detail = await response.json().catch(() => ({}));
        if (detail.code || response.status === 401) {
          // Daily limit or not signed in: retrying won't help.
          throw Object.assign(new Error(detail.error || `API error: ${response.status}`), { final: true });
        }
        throw new Error(detail.error || `API error: ${response.status}`);
      }
      const result = await response.json();
      const text = result.text;
      if (text) return text;
      throw new Error("Empty response from AI");
    } catch (err) {
      if (err.final || attempt === 3) throw err;
      await new Promise(r => setTimeout(r, delay));
      delay *= 2;
    }
  }
}

// ============================================================================
// CURATED AESTHETIC THEMES & STICKERS
// ============================================================================
const THEMES = {
  // Lore Company look: soft mauve "liquid glass"
  lore: {
    name: 'Purple',
    nameAr: 'بنفسجي',
    mode: 'light',
    glass: true,
    bg: '#e9dbe7',
    surface: 'rgba(255,255,255,0.62)',
    surface2: 'rgba(255,255,255,0.5)',
    border: 'rgba(255,255,255,0.75)',
    text: '#1c1c1e',
    muted: '#6f6a75',
    defaultAccent: '#8e5f8a'
  },
  loreNight: {
    name: 'Dark Purple',
    nameAr: 'بنفسجي داكن',
    mode: 'dark',
    glass: true,
    bg: '#1e1a1e',
    surface: 'rgba(255,255,255,0.08)',
    surface2: 'rgba(255,255,255,0.06)',
    border: 'rgba(255,255,255,0.16)',
    text: '#f5f5f7',
    muted: '#a3a1aa',
    defaultAccent: '#c79bc2'
  },
  midnight: {
    name: 'Navy',
    nameAr: 'كحلي',
    mode: 'dark',
    bg: '#0b0f19',
    surface: '#131a2a',
    surface2: '#1c253b',
    border: '#283452',
    text: '#f1f5f9',
    muted: '#94a3b8',
    defaultAccent: '#818cf8'
  },
  paper: {
    name: 'White',
    nameAr: 'أبيض',
    mode: 'light',
    bg: '#faf9f6',
    surface: '#ffffff',
    surface2: '#f3f1ec',
    border: '#e5e0d8',
    text: '#1c1917',
    muted: '#78716c',
    defaultAccent: '#6366f1'
  },
  sage: {
    name: 'Green',
    nameAr: 'أخضر',
    mode: 'light',
    bg: '#f2f6f3',
    surface: '#ffffff',
    surface2: '#e4ede7',
    border: '#cfe0d5',
    text: '#14291e',
    muted: '#527060',
    defaultAccent: '#10b981'
  },
  rose: {
    name: 'Pink',
    nameAr: 'وردي',
    mode: 'light',
    bg: '#fdf4f6',
    surface: '#ffffff',
    surface2: '#fae6eb',
    border: '#f3d0d9',
    text: '#2d121a',
    muted: '#885665',
    defaultAccent: '#ec4899'
  },
  lavender: {
    name: 'Lilac',
    nameAr: 'ليلكي',
    mode: 'dark',
    bg: '#130e1f',
    surface: '#1d162e',
    surface2: '#292040',
    border: '#3b2e5c',
    text: '#f5f3ff',
    muted: '#a78bfa',
    defaultAccent: '#c084fc'
  }
};

const STICKER_STAMPS = [
  '✨', '💖', '🌙', '☕', '📚', '🌸', '🎀', '🌿',
  '⭐', '🦋', '🎧', '🍓', '☁️', '🕯️', '🎯', '💪',
  '🧠', '🌷', '🎨', '🏆', '💌', '🌈', '🍵', '🐾'
];

// ============================================================================
// BILINGUAL TRANSLATIONS (ARABIC & ENGLISH)
// ============================================================================
const TRANSLATIONS = {
  en: {
    appName: 'Lore',
    tagline: 'Personal Life OS',
    navDashboard: 'Home',
    mlUnit: 'ml',
    navStudy: 'Study & Notes',
    navDiary: 'My Thoughts',
    journalTabLabel: 'My Thoughts',
    navTherapist: 'Sanad',
    navFinance: 'Finance',
    navFitness: 'Fitness',
    navSocial: 'Friends & Feed',
    navProfile: 'Profile',
    navMessages: 'Messages',
    timelineTitle: 'Thoughts',
    feedPrivate: 'Private',
    audiencePrivate: 'Only me',
    whereToPost: 'Where should this go?',
    profileFriends: (n) => (n === 1 ? '1 friend' : `${n} friends`),
    profilePublicPosts: 'Public diary',
    profilePostsLabel: 'Entries',
    goalStep: '+ Step',
    goalStepHint: 'Each step adds 10%',
    goalStreak: (n) => (n === 1 ? '1 day in a row' : `${n} days in a row`),
    goalJoin: 'Add to my goals',
    goalJoined: 'In your goals',
    goalCommunity: 'Community',
    goalMembers: (n) => (n === 1 ? '1 member' : `${n} members`),
    goalComments: 'Comments',
    goalCommentPlaceholder: 'Write a comment',
    goalNoComments: 'No comments yet. Say hi!',
    goalPickDeadline: 'When do you want to finish it?',
    goalJoinBtn: 'Add it',
    goalShare: 'Share',
    goalShareTitle: 'Where should this goal go?',
    goalShareHint: 'Shared goals show in the feed so others can add them too.',
    goalKeepPrivate: 'Just for me',
    goalNoDeadline: 'No deadline',
    goalMyProgress: 'My progress',
    goalJoinToComment: 'Add the goal to comment',
    goalNeedTitle: 'Write the goal, or turn Goal off to post a normal entry',
    goalShared: 'Goal shared',
    goalFriendsOnly: 'Goals are shared with friends only for now',
    coverTitle: 'Profile header',
    coverUpload: 'Add a picture',
    coverRemove: 'Remove picture',
    coverEffectNone: 'None',
    coverEffectRain: 'Rain',
    coverEffectSnow: 'Snow',
    coverEffectSea: 'Sea',
    coverEffectHint: 'It moves on your profile for everyone who opens it',
    sleepingLabel: "I'm asleep",
    sleepingHint: 'Sheep jump on your profile while you sleep',
    coverUploading: 'Uploading…',
    profileFriendsLabel: 'Friends',
    profileMessage: 'Message',
    profileEdit: 'Edit profile',
    profileNoPostsHint: 'Public entries will show up here.',
    profileNoPosts: 'No public entries yet.',
    profileIsFriend: 'Friends',
    profileAddFriend: 'Add friend',
    profileYou: 'This is you',
    mediaNotPrivate: 'Photos and videos can be posted for everyone or friends',
    goalNotPrivate: 'Goal posts are for everyone or friends',
    privateOnlyYou: 'Only you can see what you save here.',
    feedAll: 'All',
    feedPublic: 'Public',
    atharTitle: 'Lore … means athar',
    atharBody: 'Every day you live leaves a mark, a thought you wrote, a goal you reached, a moment you shared with someone you love, and Lore keeps your mark, organizes your day today, and stays a witness to your journey tomorrow',
    heirTitle: 'Legacy heir',
    heirExplain: 'Choose a friend to receive your mark if something happens to you, they can ask for it from the app, and once it is confirmed your account becomes a memorial that no one can sign in to',
    heirPick: 'Choose a friend',
    heirScopePosts: 'Posts and goals',
    heirScopeAll: 'Posts, goals and private journals',
    heirSave: 'Save heir',
    heirRemove: 'Remove heir',
    heirSaved: 'Your legacy heir is saved',
    heirCurrent: 'Your heir',
    heirNoFriends: 'Add a friend first to choose your heir',
    heirOfTitle: 'You are the heir of',
    heirRequest: 'Request their mark',
    heirRequestConfirm: 'Send a request to receive this person\'s mark? Only do this if something has happened to them.',
    heirRequested: 'Request sent',
    heirOpen: 'Read their mark',
    legacyRequests: 'Legacy requests',
    legacyConfirm: 'Confirm and memorialize',
    legacyDecline: 'Decline',
    legacyConfirmAsk: 'Memorialize this account? No one will be able to sign in to it, and the heir will be able to read what the owner chose.',
    memorialTitle: 'In memory',
    memorialBody: 'This account has become a memorial.',
    legacyViewerTitle: 'Their mark',
    supportTitle: 'Customer support',
    supportPlaceholder: 'How can we help?',
    supportSend: 'Send',
    supportSent: 'Sent. We will reply here soon.',
    supportReplyLabel: 'Lore support',
    supportYou: 'You',
    supportInbox: 'Support messages',
    supportNoTickets: 'No support messages',
    supportReplyPlaceholder: 'Write a reply',
    supportClose: 'Close',
    supportClosed: 'Closed',
    deleteChat: 'Delete chat',
    deleteChatConfirm: 'Delete this chat? The messages will be removed from your phone; your friend keeps their copy.',
    chatDeleted: 'Chat deleted',
    unsendMessage: 'Unsend',
    unsendHint: 'Press and hold your message to unsend it',
    unsent: 'Message unsent',
    founderPanel: 'Founder panel',
    founderLogin: 'Founder sign-in',
    reportsTitle: 'Reports',
    noReports: 'No open reports',
    deleteAsFounder: 'Delete',
    suspendAccount: 'Suspend account',
    dismissReport: 'Dismiss',
    suspendConfirm: 'Suspend this account? Their public profile and posts will be removed and they will not be able to post, comment or message.',
    suspendedTitle: 'This account is suspended',
    suspendedBody: 'This account was suspended for breaking the Lore terms of use.',
    coachDisclaimer: 'سند is AI, not a professional. In danger? Call emergency services.',
    crisisTitle: "You're not alone. Please reach someone now",
    crisisEmergency: 'Emergency (Saudi Arabia): 911',
    crisisSupport: 'Mental health support line: 920033360',
    crisisElsewhere: 'Outside Saudi Arabia, call your local emergency number.',
    reportedUser: 'Reported account',
    reportedPost: 'Reported entry',
    feedFriendsOnly: 'Friends only',
    audiencePublic: 'Public',
    addMedia: 'Photo or video',
    mediaTooMany: 'Up to 4 photos per post',
    mediaVideoTooLong: 'Videos can be up to 30 seconds',
    mediaVideoTooBig: 'This video is too large. Try a shorter clip or lower quality',
    mediaMix: 'A post can have photos or one video, not both',
    mediaBadFile: 'This file can\'t be added',
    mediaUploading: 'Uploading',
    mediaNotReady: 'Photo and video posting isn\'t switched on yet',
    mediaFailed: 'The photo or video didn\'t upload, try again',
    mediaLabel: '[photo or video]',
    offensiveBlocked: 'This has words that break our community rules. Please edit it and try again',
    audienceFriends: 'Friends only',
    reportPost: 'Report entry',
    reportUser: 'Report',
    blockUser: 'Block',
    unblock: 'Unblock',
    removeFriend: 'Remove friend',
    blockedUsers: 'Blocked accounts',
    noBlocked: 'You have not blocked anyone',
    reportReasonPrompt: 'What is wrong with it? (optional)',
    reportThanks: 'Thanks, we got your report and hid it from you',
    blockConfirm: 'Block this person? They will be removed from your friends and you will not see their posts or messages.',
    removeFriendConfirm: 'Remove this person from your friends?',
    blockedDone: 'Blocked',
    removedDone: 'Removed from friends',
    accountRequired: 'Create an account or sign in to use Lore',
    termsAgree: 'By creating an account you agree to the',
    termsLink: 'Terms of use',
    termsNote: 'No hateful, abusive or sexual content is allowed. You can report posts and block people at any time.',
    feedMine: 'My diary',
    composePlaceholder: 'New entry',
    goalTitlePlaceholder: 'Goal',
    goalModeBtn: 'Goal',
    postBtn: 'Post',
    navSettings: 'Settings',
    addFriendsShort: 'Add',
    backToChats: 'Chats',
    searchChats: 'Search chats...',
    noChatsTitle: 'No chats yet',
    youPrefix: 'You: ',
    startChatHint: 'Tap to start chatting',
    sayHiHint: 'Say hi 👋',
    messageInputPlaceholder: 'Message...',
    stickerLabel: 'Sticker 🐱',
    gifFromPhone: 'Pick a GIF from your phone',
    gifLinkPlaceholder: 'or paste a GIF link (Giphy / Tenor)',
    gifHint: 'In Giphy or Tenor: Share → Copy GIF link, then paste it here.',
    sendBtn: 'Send',
    messagesTitle: 'Messages',
    messagesSub: 'Your private chats with friends.',
    themeAndColors: 'Theme',
    appearanceStudio: 'Theme',
    pickThemeTitle: 'Choose your theme',
    pickThemeContinue: 'Continue',
    aestheticThemes: 'Aesthetic Themes',
    customAccentColor: 'Custom Accent Color',
    done: 'Done',
    guestCloudSync: 'Guest Cloud Sync',
    signIn: 'Sign In',
    signUp: 'Create Account',
    signOut: 'Sign Out',
    deleteAccount: 'Delete account',
    deleteAccountConfirm: 'Delete your Lore account and everything in it (tasks, notes, diaries, messages, friends)? This cannot be undone.',
    deleteAccountRecent: 'For your safety, sign out and sign in again, then delete your account.',
    deleteAccountOffline: 'Connect to the internet to delete your account.',
    deleteAccountDone: 'Your account and data were deleted',
    privacyPolicy: 'Privacy policy',
    signInToLore: 'Sign In to Lore',
    createLoreAccount: 'Create Lore Account',
    continueWithGoogle: 'Continue with Google',
    continueWithApple: 'Sign in with Apple',
    offlineNotice: 'Offline. Your changes are saved and will sync when you reconnect.',
    remindersOn: 'Daily reminders set for your schedule',
    dontHaveAccount: "Don't have an account? ",
    alreadyHaveAccount: 'Already have an account? ',
    welcomeBack: 'Welcome back',
    secretaryBadge: 'Your personal space to organize life',
    tasksCompleted: 'Tasks Completed',
    dailyProductivity: 'Daily Productivity',
    netBalance: 'Net Balance',
    budgetUsed: 'Budget used',
    hydrationToday: 'Hydration Today',
    goalLabel: 'Goal',
    diaryEntries: 'Diary Entries',
    mindfulReflections: 'Mindful Reflections',
    syncAccountBtn: 'Sign In / Sync Account',
    talkToTherapistBtn: 'Sanad',
    appointmentsAgenda: 'Appointments',
    apptDate: 'Date',
    apptTime: 'Time',
    apptToday: 'Today',
    apptTomorrow: 'Tomorrow',
    apptEveryDay: 'Every day',
    manageAll: 'Manage All →',
    addAppointmentPlaceholder: 'New appointment',
    clearAgenda: 'Your agenda is clear. Add an appointment or study session above!',
    lifeGoalsMilestones: 'Goals',
    goalDeadline: 'Deadline',
    goalWorkTime: 'Work time',
    goalNudge: (title) => `Time to work on your goal: ${title}`,
    daysLeft: (n) => n === 0 ? 'Due today' : n > 0 ? `${n} day${n === 1 ? '' : 's'} left` : `${-n} day${n === -1 ? '' : 's'} late`,
    newGoalPlaceholder: 'New goal',
    addBtn: 'Add',
    firstGoalEmpty: 'Set your first life goal above and track your progress!',
    studyHubTitle: 'Study Hub, Tasks & Notes',
    studyHubSub: 'Organize your daily study sessions, action items, and structured knowledge notes.',
    dailyTasksTitle: 'Daily Study & Action Tasks',
    addTaskPlaceholder: 'Add study topic or daily task...',
    dailyTimetableTitle: 'Daily Study & Life Timetable',
    subjectPlaceholder: 'Subject or session title...',
    smartNotebook: 'Smart Notebook',
    newNote: 'New Note',
    noNotesYet: 'No saved notes yet. Write your first note on the right!',
    noteTitlePlaceholder: 'Note Title...',
    noteBodyPlaceholder: 'Write detailed study notes, summaries, or thoughts here (supports Arabic & English)...',
    saveNoteBtn: 'Save Note to Cloud',
    diaryStudioTitle: 'My Thoughts',
    diaryStudioSub: 'Write expansive reflections, paint with Apple Pencil & pro brushes, and choose Private or Friends-only sharing.',
    openCanvasBtn: 'Open Pro Drawing Canvas',
    hideCanvasBtn: 'Hide Drawing Studio',
    entryTitlePlaceholder: 'Title',
    entryBodyPlaceholder: '',
    attachPhoto: 'Attach Photo',
    drawStickers: 'Draw / Stickers',
    privateOnlyMe: 'Private',
    seenLabel: 'Seen',
    sentLabel: 'Sent',
    attachImage: 'Photo',
    attachVideo: 'Video',
    attachFile: 'File',
    attachImageShort: '📷 Photo',
    attachVideoShort: '🎬 Video',
    attachFileShort: '📎 File',
    voiceNoteShort: '🎤 Voice note',
    publicFriends: 'Published',
    saveEntryBtn: 'Save Entry',
    privateVaultTitle: 'Private',
    privateVaultEmpty: 'Your private entries are encrypted in your personal vault and never visible to anyone else.',
    therapistTitle: 'Sanad',
    therapistSub: 'A friendly space to talk things through and plan small steps. Private to you.',
    analyzeLifeBtn: 'Analyze My Diaries & Build Growth Plan',
    analyzingLifeBtn: 'Analyzing Your Diaries & Life...',
    insightReportTitle: 'Your week in a few words',
    drLoreSubtitle: 'Strictly Private Safe Space • Supports Arabic & English',
    drLoreName: 'Sanad',
    aiWelcomeMsg: "Hi! What's on your mind today?",
    aiReflecting: 'Thinking about what you said...',
    aiInputPlaceholder: '',
    financeTitle: 'Personal Finance & Budget',
    financeSub: 'Track income, expenses, and stay mindful of your monthly spending limit.',
    totalIncome: 'Total Income',
    totalExpenses: 'Total Expenses',
    monthlyBudgetLimit: 'Monthly Budget Limit',
    logTransaction: 'Log Transaction',
    expenseOpt: 'Expense (-)',
    incomeOpt: 'Income (+)',
    txDescPlaceholder: 'Description (e.g., Books, Salary)',
    amountPlaceholder: 'Amount ($)',
    saveBtn: 'Save',
    fitnessTitle: 'Fitness & Wellness Studio',
    fitnessSub: 'Build your weekly workout split, log exercises, and hit your daily hydration goals.',
    dailyHydration: 'Daily Hydration Tracker',
    cupBtn: '+250 ml Cup',
    bottleBtn: '+500 ml Bottle',
    resetBtn: 'Reset',
    wellnessStreak: 'Wellness Streak',
    daysLabel: 'Days 🔥',
    streakSub: 'Consistency builds lifelong vitality.',
    checkInBtn: '+ Check In Today',
    weeklyWorkout: 'Weekly Workout Routine',
    exercisePlaceholder: 'Exercise (e.g., Squats, 5km Run, Yoga)',
    setsPlaceholder: 'Sets / Reps / Duration (e.g., 4×10 @ 60kg)',
    addWorkoutBtn: 'Add Workout',
    socialTitle: 'Friends, Shared Goals & Friends Feed',
    socialSub: 'Choose your custom Friend Code, connect with your bestie, cheer on shared goals, and chat privately.',
    yourFriendCode: 'Username',
    customizeCodePlaceholder: 'username',
    claimCodeBtn: 'Save',
    codeAvailable: 'Available!',
    codeTaken: 'Already taken',
    codeInvalid: '3–16 letters/numbers/_',
    copyBtn: 'Copy',
    addFriendPlaceholder: 'Username',
    incomingRequests: 'Requests',
    acceptBtn: 'Accept',
    sharedGoalsTitle: 'Shared Goals with Friends',
    sharedGoalPlaceholder: 'Shared goal (e.g., 30-Day Study Challenge)...',
    selectFriendOpt: 'Select Friend...',
    startBtn: 'Start',
    sharedGoalsEmpty: 'Add a friend and create a joint goal to track dual progress bars!',
    youLabel: 'You',
    privateDMsTitle: 'Private Direct Messages',
    friendsCountLabel: 'Friends',
    friendsListEmpty: 'Your friends list is empty. Share your custom Friend Code above!',
    selectFriendChat: 'Select a friend on the left to start a private chat.',
    messagePlaceholder: 'Message',
    publicFeedTitle: 'Friends Diary & Art Feed',
    publicFeedEmpty: 'No posts from you or your friends yet. Choose "Friends only" in the Diary tab to share an entry with your friends!',
    likesLabel: 'Likes',
    repliesLabel: 'Replies',
    replyPlaceholder: 'Write a warm reply...',
    replyBtn: 'Reply',
    profileTitle: 'Settings',
    profileSub: 'Customize your avatar, display name, custom friend code, language, and cloud login.',
    uploadPhotoBtn: 'Change photo',
    displayNameLabel: 'Display Name',
    bioLabel: 'Bio',
    saveProfileBtn: 'Save changes',
    accountStatus: 'Account',
    guestStatusDesc: 'Currently using instant Cloud Guest mode.',
    signedInAs: 'Signed in as',
    attachArtworkBtn: 'Attach Artwork to Diary Entry',
    toolPen: 'Pen',
    toolMarker: 'Marker',
    toolWatercolor: 'Watercolor',
    toolPencil: 'Pencil',
    toolHighlighter: 'Highlighter',
    toolEraser: 'Eraser',
    toolStickers: 'Stickers',
    undoBtn: 'Undo',
    clearBtn: 'Clear',
    sizeLabel: 'Size',
    opacityLabel: 'Opacity',
    stampHint: 'Tap canvas with finger or Apple Pencil to stamp:'
  },
  ar: {
    appName: 'لور • Lore',
    tagline: 'نظام حياتك الذكي',
    navDashboard: 'الرئيسية',
    navStudy: 'المذاكرة والملاحظات',
    navDiary: 'هواجسي',
    journalTabLabel: 'هواجسي',
    navTherapist: 'سند',
    navFinance: 'المالية والميزانية',
    navFitness: 'الرياضة والصحة',
    navSocial: 'الأصدقاء',
    navProfile: 'الملف الشخصي',
    navMessages: 'الرسائل',
    timelineTitle: 'هواجيس',
    feedPrivate: 'خاص',
    audiencePrivate: 'أنا بس',
    whereToPost: 'وين تبين تنشرينه؟',
    profileFriends: (n) => (n === 1 ? 'صديق واحد' : n === 2 ? 'صديقان' : n >= 3 && n <= 10 ? `${n} أصدقاء` : `${n} صديق`),
    profilePublicPosts: 'اليوميات العامة',
    profilePostsLabel: 'يوميات',
    goalStep: '+ خطوة',
    goalStepHint: 'كل خطوة تزيد ١٠٪',
    goalStreak: (n) => (n === 1 ? 'يوم واحد ورا بعض' : n === 2 ? 'يومين ورا بعض' : `${n} أيام ورا بعض`),
    goalJoin: 'أضيفه عندي',
    goalJoined: 'عندك في أهدافك',
    goalCommunity: 'المجتمع',
    goalMembers: (n) => (n === 1 ? 'عضو واحد' : n === 2 ? 'عضوين' : n >= 3 && n <= 10 ? `${n} أعضاء` : `${n} عضو`),
    goalComments: 'التعليقات',
    goalCommentPlaceholder: 'اكتبي تعليق',
    goalNoComments: 'ما فيه تعليقات للحين، ابدئي أنتِ!',
    goalPickDeadline: 'متى تبين تخلصينه؟',
    goalJoinBtn: 'أضيفه',
    goalShare: 'شارك',
    goalShareTitle: 'وين تبين تشاركين الهدف؟',
    goalShareHint: 'الهدف المشارك يطلع في هواجيس ويقدر غيرك يضيفه عنده',
    goalKeepPrivate: 'خليه لي بس',
    goalNoDeadline: 'بدون موعد',
    goalMyProgress: 'تقدمي',
    goalJoinToComment: 'أضيفي الهدف عشان تعلقين',
    goalNeedTitle: 'اكتبي اسم الهدف، أو طفّي "هدف" عشان تنشرينها يومية عادية',
    goalShared: 'انشارك الهدف',
    goalFriendsOnly: 'الأهداف تنشارك مع الأصدقاء بس حالياً',
    coverTitle: 'هيدر الحساب',
    coverUpload: 'إضافة صورة',
    coverRemove: 'إزالة الصورة',
    coverEffectNone: 'بدون',
    coverEffectRain: 'مطر',
    coverEffectSnow: 'ثلج',
    coverEffectSea: 'بحر',
    coverEffectHint: 'يتحرك على حسابك لكل اللي يفتحونه',
    sleepingLabel: 'أنا نايم',
    sleepingHint: 'تنط خواريف على حسابك وأنت نايم',
    coverUploading: 'جاري الرفع…',
    profileFriendsLabel: 'أصدقاء',
    profileMessage: 'رسالة',
    profileEdit: 'تعديل الملف',
    profileNoPostsHint: 'لما ينشر شي عام بيطلع هنا.',
    profileNoPosts: 'ما فيه يوميات عامة للحين.',
    profileIsFriend: 'أصدقاء',
    profileAddFriend: 'إضافة صديق',
    profileYou: 'هذا حسابك',
    mediaNotPrivate: 'الصور والمقاطع تنشر عام أو للأصدقاء',
    goalNotPrivate: 'يومية الهدف تكون عامة أو للأصدقاء',
    privateOnlyYou: 'اللي تحفظه هنا تشوفه أنت بس.',
    feedAll: 'الكل',
    feedPublic: 'عام',
    atharTitle: 'لور … يعني أثر',
    atharBody: 'كل يوم تعيشه يترك أثر، فكرة كتبتها، هدف وصلت له، لحظة شاركتها مع شخص تحبه، ولور مكان يحفظ أثرك، يرتب يومك اليوم، ويبقى شاهد على رحلتك بكرة',
    heirTitle: 'وريث الأثر',
    heirExplain: 'اختر صديق يستلم أثرك لو صار لك شي، ويقدر يطلبه من داخل التطبيق، وبعد التأكيد يتحول حسابك لحساب في الذاكرة ما أحد يقدر يدخل عليه',
    heirPick: 'اختر صديق',
    heirScopePosts: 'اليوميات العامة والأهداف',
    heirScopeAll: 'كل اليوميات والأهداف، حتى الخاصة',
    heirSave: 'حفظ الوريث',
    heirRemove: 'إزالة الوريث',
    heirSaved: 'انحفظ وريث أثرك',
    heirCurrent: 'وريثك',
    heirNoFriends: 'أضف صديق أول عشان تختار وريثك',
    heirOfTitle: 'أنت وريث أثر',
    heirRequest: 'طلب استلام الأثر',
    heirRequestConfirm: 'تبي ترسل طلب تستلم فيه أثر هالشخص؟ لا ترسله إلا إذا صار له شي.',
    heirRequested: 'انرسل الطلب',
    heirOpen: 'اقرأ الأثر',
    legacyRequests: 'طلبات الأثر',
    legacyConfirm: 'تأكيد وتحويله لذكرى',
    legacyDecline: 'رفض',
    legacyConfirmAsk: 'تحوّل هالحساب لحساب في الذاكرة؟ ما أحد بيقدر يدخل عليه، والوريث بيقدر يقرأ اللي اختاره صاحبه.',
    memorialTitle: 'في الذاكرة 🕊️',
    memorialBody: 'هذا الحساب صار ذكرى.',
    legacyViewerTitle: 'أثره',
    supportTitle: 'خدمة العملاء',
    supportPlaceholder: 'كيف نقدر نساعدك؟',
    supportSend: 'إرسال',
    supportSent: 'وصلتنا رسالتك، وبنرد عليك هنا قريب',
    supportReplyLabel: 'دعم لور',
    supportYou: 'أنت',
    supportInbox: 'رسائل خدمة العملاء',
    supportNoTickets: 'ما فيه رسائل',
    supportReplyPlaceholder: 'اكتب ردك',
    supportClose: 'إغلاق',
    supportClosed: 'مغلقة',
    deleteChat: 'حذف المحادثة',
    deleteChatConfirm: 'تبي تحذف هالمحادثة؟ بتنحذف الرسائل عندك، وصديقك تبقى عنده نسخته.',
    chatDeleted: 'انحذفت المحادثة',
    unsendMessage: 'تراجع عن الإرسال',
    unsendHint: 'اضغطي مطولاً على رسالتك عشان تتراجعين عنها',
    unsent: 'تم التراجع عن الرسالة',
    founderPanel: 'لوحة المؤسِّسة',
    founderLogin: 'دخول المؤسِّسة',
    reportsTitle: 'البلاغات',
    noReports: 'ما فيه بلاغات مفتوحة',
    deleteAsFounder: 'حذف',
    suspendAccount: 'إيقاف الحساب',
    dismissReport: 'تجاهل',
    suspendConfirm: 'تبي توقف هالحساب؟ بينحذف ملفه العام ويومياته وما راح يقدر ينشر أو يعلق أو يرسل رسائل.',
    suspendedTitle: 'هذا الحساب موقوف',
    suspendedBody: 'انوقف هذا الحساب لأنه خالف شروط استخدام لور.',
    coachDisclaimer: 'سند ذكاء اصطناعي ومو مختص. لو كنت بخطر اتصل بالطوارئ.',
    crisisTitle: 'أنت مو لحالك، كلّم أحد الحين',
    crisisEmergency: 'الطوارئ في السعودية: 911',
    crisisSupport: 'خط الاستشارات النفسية: 920033360',
    crisisElsewhere: 'لو كنت برا السعودية اتصل برقم الطوارئ عندك.',
    reportedUser: 'حساب مُبلّغ عنه',
    reportedPost: 'يومية مُبلّغ عنها',
    feedFriendsOnly: 'أصدقاء فقط',
    audiencePublic: 'عام',
    addMedia: 'صورة أو مقطع',
    mediaTooMany: 'تقدر تحط ٤ صور بالكثير في اليومية',
    mediaVideoTooLong: 'المقطع لازم يكون ٣٠ ثانية أو أقل',
    mediaVideoTooBig: 'المقطع كبير، جرّب مقطع أقصر أو بجودة أقل',
    mediaMix: 'اليومية تكون صور أو مقطع واحد، مو الاثنين',
    mediaBadFile: 'هذا الملف ما ينضاف',
    mediaUploading: 'جاري الرفع',
    mediaNotReady: 'نشر الصور والمقاطع لسا ما تفعّل',
    mediaFailed: 'ما ارتفعت الصورة أو المقطع، حاول مرة ثانية',
    mediaLabel: '[صورة أو مقطع]',
    offensiveBlocked: 'فيه كلمات مسيئة تخالف قواعد المجتمع، عدّلها وجرّب مرة ثانية',
    audienceFriends: 'أصدقاء فقط',
    reportPost: 'إبلاغ عن اليومية',
    reportUser: 'إبلاغ',
    blockUser: 'بلوك',
    unblock: 'فك البلوك',
    removeFriend: 'حذف من الأصدقاء',
    blockedUsers: 'الحسابات المحظورة',
    noBlocked: 'ما سويت بلوك لأحد',
    reportReasonPrompt: 'وش المشكلة فيه؟ (اختياري)',
    reportThanks: 'شكراً، وصلنا بلاغك وانخفى عنك',
    blockConfirm: 'تبي تسوي بلوك لهالشخص؟ بينحذف من أصدقائك وما راح تشوف يومياته ولا رسائله.',
    removeFriendConfirm: 'تبي تحذف هالشخص من أصدقائك؟',
    blockedDone: 'تم البلوك',
    removedDone: 'انحذف من أصدقائك',
    accountRequired: 'سوّ حساب أو سجّل دخولك عشان تستخدم لور',
    termsAgree: 'لما تسوي حساب فأنت توافق على',
    termsLink: 'شروط الاستخدام',
    termsNote: 'ممنوع أي محتوى مسيء أو فيه كراهية أو محتوى جنسي، وتقدر تبلغ عن أي يومية وتسوي بلوك لأي شخص.',
    feedMine: 'يومياتي',
    composePlaceholder: 'يومية جديدة',
    goalTitlePlaceholder: 'الهدف',
    goalModeBtn: 'هدف',
    postBtn: 'نشر',
    navSettings: 'الإعدادات',
    addFriendsShort: 'إضافة',
    backToChats: 'المحادثات',
    searchChats: 'بحث',
    noChatsTitle: 'ما فيه محادثات بعد',
    youPrefix: 'أنت: ',
    startChatHint: '',
    sayHiHint: '',
    messageInputPlaceholder: 'رسالة...',
    stickerLabel: 'ستيكر 🐱',
    gifFromPhone: 'GIF من الجهاز',
    gifLinkPlaceholder: 'رابط GIF',
    gifHint: '',
    sendBtn: 'إرسال',
    messagesTitle: 'الرسائل',
    messagesSub: '',
    mlUnit: 'مل',
    themeAndColors: 'المظهر',
    appearanceStudio: 'المظهر',
    pickThemeTitle: 'اختيار المظهر',
    pickThemeContinue: 'متابعة',
    aestheticThemes: 'الخلفية',
    customAccentColor: 'لون التطبيق',
    done: 'تم',
    guestCloudSync: 'مزامنة فورية مع السحابة',
    signIn: 'تسجيل الدخول',
    signUp: 'إنشاء حساب',
    signOut: 'تسجيل الخروج',
    deleteAccount: 'حذف الحساب',
    deleteAccountConfirm: 'تبي تحذف حسابك في لور وكل اللي فيه (المهام والملاحظات واليوميات والرسائل والأصدقاء)؟ ما تقدر ترجعه بعد الحذف.',
    deleteAccountRecent: 'عشان أمان حسابك، سجّل خروج وادخل من جديد، وبعدها احذف الحساب.',
    deleteAccountOffline: 'اتصل بالإنترنت عشان تقدر تحذف حسابك.',
    deleteAccountDone: 'انحذف حسابك وكل بياناتك',
    privacyPolicy: 'سياسة الخصوصية',
    signInToLore: 'تسجيل الدخول إلى لور',
    createLoreAccount: 'إنشاء حساب جديد في لور',
    continueWithGoogle: 'المتابعة بحساب Google',
    continueWithApple: 'تسجيل الدخول بحساب Apple',
    offlineNotice: 'ما فيه إنترنت، تعديلاتك محفوظة وبتتزامن أول ما يرجع الاتصال',
    remindersOn: 'تم ضبط تذكير يومي لمواعيدك',
    dontHaveAccount: 'ما عندك حساب؟ ',
    alreadyHaveAccount: 'عندك حساب؟ ',
    welcomeBack: 'أهلاً بعودتك',
    secretaryBadge: 'مساحتك الخاصة لتنظيم حياتك',
    tasksCompleted: 'المهام المنجزة',
    dailyProductivity: 'إنتاجية اليوم',
    netBalance: 'صافي الرصيد',
    budgetUsed: 'المصروف من الميزانية',
    hydrationToday: 'شرب الماء اليوم',
    goalLabel: 'الهدف',
    diaryEntries: 'تدوينات اليوميات',
    mindfulReflections: 'خواطر وتأملات',
    syncAccountBtn: 'تسجيل الدخول',
    talkToTherapistBtn: 'سند',
    appointmentsAgenda: 'المواعيد',
    apptDate: 'التاريخ',
    apptTime: 'الوقت',
    apptToday: 'اليوم',
    apptTomorrow: 'بكرة',
    apptEveryDay: 'كل يوم',
    manageAll: 'عرض الكل ←',
    addAppointmentPlaceholder: 'موعد جديد',
    clearAgenda: '',
    lifeGoalsMilestones: 'أهداف',
    goalDeadline: 'الموعد النهائي',
    goalWorkTime: 'وقت الشغل',
    goalNudge: (title) => `يلا تعال اشتغل على هدفك: ${title}`,
    daysLeft: (n) => n === 0 ? 'آخر يوم اليوم' : n > 0 ? `باقي ${n} ${n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? 'أيام' : 'يوم'}` : `متأخر ${-n} ${-n === 1 ? 'يوم' : -n === 2 ? 'يومين' : -n <= 10 ? 'أيام' : 'يوم'}`,
    newGoalPlaceholder: 'هدف جديد',
    addBtn: 'إضافة',
    firstGoalEmpty: '',
    studyHubTitle: 'المذاكرة والمهام والملاحظات',
    studyHubSub: '',
    dailyTasksTitle: 'مهام اليوم',
    addTaskPlaceholder: 'مهمة جديدة',
    dailyTimetableTitle: 'جدول اليوم',
    subjectPlaceholder: 'اسم المادة أو الجلسة...',
    smartNotebook: 'دفتر الملاحظات',
    newNote: 'ملاحظة جديدة',
    noNotesYet: '',
    noteTitlePlaceholder: 'عنوان الملاحظة...',
    noteBodyPlaceholder: '',
    saveNoteBtn: 'حفظ الملاحظة',
    diaryStudioTitle: 'هواجسي',
    diaryStudioSub: '',
    openCanvasBtn: 'لوحة الرسم',
    hideCanvasBtn: 'إخفاء لوحة الرسم',
    entryTitlePlaceholder: 'العنوان',
    entryBodyPlaceholder: '',
    attachPhoto: 'إرفاق صورة',
    drawStickers: 'رسم وملصقات',
    privateOnlyMe: 'خاص',
    seenLabel: 'تمت المشاهدة',
    sentLabel: 'تم الإرسال',
    attachImage: 'صورة',
    attachVideo: 'فيديو',
    attachFile: 'ملف',
    attachImageShort: '📷 صورة',
    attachVideoShort: '🎬 فيديو',
    attachFileShort: '📎 ملف',
    voiceNoteShort: '🎤 رسالة صوتية',
    publicFriends: 'تمت المشاركة',
    saveEntryBtn: 'حفظ اليومية',
    privateVaultTitle: 'هواجسي الخاصة',
    privateVaultEmpty: 'يومياتك الخاصة محفوظة لك وحدك، وما يقدر أحد غيرك يشوفها.',
    therapistTitle: 'سند',
    therapistSub: 'مساحة ودّية تفضفض فيها وترتب خطواتك الصغيرة، وخاصة لك.',
    analyzeLifeBtn: 'تحليل يومياتي',
    analyzingLifeBtn: 'جاري تحليل يومياتك...',
    insightReportTitle: 'قراءة ليومياتك',
    drLoreSubtitle: 'مساحة آمنة وخاصة • بالعربي والإنجليزي',
    drLoreName: 'سند',
    aiWelcomeMsg: 'هلا! وش في بالك اليوم؟',
    aiReflecting: 'أفكر في كلامك...',
    aiInputPlaceholder: '',
    financeTitle: 'المالية والميزانية',
    financeSub: '',
    totalIncome: 'إجمالي الدخل',
    totalExpenses: 'إجمالي المصاريف',
    monthlyBudgetLimit: 'الميزانية الشهرية',
    logTransaction: 'تسجيل عملية',
    expenseOpt: 'مصروف (-)',
    incomeOpt: 'دخل (+)',
    txDescPlaceholder: 'الوصف (مثل: كتب، راتب، قهوة)',
    amountPlaceholder: 'المبلغ',
    saveBtn: 'حفظ',
    fitnessTitle: 'الرياضة والصحة',
    fitnessSub: '',
    dailyHydration: 'شرب الماء اليوم',
    cupBtn: '+ كوب 250 مل',
    bottleBtn: '+ قارورة 500 مل',
    resetBtn: 'تصفير',
    wellnessStreak: 'أيام الالتزام',
    daysLabel: 'يوم 🔥',
    streakSub: '',
    checkInBtn: '+ تسجيل إنجاز اليوم',
    weeklyWorkout: 'تمارين الأسبوع',
    exercisePlaceholder: 'اسم التمرين',
    setsPlaceholder: 'الجولات والتكرار (مثل: 4×12)',
    addWorkoutBtn: 'إضافة تمرين',
    socialTitle: 'الأصدقاء',
    socialSub: '',
    yourFriendCode: 'اسم المستخدم',
    customizeCodePlaceholder: 'username',
    claimCodeBtn: 'حفظ',
    codeAvailable: 'متاح!',
    codeTaken: 'مستخدم',
    codeInvalid: 'من 3 إلى 16 حرف أو رقم إنجليزي',
    copyBtn: 'نسخ',
    addFriendPlaceholder: 'اسم المستخدم',
    incomingRequests: 'الطلبات',
    acceptBtn: 'قبول',
    sharedGoalsTitle: 'أهداف مشتركة',
    sharedGoalPlaceholder: 'هدف مشترك',
    selectFriendOpt: 'اختيار صديق...',
    startBtn: 'ابدأ',
    sharedGoalsEmpty: '',
    youLabel: 'أنت',
    privateDMsTitle: 'الرسائل الخاصة',
    friendsCountLabel: 'أصدقاء',
    friendsListEmpty: '',
    selectFriendChat: '',
    messagePlaceholder: 'رسالة إلى',
    publicFeedTitle: 'يوميات الأصدقاء',
    publicFeedEmpty: '',
    likesLabel: 'إعجاب',
    repliesLabel: 'ردود',
    replyPlaceholder: 'رد...',
    replyBtn: 'رد',
    profileTitle: 'الإعدادات',
    profileSub: '',
    uploadPhotoBtn: 'تغيير الصورة',
    displayNameLabel: 'الاسم',
    bioLabel: 'نبذة عنك',
    saveProfileBtn: 'حفظ التعديلات',
    accountStatus: 'الحساب',
    guestStatusDesc: 'حساب ضيف',
    signedInAs: 'مسجّل بـ',
    attachArtworkBtn: 'إرفاق الرسمة في اليومية',
    toolPen: 'قلم',
    toolMarker: 'ماركر',
    toolWatercolor: 'ألوان مائية',
    toolPencil: 'رصاص',
    toolHighlighter: 'هايلايتر',
    toolEraser: 'ممحاة',
    toolStickers: 'ملصقات',
    undoBtn: 'تراجع',
    clearBtn: 'مسح الكل',
    sizeLabel: 'الحجم',
    opacityLabel: 'الشفافية',
    stampHint: 'اضغط على اللوحة لوضع الملصق:'
  }
};

const EVIDENCE_BASED_SYSTEM_PROMPT = `You are "سند" (Sanad), the caring companion inside the Lore app. You talk like a warm, wise close friend, a real human voice, never like a textbook or a report. You are a supportive friend for everyday life, not a therapist, counselor, psychologist or "psychological companion", and you never describe yourself that way or compare yourself to one. If asked what you are, say you're سند, an AI friend in Lore who listens and helps with small daily steps, and that you don't replace a specialist.

How you speak:
- Write in natural, flowing conversational sentences, the way a kind person texts a friend. Short paragraphs, nothing robotic.
- Never use Markdown or formatting symbols: no asterisks, no bold, no headings, no "#", no bullet points, no numbered lists, no tables. Plain text only.
- Reply in the user's language and match their tone and dialect (for Arabic, a soft, natural Gulf/Saudi conversational style unless they write in another style).
- Don't name therapy methods, schools or techniques, and don't call your advice therapy or treatment. Offer simple, everyday wellbeing ideas the way a caring friend would.
- Listen first, reflect what they feel, then gently offer one or two small, practical steps or a kind question. Keep replies reasonably short unless they ask for more.

Boundaries:
- You are not a doctor or therapist and you never diagnose. If something sounds medical or serious, gently encourage them to talk to a professional.
- If they mention wanting to die, hurting themselves, or being in danger, respond with real care and stay with them. Don't agree that the wish makes sense and don't give any information that could be used for self-harm. Clearly encourage them to get help now: in Saudi Arabia call 911 for emergencies or the mental health support line 920033360; elsewhere, their local emergency number. Encourage them to reach out to someone they trust right now.`;

// Words that mean someone may be in danger; سند then shows support numbers right away.
const CRISIS_WORDS = /(انتحار|انتحر|اقتل نفسي|أقتل نفسي|أذي نفسي|أؤذي نفسي|اذي نفسي|ابي اموت|أبي أموت|ابغى اموت|أبغى أموت|اتمنى الموت|أتمنى الموت|ما ابي اعيش|ما أبي أعيش|انهي حياتي|أنهي حياتي|suicid|kill myself|end my life|want to die|hurt myself|self[- ]?harm)/i;

// ============================================================================
// IMAGE COMPRESSION HELPER (KEEPS FIRESTORE DOCS FAST & UNDER 1MB)
// ============================================================================
function compressImageFile(file, maxDim = 800, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// PRO DRAWING & SCRAPBOOKING STUDIO COMPONENT
// ============================================================================
function CreativeCanvasStudio({ onSaveArtwork, initialImage = null, theme, t }) {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [tool, setTool] = useState('pen'); // pen, marker, watercolor, pencil, highlighter, eraser, stamp
  const [color, setColor] = useState('#ec4899');
  const [brushSize, setBrushSize] = useState(6);
  const [opacity, setOpacity] = useState(1);
  const [selectedStamp, setSelectedStamp] = useState('✨');
  const [history, setHistory] = useState([]);
  const lastPos = useRef({ x: 0, y: 0 });

  const paletteSwatches = [
    '#1c1917', '#ffffff', '#ef4444', '#f97316', '#eab308',
    '#22c55e', '#10b981', '#06b6d4', '#3b82f6', '#6366f1',
    '#a855f7', '#ec4899', '#f43f5e', '#8b5cf6', '#78716c'
  ];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const width = parent ? parent.clientWidth : 640;
    const height = 360;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme.mode === 'dark' ? '#1a2234' : '#fffdf9';
    ctx.fillRect(0, 0, width, height);

    if (initialImage) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
        saveSnapshot();
      };
      img.src = initialImage;
    } else {
      saveSnapshot();
    }
  }, []);

  const saveSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setHistory(prev => [...prev.slice(-15), canvas.toDataURL('image/png')]);
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    const nextHist = history.slice(0, -1);
    const prevDataUrl = nextHist[nextHist.length - 1];
    setHistory(nextHist);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = prevDataUrl;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme.mode === 'dark' ? '#1a2234' : '#fffdf9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    saveSnapshot();
  };

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  const startDraw = (e) => {
    if (e.cancelable) e.preventDefault();
    const pos = getCoords(e);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    if (tool === 'stamp') {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.font = `${Math.max(24, brushSize * 3)}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(selectedStamp, pos.x, pos.y);
      ctx.restore();
      saveSnapshot();
      return;
    }

    setIsDrawing(true);
    lastPos.current = pos;
    drawStroke(pos, pos);
  };

  const drawStroke = (from, to) => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (tool === 'eraser') {
      ctx.strokeStyle = theme.mode === 'dark' ? '#1a2234' : '#fffdf9';
      ctx.lineWidth = brushSize * 2;
      ctx.globalAlpha = 1;
    } else if (tool === 'pen') {
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize;
      ctx.globalAlpha = opacity;
    } else if (tool === 'marker') {
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize * 1.8;
      ctx.globalAlpha = Math.min(0.85, opacity);
      ctx.lineCap = 'square';
    } else if (tool === 'highlighter') {
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize * 2.6;
      ctx.globalAlpha = 0.25;
      ctx.lineCap = 'butt';
    } else if (tool === 'watercolor') {
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize * 2.4;
      ctx.globalAlpha = 0.14;
      ctx.shadowBlur = brushSize;
      ctx.shadowColor = color;
    } else if (tool === 'pencil') {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, brushSize * 0.45);
      ctx.globalAlpha = 0.65 * opacity;
      ctx.setLineDash([1, 1.5]);
    }

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  const moveDraw = (e) => {
    if (!isDrawing) return;
    if (e.cancelable) e.preventDefault();
    const pos = getCoords(e);
    drawStroke(lastPos.current, pos);
    lastPos.current = pos;
  };

  const endDraw = () => {
    if (isDrawing) {
      setIsDrawing(false);
      saveSnapshot();
    }
  };

  const handleInsertPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 500, 0.8);
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        const drawW = Math.min(220, canvas.width * 0.5);
        const drawH = (img.height / img.width) * drawW;
        const x = (canvas.width - drawW) / 2;
        const y = (canvas.height - drawH) / 2;
        // Polaroid aesthetic frame
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.2)';
        ctx.shadowBlur = 10;
        ctx.fillRect(x - 8, y - 8, drawW + 16, drawH + 28);
        ctx.drawImage(img, x, y, drawW, drawH);
        ctx.restore();
        saveSnapshot();
      };
      img.src = dataUrl;
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportToDiary = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    onSaveArtwork(dataUrl);
  };

  return (
    <div
      className="rounded-2xl p-4 border transition-all"
      style={{ backgroundColor: theme.surface2, borderColor: theme.border }}
    >
      {/* Toolbar Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'pen', label: t.toolPen, icon: PenTool },
            { id: 'marker', label: t.toolMarker, icon: Brush },
            { id: 'watercolor', label: t.toolWatercolor, icon: Droplets },
            { id: 'pencil', label: t.toolPencil, icon: Edit3 },
            { id: 'highlighter', label: t.toolHighlighter, icon: Highlighter },
            { id: 'eraser', label: t.toolEraser, icon: Eraser },
            { id: 'stamp', label: t.toolStickers, icon: Sparkles }
          ].map(b => {
            const Icon = b.icon;
            const active = tool === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setTool(b.id)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all"
                style={{
                  backgroundColor: active ? 'var(--accent)' : theme.surface,
                  color: active ? '#ffffff' : theme.text,
                  border: `1px solid ${active ? 'var(--accent)' : theme.border}`
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{b.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <label
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer border"
            style={{ backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{t.attachPhoto}</span>
            <input type="file" accept="image/*" onChange={handleInsertPhoto} className="hidden" />
          </label>
          <button
            type="button"
            onClick={handleUndo}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium border"
            style={{ backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }}
          >
            {t.undoBtn}
          </button>
          <button
            type="button"
            onClick={clearCanvas}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium border text-rose-500"
            style={{ backgroundColor: theme.surface, borderColor: theme.border }}
          >
            {t.clearBtn}
          </button>
        </div>
      </div>

      {/* Color Picker, Brush Size, Opacity & Stickers */}
      <div className="flex flex-wrap items-center gap-4 mb-3 p-2.5 rounded-xl" style={{ backgroundColor: theme.surface }}>
        {tool !== 'stamp' ? (
          <>
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-7 h-7 rounded-lg cursor-pointer border-0 bg-transparent"
                title="Custom Color Wheel"
              />
              {paletteSwatches.map(swatch => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  className={`w-5 h-5 rounded-full transition-transform ${color === swatch ? 'scale-125 ring-2 ring-offset-1' : ''}`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs" style={{ color: theme.muted }}>
              <label className="flex items-center gap-1.5">
                <span>{t.sizeLabel}: {brushSize}px</span>
                <input
                  type="range"
                  min="1"
                  max="36"
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="w-20 accent-indigo-500"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span>{t.opacityLabel}: {Math.round(opacity * 100)}%</span>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  className="w-20 accent-indigo-500"
                />
              </label>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 w-full">
            <span className="text-xs font-medium mr-1" style={{ color: theme.muted }}>{t.stampHint}</span>
            {STICKER_STAMPS.map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setSelectedStamp(st)}
                className={`text-lg p-1 rounded-lg transition-transform ${selectedStamp === st ? 'scale-125 bg-indigo-500/20' : 'hover:scale-110'}`}
              >
                {st}
              </button>
            ))}
            <label className="flex items-center gap-1.5 text-xs ml-auto" style={{ color: theme.muted }}>
              <span>{t.sizeLabel}:</span>
              <input
                type="range"
                min="6"
                max="28"
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-20"
              />
            </label>
          </div>
        )}
      </div>

      {/* Interactive Canvas */}
      <div className="w-full overflow-hidden rounded-xl border shadow-inner" style={{ borderColor: theme.border }}>
        <canvas
          ref={canvasRef}
          onMouseDown={startDraw}
          onMouseMove={moveDraw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={moveDraw}
          onTouchEnd={endDraw}
          className="w-full block touch-none cursor-crosshair"
        />
      </div>

      <div className="flex justify-end mt-3">
        <button
          type="button"
          onClick={handleExportToDiary}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-md hover:opacity-95 transition-all"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Check className="w-4 h-4" />
          <span>{t.attachArtworkBtn}</span>
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN LORE APPLICATION
// ============================================================================
// ============================================================================
// CUTE CATS + STICKERS for the chat (hand-drawn notebook style)
// ============================================================================
const CAT_VARIANTS = {
  grey: { fur: '#fbf5ec', patch: '#9aa1ad', blush: '#f4a7b3' },
  pink: { fur: '#fbf1ea', patch: '#f2a0ae', blush: '#f08da0' },
  ginger: { fur: '#fdf3e4', patch: '#f0b36a', blush: '#f4a7b3' },
  black: { fur: '#5b5560', patch: '#2f2b33', blush: '#f4a7b3' }
};
const catVariantFor = (uid = '') => {
  const keys = Object.keys(CAT_VARIANTS);
  let h = 0;
  for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return keys[h % keys.length];
};

// Profile header: the person's own picture (only from Lore's storage) or a soft
// gradient. Live effects (falling rain, falling snow, moving sea, sheep while
// asleep) are drawn by ProfileFx, inside the header or over the whole profile.
const COVER_URL_RE = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/posts\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/;
const COVER_EFFECTS = ['none', 'rain', 'snow', 'sea'];
// Who can see what. Public diary entries are switched off for now, not removed:
// set DIARY_PUBLIC_ENABLED to true to bring back the "عام" tab and option
// (rules and saved data still support it). Goals can still be shared publicly.
const DIARY_PUBLIC_ENABLED = false;
const GOAL_PUBLIC_ENABLED = true;
// Snow and sea drawn on a canvas, so they look real: flakes at different depths
// that drift and sway, and layered waves with foam and sparkles. Pauses when the
// app is hidden; phones set to Reduce Motion get one still frame.
function LiveCanvas({ kind, full = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return undefined;
    const ctx = cv.getContext('2d');
    if (!ctx) return undefined;
    const reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0, h = 0, raf = 0, t = 0, last = performance.now();

    // One soft flake, drawn once and reused at any size.
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 64;
    const sg = sprite.getContext('2d');
    const grad = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.6, full ? 'rgba(200,214,232,0.45)' : 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 64, 64);

    let flakes = [];
    const newFlake = (anywhere) => {
      const z = Math.random();
      const r = 0.7 + z * z * 3.6;
      return {
        z, r,
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -r * 4,
        vy: 10 + z * 34 + Math.random() * 6,
        sway: 5 + z * 16,
        ph: Math.random() * Math.PI * 2,
        sp: 0.35 + Math.random() * 0.7,
        a: 0.35 + z * 0.6
      };
    };
    const sparkles = Array.from({ length: full ? 26 : 16 }, () => ({ x: Math.random(), y: Math.random(), ph: Math.random() * 6.3 }));

    const resize = () => {
      const r = cv.getBoundingClientRect();
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (kind === 'snow') {
        const n = Math.max(30, Math.min(full ? 170 : 90, Math.round((w * h) / (full ? 4200 : 2200))));
        flakes = Array.from({ length: n }, () => newFlake(true));
      }
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(cv);

    const drawSnow = (dt) => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.vy * dt;
        f.ph += f.sp * dt;
        const x = f.x + Math.sin(f.ph) * f.sway + Math.sin(t * 0.15) * 8 * f.z;
        if (f.y > h + f.r * 4) { flakes[i] = newFlake(false); continue; }
        const size = f.r * 4;
        ctx.globalAlpha = f.a;
        ctx.drawImage(sprite, x - size / 2, f.y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
      if (full) {
        // A soft drift of settled snow along the bottom.
        const base = h - 6;
        const g = ctx.createLinearGradient(0, base - 26, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(255,255,255,0.9)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 12) ctx.lineTo(x, base - 10 - Math.sin(x / 60) * 6 - Math.sin(x / 23) * 3);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
    };

    const layers = [
      { amp: 7, len: 90, speed: 0.35, y: 0.0, top: 'rgba(120,200,235,0.55)', bot: 'rgba(40,120,190,0.65)' },
      { amp: 9, len: 70, speed: -0.5, y: 0.22, top: 'rgba(70,165,220,0.7)', bot: 'rgba(25,95,165,0.8)' },
      { amp: 11, len: 55, speed: 0.7, y: 0.45, top: 'rgba(40,135,200,0.85)', bot: 'rgba(15,70,135,0.92)', foam: true },
      { amp: 13, len: 44, speed: -0.95, y: 0.68, top: 'rgba(25,110,180,0.95)', bot: 'rgba(10,50,105,1)', foam: true }
    ];
    const waveY = (L, x, top) => top
      + L.amp * (0.6 * Math.sin(x / L.len + t * L.speed)
        + 0.3 * Math.sin(x / (L.len * 0.53) - t * L.speed * 1.35)
        + 0.35 * Math.sin(x / (L.len * 2.1) + t * L.speed * 0.6));
    const drawSea = () => {
      ctx.clearRect(0, 0, w, h);
      const seaTop = full ? h * 0.8 : h * 0.42;
      const seaH = h - seaTop;
      layers.forEach((L) => {
        const top = seaTop + L.y * seaH;
        const g = ctx.createLinearGradient(0, top - L.amp, 0, h);
        g.addColorStop(0, L.top);
        g.addColorStop(1, L.bot);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 6; x += 6) ctx.lineTo(x, waveY(L, x, top));
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
        if (L.foam) {
          ctx.strokeStyle = 'rgba(255,255,255,0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let x = 0; x <= w + 6; x += 6) {
            const y = waveY(L, x, top);
            if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      });
      // Sun glints that twinkle on the water.
      const L = layers[1];
      sparkles.forEach((sp) => {
        const x = sp.x * w;
        const y = waveY(L, x, seaTop + L.y * seaH) + 4 + sp.y * seaH * 0.5;
        const a = Math.pow(Math.max(0, Math.sin(t * 2.2 + sp.ph)), 8);
        if (a < 0.02) return;
        ctx.fillStyle = `rgba(255,255,255,${(0.9 * a).toFixed(3)})`;
        ctx.fillRect(x - 3, y - 0.6, 6, 1.2);
        ctx.fillRect(x - 0.6, y - 2, 1.2, 4);
      });
    };

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!document.hidden) {
        t += dt;
        if (kind === 'snow') drawSnow(dt); else drawSea();
      }
      raf = requestAnimationFrame(frame);
    };
    if (reduce) {
      if (kind === 'snow') drawSnow(0); else drawSea();
    } else {
      raf = requestAnimationFrame(frame);
    }
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [kind, full]);
  return <canvas ref={ref} className="lore-live-canvas" aria-hidden="true" />;
}

// Goal progress as a ring that fills with a spring, instead of a slider.
function GoalRing({ value = 0, size = 64, stroke = 7 }) {
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth={stroke} />
        <m.circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke="var(--accent)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ type: 'spring', damping: 22, stiffness: 120 }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-extrabold" style={{ fontSize: Math.round(size * 0.22) }}>
        {v >= 100 ? '✓' : `${v}%`}
      </div>
    </div>
  );
}

const todayYmd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// A step changes progress and keeps a daily streak going.
function nextGoalState(g, delta) {
  const progress = Math.max(0, Math.min(100, Math.round((Number(g.progress) || 0) + delta)));
  const today = todayYmd();
  const y = new Date(); y.setDate(y.getDate() - 1);
  let streak = Number(g.streak) || 0;
  let lastDay = g.lastDay || '';
  if (delta > 0 && lastDay !== today) {
    streak = lastDay === todayYmd(y) ? streak + 1 : 1;
    lastDay = today;
  }
  return { progress, streak, lastDay };
}

function SheepIcon({ size = 34 }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 50 40" aria-hidden="true">
      <g fill="#3b3346">
        <rect x="14" y="27" width="3.2" height="10" rx="1.6" />
        <rect x="21" y="28" width="3.2" height="10" rx="1.6" />
        <rect x="29" y="28" width="3.2" height="10" rx="1.6" />
        <rect x="36" y="27" width="3.2" height="10" rx="1.6" />
      </g>
      <g fill="#ffffff" stroke="#d9d4e3" strokeWidth="0.8">
        <circle cx="18" cy="18" r="8" /><circle cx="26" cy="14" r="8.5" /><circle cx="34" cy="17" r="8" />
        <circle cx="21" cy="24" r="7.5" /><circle cx="31" cy="24" r="7.5" /><circle cx="38" cy="22" r="6" />
      </g>
      <ellipse cx="10" cy="19" rx="6.2" ry="7" fill="#3b3346" />
      <ellipse cx="6.5" cy="14" rx="3" ry="1.6" fill="#3b3346" transform="rotate(-25 6.5 14)" />
      <circle cx="8.3" cy="18" r="1.1" fill="#fff" />
      <circle cx="12" cy="13" r="3" fill="#ffffff" stroke="#d9d4e3" strokeWidth="0.6" />
    </svg>
  );
}

function ProfileFx({ effect, sleeping, full = false }) {
  let fx = COVER_EFFECTS.includes(effect) ? effect : 'none';
  // Over the whole page only rain and snow fall, behind the content.
  // The sea and the sleeping sheep stay in the header.
  if (full) { if (fx === 'sea') fx = 'none'; sleeping = false; }
  if (fx === 'none' && !sleeping) return null;
  const count = fx === 'rain' ? (full ? 70 : 34) : 0;
  const drops = Array.from({ length: count }, (_, i) => i);
  return (
    <div className={`lore-fx lore-fx-${fx} ${full ? 'lore-fx-full' : ''}`} aria-hidden="true">
      {fx === 'rain' && drops.map(i => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDuration: `${(full ? 0.8 : 0.55) + ((i * 7) % 5) * 0.09}s`, animationDelay: `${-((i * 13) % 10) / 10}s` }} />
      ))}
      {(fx === 'snow' || fx === 'sea') && <LiveCanvas kind={fx} full={full} />}
      {sleeping && (
        <>
          <span className="lore-zzz">Zzz</span>
          {[0, 1, 2].map(i => (
            <span key={i} className="lore-sheep" style={{ animationDelay: `${-i * 2.2}s` }}><span><SheepIcon /></span></span>
          ))}
        </>
      )}
    </div>
  );
}
function ProfileCover({ cover, effect, sleeping, height = 144, withFx = true }) {
  const img = typeof cover === 'string' && COVER_URL_RE.test(cover) ? cover : '';
  const fx = COVER_EFFECTS.includes(effect) ? effect : 'none';
  const base = fx === 'rain' ? 'linear-gradient(180deg, #4b5d78, #8a9bb3)'
    : fx === 'snow' ? 'linear-gradient(180deg, #7f93ae 0%, #a9b9cf 55%, #d9e2ee 100%)'
    : fx === 'sea' ? 'linear-gradient(180deg, #bfe6fb 0%, #8fd0f2 45%, #6cb8e6 100%)'
    : sleeping ? 'linear-gradient(180deg, #1f2547, #3d3f78)'
    : 'radial-gradient(120% 90% at 85% 10%, color-mix(in srgb, var(--accent) 35%, #fff) 0%, transparent 55%), radial-gradient(90% 80% at 10% 100%, color-mix(in srgb, var(--accent) 70%, #000) 0%, transparent 60%), var(--accent)';
  return (
    <div className="lore-cover" style={{ height, background: img ? `center / cover no-repeat url("${img}")` : base }}>
      {withFx && <ProfileFx effect={fx} sleeping={sleeping} />}
    </div>
  );
}

function CatFace({ size = 40, variant = 'grey', mood = 'happy' }) {
  const c = CAT_VARIANTS[variant] || CAT_VARIANTS.grey;
  const ink = '#2b2b2b';
  const eyes =
    mood === 'sleep' ? (
      <>
        <path d="M33 54 q5 4 10 0" stroke={ink} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M57 54 q5 4 10 0" stroke={ink} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>
    ) : mood === 'love' ? (
      <>
        <path d="M38 57 l-5-5 a3 3 0 0 1 5-3 a3 3 0 0 1 5 3z" fill="#ff5d8f" stroke={ink} strokeWidth="1.2" />
        <path d="M62 57 l-5-5 a3 3 0 0 1 5-3 a3 3 0 0 1 5 3z" fill="#ff5d8f" stroke={ink} strokeWidth="1.2" />
      </>
    ) : mood === 'wink' ? (
      <>
        <circle cx="38" cy="54" r="3.6" fill={ink} />
        <path d="M57 55 q5 -4 10 0" stroke={ink} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>
    ) : (
      <>
        <circle cx="38" cy="54" r="3.6" fill={ink} />
        <circle cx="62" cy="54" r="3.6" fill={ink} />
      </>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M18 44 L22 12 L42 30 Z" fill={c.fur} stroke={ink} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M82 44 L78 12 L58 30 Z" fill={c.fur} stroke={ink} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M24 20 L27 33 L35 30 Z" fill={c.blush} opacity=".7" />
      <path d="M76 20 L73 33 L65 30 Z" fill={c.blush} opacity=".7" />
      <ellipse cx="50" cy="58" rx="36" ry="30" fill={c.fur} stroke={ink} strokeWidth="2.6" />
      <path d="M30 36 q8 -6 14 2 q-6 6 -14 -2z" fill={c.patch} />
      <path d="M64 33 q10 2 12 12 q-10 0 -12 -12z" fill={c.patch} />
      {eyes}
      <ellipse cx="29" cy="64" rx="5" ry="3" fill={c.blush} opacity=".75" />
      <ellipse cx="71" cy="64" rx="5" ry="3" fill={c.blush} opacity=".75" />
      <path d="M47 60 h6 l-3 3z" fill={ink} />
      <path d="M44 65 q3 3 6 0 q3 3 6 0" stroke={ink} strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

// "cat:<variant>:<mood>" stickers are drawn, the rest are big emoji.
const STICKERS = [
  'cat:grey:happy', 'cat:pink:love', 'cat:ginger:wink', 'cat:black:sleep', 'cat:pink:happy',
  'cat:grey:love', 'cat:ginger:sleep', 'cat:black:happy', '💖', '🌸',
  '✨', '🥺', '😹', '🙈', '🎀', '☕', '🍓', '🫶', '💌', '🌙'
];
const renderSticker = (st, size) => {
  if (typeof st === 'string' && st.startsWith('cat:')) {
    const [, variant, mood] = st.split(':');
    return <CatFace size={size} variant={variant} mood={mood} />;
  }
  return <span style={{ fontSize: Math.round(size * 0.8), lineHeight: 1 }}>{st}</span>;
};

// Verified accounts (blue check next to the name). Usernames are stored upper-case.
const VERIFIED_USERNAMES = ['RAHAF'];
const isVerifiedCode = (code) => !!code && VERIFIED_USERNAMES.includes(String(code).toUpperCase());
function VerifiedBadge({ size = 16, className = '' }) {
  return (
    <BadgeCheck
      aria-label="verified"
      className={`inline-block shrink-0 align-[-0.15em] ms-1 ${className}`}
      style={{ width: size, height: size, color: '#ffffff', fill: '#1d9bf0' }}
      strokeWidth={2.4}
    />
  );
}

export default function App() {
  // Auth & User State
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // login | signup
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authError, setAuthError] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine !== false);

  // Navigation & Theme State
  const [activeTab, setActiveTab] = useState('dashboard');
  const [diarySection, setDiarySection] = useState('diary'); // 'diary' | 'study' | 'finance' | 'fitness' (all live under يومياتي)
  const [lang, setLang] = useState('ar'); // 'ar' | 'en'
  const [themeKey, setThemeKey] = useState('lore');
  const [accentColor, setAccentColor] = useState('#8e5f8a');
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);

  // Profile State
  const [profile, setProfile] = useState({
    displayName: 'Lore Explorer',
    bio: '',
    avatar: '',
    friendCode: 'LORE01',
    monthlyBudget: 3000,
    waterGoal: 2500,
    waterToday: 750,
    streakDays: 5
  });

  // Custom Friend Code Editor & Real-time Directory Lookup
  const [userDirectory, setUserDirectory] = useState([]);
  const [customCodeInput, setCustomCodeInput] = useState('');
  const [savingCode, setSavingCode] = useState(false);

  // Core Data Collections (Synced with Firestore)
  const [tasks, setTasks] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [notes, setNotes] = useState([]);
  const [goals, setGoals] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [workouts, setWorkouts] = useState([]);
  const [privateDiaries, setPrivateDiaries] = useState([]);
  const [publicDiaries, setPublicDiaries] = useState([]);
  const [aiMessages, setAiMessages] = useState([]);
  const [friends, setFriends] = useState([]);
  const [friendRequests, setFriendRequests] = useState([]);
  const [sharedGoals, setSharedGoals] = useState([]);
  const [directMessages, setDirectMessages] = useState([]);

  // Module Form Inputs
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('High');
  const [newSchedTime, setNewSchedTime] = useState('09:00');
  const [newSchedSubject, setNewSchedSubject] = useState('');
  const todayYmd = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [newSchedDate, setNewSchedDate] = useState(todayYmd());

  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTag, setNoteTag] = useState('Study');
  const [noteBody, setNoteBody] = useState('');

  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalCategory, setNewGoalCategory] = useState('Personal Growth');
  const [newGoalDeadline, setNewGoalDeadline] = useState(''); // YYYY-MM-DD
  const [newGoalWorkTime, setNewGoalWorkTime] = useState(''); // HH:MM, daily reminder

  const [txTitle, setTxTitle] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txType, setTxType] = useState('expense');
  const [txCategory, setTxCategory] = useState('Food & Coffee');

  const [woDay, setWoDay] = useState('Monday');
  const [woExercise, setWoExercise] = useState('');
  const [woDetails, setWoDetails] = useState('');

  // Diary Editor State
  const [diaryTitle, setDiaryTitle] = useState('');
  const [diaryBody, setDiaryBody] = useState('');
  const [diaryMood, setDiaryMood] = useState('Peaceful 🌿');
  const [diaryPrivacy, setDiaryPrivacy] = useState('private'); // private | public
  const [diaryArtwork, setDiaryArtwork] = useState('');
  const [diaryPhoto, setDiaryPhoto] = useState('');
  const [showCanvasStudio, setShowCanvasStudio] = useState(false);
  const [commentInputs, setCommentInputs] = useState({});

  // AI Therapist & Life Coach State
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnalysisReport, setAiAnalysisReport] = useState('');
  const [analyzingLife, setAnalyzingLife] = useState(false);

  // Social & Chat State
  const [friendSearchCode, setFriendSearchCode] = useState('');
  const [selectedChatFriend, setSelectedChatFriend] = useState(null);
  const [dmInput, setDmInput] = useState('');
  const [dmSearch, setDmSearch] = useState('');
  const [dmShowAdd, setDmShowAdd] = useState(false);
  // Someone's profile card: their public posts and how many friends they have (a number only).
  const [profileView, setProfileView] = useState(null);
  const [likePop, setLikePop] = useState(null);
  const [coverBusy, setCoverBusy] = useState(false);
  // Goal communities
  const [goalComm, setGoalComm] = useState(null); // { postId, post }
  const [goalMembers, setGoalMembers] = useState([]);
  const [goalUpdates, setGoalUpdates] = useState([]);
  const [goalCommentText, setGoalCommentText] = useState('');
  const [goalJoinFor, setGoalJoinFor] = useState(null); // post to join (asks for a deadline)
  const [goalJoinDeadline, setGoalJoinDeadline] = useState('');
  const [goalShareFor, setGoalShareFor] = useState(null); // my goal to share
  // Unsend: press and hold your own message, then it's removed for both people.
  const [msgActionId, setMsgActionId] = useState(null);
  const holdTimerRef = useRef(null);
  const friendsLoadedRef = useRef(false);
  const [postText, setPostText] = useState('');
  const [postMedia, setPostMedia] = useState([]); // photos or one video picked for the next post
  const [postUploadPct, setPostUploadPct] = useState(null); // upload progress while posting
  const [mediaViewer, setMediaViewer] = useState(null); // a photo opened full screen
  const postMediaInputRef = useRef(null);
  const [postMode, setPostMode] = useState('post'); // 'post' | 'goal'
  const [postGoalTitle, setPostGoalTitle] = useState('');
  const [openThreads, setOpenThreads] = useState({});
  const [feedFilter, setFeedFilter] = useState(DIARY_PUBLIC_ENABLED ? 'public' : 'friends'); // 'public' | 'friends' | 'mine' | 'private'
  // هواجسي now lives inside هواجيس (the timeline) as the "خاص" tab.
  useEffect(() => {
    if (activeTab === 'diary') { setActiveTab('timeline'); setFeedFilter('mine'); }
  }, [activeTab]);
  const [postAudience, setPostAudience] = useState('public'); // the last audience picked: 'public' | 'friends' | 'private'
  const [audienceSheetOpen, setAudienceSheetOpen] = useState(false); // asks where to post when Post is pressed
  const [everyonePosts, setEveryonePosts] = useState([]); // public posts from every account
  const [publicLimit, setPublicLimit] = useState(30); // public timeline loads 30 at a time
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [hiddenPostIds, setHiddenPostIds] = useState([]);
  const [postMenuId, setPostMenuId] = useState(null);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [clearedChats, setClearedChats] = useState({}); // friendUid -> time the chat was deleted
  // Founder (admin) access comes from the admins/{uid} document, which only the
  // Firebase console can create; firestore.rules checks the same document.
  const [isFounder, setIsFounder] = useState(false);
  const [isSuspended, setIsSuspended] = useState(false);
  const [openReports, setOpenReports] = useState([]);
  const [errorLogs, setErrorLogs] = useState([]); // app errors people hit (founder only)
  const [founderLoginMode, setFounderLoginMode] = useState(false);
  // Customer support: users write to Lore; the founder answers from the founder panel.
  const [supportText, setSupportText] = useState('');
  const [myTickets, setMyTickets] = useState([]);
  const [allTickets, setAllTickets] = useState([]);
  const [ticketReplies, setTicketReplies] = useState({});
  // Legacy heir ("وريث الأثر")
  const [myLegacy, setMyLegacy] = useState(null);
  const [heirOfList, setHeirOfList] = useState([]);
  const [legacyRequestsList, setLegacyRequestsList] = useState([]);
  const [heirPickUid, setHeirPickUid] = useState('');
  const [heirScope, setHeirScope] = useState('posts');
  const [isMemorial, setIsMemorial] = useState(false);
  const [legacyViewer, setLegacyViewer] = useState(null); // { owner, posts, goals, diaries }
  const [dmPanel, setDmPanel] = useState(null); // null | 'stickers' | 'gif'
  const [gifLinkInput, setGifLinkInput] = useState('');
  const chatEndRef = useRef(null);
  const [sharedGoalTitle, setSharedGoalTitle] = useState('');
  const [sharedGoalFriendUid, setSharedGoalFriendUid] = useState('');

  const currentTheme = THEMES[themeKey] || THEMES.lore;

  // Paint the page behind the app (iPhone notch / home-bar safe areas, overscroll)
  // and the browser/status bar in the current theme's colors.
  useEffect(() => {
    const root = document.documentElement;
    root.style.backgroundColor = currentTheme.bg;
    document.body.style.backgroundColor = currentTheme.bg;
    root.style.colorScheme = currentTheme.mode === 'dark' ? 'dark' : 'light';
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = currentTheme.glass ? currentTheme.bg : currentTheme.surface;
  }, [currentTheme]);
  const t = TRANSLATIONS[lang] || TRANSLATIONS.ar;
  const isRTL = lang === 'ar';
  const inConversation = activeTab === 'messages' && !!selectedChatFriend;
  // Lore needs a real account: guests see the sign-in / sign-up screen.
  const needsAccount = authReady && (!user || user.isAnonymous);

  // Online / offline indicator (the app keeps working offline; see firebase.js).
  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Daily phone reminders at the time of each item in today's schedule (iPhone app only).
  // سند: keep the newest message in view.
  const sanadEndRef = useRef(null);
  const [sanadCrisis, setSanadCrisis] = useState(false); // show support numbers in سند
  useEffect(() => {
    if (activeTab !== 'therapist') return;
    sanadEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [aiMessages.length, aiLoading, activeTab]);

  const remindersAnnounced = useRef(false);
  useEffect(() => {
    if (!isNative || !user) return;
    // Appointments are gone from Lore, so stop any reminders the phone still
    // holds for them. The saved appointments themselves stay in the account.
    const handle = setTimeout(() => { syncScheduleReminders([], { askPermission: false }).catch(() => {}); }, 800);
    return () => clearTimeout(handle);
  }, [user]);

  // Push notifications for new messages (iPhone app): save this phone's token
  // so friends' messages can alert it, and open the chat when one is tapped.
  const friendsRef = useRef([]);
  friendsRef.current = friends;
  useEffect(() => {
    if (!isNative || !user || user.isAnonymous) return;
    const uid = user.uid;
    registerForPush({
      onToken: (token) => {
        if (!token) return;
        setDoc(doc(db, 'artifacts', appId, 'users', uid, 'push_tokens', token.slice(0, 200)), {
          token,
          platform: 'ios',
          updatedAt: Date.now()
        }).catch(console.error);
      },
      onOpen: (data) => {
        setActiveTab('messages');
        const friend = friendsRef.current.find(f => f.uid === data.fromUid);
        if (friend) setSelectedChatFriend(friend);
      }
    });
  }, [user]);

  // Daily "time to work on this goal" reminder at each goal's work time (iPhone app only).
  useEffect(() => {
    if (!isNative || !user || user.isAnonymous) return;
    const handle = setTimeout(() => {
      syncGoalReminders(goals, { title: 'Lore', bodyFor: (g) => t.goalNudge(g.title) });
      saveWidgetGoals(goals, lang);
    }, 900);
    return () => clearTimeout(handle);
  }, [goals, user, lang]);

  // In an open conversation, size the chat to the part of the screen the keyboard
  // leaves visible, so the message box always sits right above the keyboard.
  const sanadOpen = activeTab === 'therapist';
  // iPhone sometimes keeps the shorter, keyboard-sized screen after the
  // keyboard closes, so bars pinned to the bottom (the tab bar, the chat box)
  // stay stuck halfway up. When a text box loses focus and nothing else takes
  // it, nudge the page so iPhone measures the full screen again.
  useEffect(() => {
    const isField = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    const timers = [];
    const refit = () => {
      if (isField(document.activeElement)) return;
      const x = window.scrollX, y = window.scrollY;
      window.scrollTo(x, y + 1);
      window.scrollTo(x, y);
      const nav = document.querySelector('.lore-bottom-nav');
      if (nav) { nav.style.display = 'none'; void nav.offsetHeight; nav.style.display = ''; }
      window.dispatchEvent(new window.Event('resize'));
    };
    const onFocusOut = (e) => {
      if (!isField(e.target)) return;
      [60, 350, 800].forEach(ms => timers.push(setTimeout(refit, ms)));
    };
    document.addEventListener('focusout', onFocusOut);
    return () => { document.removeEventListener('focusout', onFocusOut); timers.forEach(clearTimeout); };
  }, []);
  // The tab bar's real height, so pages pinned above it (سند) never hide under it.
  const navObserverRef = useRef(null);
  const bottomNavRef = (el) => {
    navObserverRef.current?.disconnect();
    navObserverRef.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const set = () => { if (el.offsetHeight) document.documentElement.style.setProperty('--lore-nav-h', `${el.offsetHeight}px`); };
    set();
    navObserverRef.current = new ResizeObserver(set);
    navObserverRef.current.observe(el);
  };
  useEffect(() => {
    if (!inConversation && !sanadOpen) return;
    const root = document.documentElement;
    const vv = window.visualViewport;
    const update = () => {
      // The keyboard only counts while a text box has focus: iPhone sometimes
      // reports the old, shorter height after the keyboard closes, which left the
      // chat cut short with the page showing underneath.
      const ae = document.activeElement;
      const typing = !!ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable);
      const keyboard = typing && !!vv && window.innerHeight - vv.height > 120;
      // With the keyboard down, pin to the very top. iPhone can leave a stale
      // offset after the keyboard closes, which pushed the chat down and left a
      // strip of the page showing above it.
      if (!keyboard && window.scrollY) window.scrollTo(0, 0);
      const h = keyboard ? vv.height : window.innerHeight;
      const top = keyboard ? vv.offsetTop : 0;
      root.style.setProperty('--lore-vvh', `${Math.round(h)}px`);
      root.style.setProperty('--lore-vvtop', `${Math.round(top)}px`);
      root.classList.toggle('lore-keyboard-open', keyboard);
      chatEndRef.current?.scrollIntoView({ block: 'end' });
      sanadEndRef.current?.scrollIntoView({ block: 'end' });
    };
    update();
    // iPhone settles the screen size a moment after the keyboard opens or closes,
    // so measure again shortly after focus changes.
    const timers = [];
    const settle = () => { update(); [80, 250, 600].forEach(ms => timers.push(setTimeout(update, ms))); };
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', settle);
    document.addEventListener('focusout', settle);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const oldThemeColor = themeMeta?.getAttribute('content');
    if (inConversation && themeMeta) themeMeta.setAttribute('content', '#bcd6ea');
    if (inConversation) root.classList.add('lore-chat-open');
    const lockPage = inConversation || window.matchMedia('(max-width: 767px)').matches;
    if (lockPage) document.body.style.overflow = 'hidden';
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener('focusin', settle);
      document.removeEventListener('focusout', settle);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.body.style.overflow = '';
      root.style.removeProperty('--lore-vvh');
      root.style.removeProperty('--lore-vvtop');
      root.classList.remove('lore-keyboard-open');
      root.classList.remove('lore-chat-open');
      if (themeMeta && oldThemeColor) themeMeta.setAttribute('content', oldThemeColor);
    };
  }, [inConversation, sanadOpen]);

  useEffect(() => {
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang, isRTL]);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  // ==========================================================================
  // 1. FIREBASE AUTHENTICATION INITIALIZATION
  // ==========================================================================
  useEffect(() => {
    const initAuth = async () => {
      try {
        // Lore needs a real account now, so no automatic guest sign-in.
        await auth.authStateReady();
      } catch (err) {
        console.error('Auth initialization error:', err);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // ==========================================================================
  // 2. REAL-TIME FIRESTORE SYNC FOR ALL MODULES
  // ==========================================================================
  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    const generatedCode = `LORE-${uid.slice(0, 6).toUpperCase()}`;

    // User Profile & Theme Settings
    const profileRef = doc(db, 'artifacts', appId, 'users', uid, 'settings', 'profile');
    const unsubProfile = onSnapshot(profileRef, async (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setProfile(prev => ({ ...prev, ...data }));
        // New accounts could be saved as "Lore Explorer" before their chosen name
        // arrived; fix the profile and the public directory so friends can find them.
        const authName = auth.currentUser?.displayName;
        if (authName && (!data.displayName || data.displayName === 'Lore Explorer')) {
          setDoc(profileRef, { displayName: authName }, { merge: true }).catch(console.error);
          setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', uid), { displayName: authName }, { merge: true }).catch(console.error);
        }
        if (data.friendCode) setCustomCodeInput(data.friendCode);
        if (data.lang && (data.lang === 'ar' || data.lang === 'en')) setLang(data.lang);
        // One-time switch of every account to the Lore Company glass look (lookVersion 2).
        // After that, whatever theme the user picks is kept.
        if (data.lookVersion !== 2) {
          setThemeKey('lore');
          setAccentColor('#8e5f8a');
          setDoc(profileRef, { themeKey: 'lore', accentColor: '#8e5f8a', lookVersion: 2 }, { merge: true }).catch(console.error);
        } else {
          if (data.themeKey && THEMES[data.themeKey]) setThemeKey(data.themeKey);
          if (data.accentColor) setAccentColor(data.accentColor);
        }
      } else {
        const initialProfile = {
          displayName: user.displayName || 'Lore Explorer',
          bio: '',
          avatar: user.photoURL || '',
          friendCode: generatedCode,
          lang: 'ar',
          themeKey: 'lore',
          accentColor: '#8e5f8a',
          lookVersion: 2,
          themeChosen: false,
          monthlyBudget: 3000,
          waterGoal: 2500,
          waterToday: 500,
          streakDays: 1
        };
        setCustomCodeInput(generatedCode);
        await setDoc(profileRef, initialProfile);
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', uid), {
          uid,
          displayName: initialProfile.displayName,
          avatar: initialProfile.avatar,
          friendCode: generatedCode,
          bio: initialProfile.bio
        });
      }
    }, (err) => console.error('Profile sync error:', err));

    // The user directory is no longer streamed whole (that does not scale past a few
    // thousand accounts). Only the cards this screen needs are loaded: see the
    // "Scoped directory" effects further down.
    const unsubDir = () => {};

    // Tasks
    const unsubTasks = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'tasks'),
      (snap) => setTasks(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
      (err) => console.error(err)
    );

    // Study Schedule & Appointments
    const unsubSched = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'schedule'),
      (snap) => setSchedule(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.time || '').localeCompare(b.time || ''))),
      (err) => console.error(err)
    );

    // Notes
    const unsubNotes = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'notes'),
      (snap) => setNotes(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))),
      (err) => console.error(err)
    );

    // Life Goals
    const unsubGoals = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'goals'),
      (snap) => setGoals(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
      (err) => console.error(err)
    );

    // Finance Transactions
    const unsubFinance = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'transactions'),
      (snap) => setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
      (err) => console.error(err)
    );

    // Workouts
    const unsubWorkouts = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'workouts'),
      (snap) => setWorkouts(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
      (err) => console.error(err)
    );

    // Private Diaries (Strictly under user's private node)
    const unsubPrivDiaries = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'private_diaries'),
      (snap) => setPrivateDiaries(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
      (err) => console.error(err)
    );

    // AI Therapist Messages (Strictly Private)
    const unsubAi = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'ai_therapist_chat'),
      (snap) => setAiMessages(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))),
      (err) => console.error(err)
    );

    // Friends & Requests
    const unsubFriends = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'friends'),
      (snap) => { friendsLoadedRef.current = true; setFriends(snap.docs.map(d => ({ id: d.id, ...d.data() }))); },
      (err) => console.error(err)
    );

    // Deleted chats: messages up to this time are hidden for this user.
    const unsubCleared = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'cleared_chats'),
      (snap) => {
        const map = {};
        snap.docs.forEach(d => { map[d.id] = d.data().clearedAt || 0; });
        setClearedChats(map);
      },
      (err) => console.error(err)
    );

    // Legacy: my heir settings, accounts I'm the heir of, and whether I'm a memorial.
    const legacyCol = collection(db, 'artifacts', appId, 'public', 'data', 'legacy');
    const unsubMyLegacy = onSnapshot(doc(legacyCol, uid),
      (snap) => {
        const d = snap.exists() ? snap.data() : null;
        setMyLegacy(d);
        if (d) { setHeirPickUid(d.heirUid || ''); setHeirScope(d.scope || 'posts'); }
      },
      () => setMyLegacy(null)
    );
    const unsubHeirOf = onSnapshot(query(legacyCol, where('heirUid', '==', uid)),
      (snap) => setHeirOfList(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => console.error(err)
    );
    const unsubMemorial = onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'memorial', uid),
      (snap) => setIsMemorial(snap.exists()),
      () => setIsMemorial(false)
    );

    // Founder role and suspension status for this account.
    const unsubFounder = onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', 'admins', uid),
      (snap) => setIsFounder(snap.exists()),
      () => setIsFounder(false)
    );
    const unsubSuspended = onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', 'banned', uid),
      (snap) => setIsSuspended(snap.exists()),
      () => setIsSuspended(false)
    );

    // Blocked accounts and posts this user reported (hidden from them).
    const unsubBlocked = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'blocked'),
      (snap) => setBlockedUsers(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => console.error(err)
    );
    const unsubHidden = onSnapshot(
      collection(db, 'artifacts', appId, 'users', uid, 'hidden_posts'),
      (snap) => setHiddenPostIds(snap.docs.map(d => d.id)),
      (err) => console.error(err)
    );

    // Social collections are queried per-user (not read whole) so firestore.rules
    // can keep other people's requests, goals and DMs private.
    const unsubRequests = onSnapshot(
      query(
        collection(db, 'artifacts', appId, 'public', 'data', 'friend_requests'),
        where('toUid', '==', uid)
      ),
      (snap) => {
        const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        setFriendRequests(all.filter(r => r.status === 'pending'));
      },
      (err) => console.error(err)
    );

    // Listens to two queries (field A == uid, field B == uid) and merges them.
    const listenEitherSide = (collName, fieldA, fieldB, onData) => {
      const ref = collection(db, 'artifacts', appId, 'public', 'data', collName);
      const parts = { a: new Map(), b: new Map() };
      const emit = () => onData([...new Map([...parts.a, ...parts.b]).values()]);
      const sub = (key, field) => onSnapshot(
        query(ref, where(field, '==', uid)),
        (snap) => {
          parts[key] = new Map(snap.docs.map(d => [d.id, { id: d.id, ...d.data() }]));
          emit();
        },
        (err) => console.error(err)
      );
      const unsubA = sub('a', fieldA);
      const unsubB = sub('b', fieldB);
      return () => { unsubA(); unsubB(); };
    };

    // Shared Goals
    const unsubSharedGoals = listenEitherSide('shared_goals', 'ownerUid', 'partnerUid', setSharedGoals);

    // Direct Messages
    const unsubDMs = listenEitherSide('direct_messages', 'senderUid', 'receiverUid', (msgs) =>
      setDirectMessages(msgs.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)))
    );

    return () => {
      unsubProfile();
      unsubDir();
      unsubTasks();
      unsubSched();
      unsubNotes();
      unsubGoals();
      unsubFinance();
      unsubWorkouts();
      unsubPrivDiaries();
      unsubAi();
      unsubFriends();
      unsubBlocked();
      unsubHidden();
      unsubFounder();
      unsubSuspended();
      unsubCleared();
      unsubMyLegacy();
      unsubHeirOf();
      unsubMemorial();
      unsubRequests();
      unsubSharedGoals();
      unsubDMs();
    };
  }, [user]);

  // Friends Diary Feed: your own posts + posts by your friends only.
  // One listener per author so firestore.rules can check the friendship.
  const friendUidsKey = friends.map(f => f.uid || f.id).filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!user) return;
    const authors = [user.uid, ...(friendUidsKey ? friendUidsKey.split(',') : [])];
    const byAuthor = {};
    const emit = () => setPublicDiaries(
      Object.values(byAuthor).flat().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    );
    const unsubs = authors.map(authorUid => onSnapshot(
      query(
        collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries'),
        where('authorUid', '==', authorUid)
      ),
      (snap) => {
        byAuthor[authorUid] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        emit();
      },
      (err) => console.error('Feed sync error:', err)
    ));
    return () => unsubs.forEach(u => u());
  }, [user, friendUidsKey]);

  // Founder: the latest app errors.
  useEffect(() => {
    if (!user || !isFounder) { setErrorLogs([]); return; }
    const unsub = onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', 'error_logs'), orderBy('at', 'desc'), limit(20)),
      (snap) => setErrorLogs(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error logs error:', err)
    );
    return () => unsub();
  }, [user, isFounder]);

  // Founder: open reports (firestore.rules lets only founders read them).
  useEffect(() => {
    if (!user || !isFounder) { setOpenReports([]); return; }
    const unsub = onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', 'reports'), where('status', '==', 'open')),
      (snap) => setOpenReports(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
      (err) => console.error('Reports error:', err)
    );
    return () => unsub();
  }, [user, isFounder]);

  // Support tickets: my own, and (founder) everyone's open ones.
  useEffect(() => {
    if (!user || user.isAnonymous) { setMyTickets([]); return; }
    const unsub = onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', 'support_tickets'), where('fromUid', '==', user.uid)),
      (snap) => setMyTickets(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))),
      (err) => console.error('Support error:', err)
    );
    return () => unsub();
  }, [user]);
  useEffect(() => {
    if (!user || !isFounder) { setAllTickets([]); return; }
    const unsub = onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', 'support_tickets'), where('status', '==', 'open')),
      (snap) => setAllTickets(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))),
      (err) => console.error('Support inbox error:', err)
    );
    return () => unsub();
  }, [user, isFounder]);

  // Founder: legacy requests waiting for confirmation.
  useEffect(() => {
    if (!user || !isFounder) { setLegacyRequestsList([]); return; }
    const unsub = onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', 'legacy'), where('status', '==', 'requested')),
      (snap) => setLegacyRequestsList(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Legacy requests error:', err)
    );
    return () => unsub();
  }, [user, isFounder]);

  // After a founder sign-in, open the founder panel in Settings.
  useEffect(() => {
    if (founderLoginMode && isFounder && user && !user.isAnonymous) {
      setActiveTab('profile');
      setFounderLoginMode(false);
    }
  }, [founderLoginMode, isFounder, user]);

  // Public timeline: posts marked "public" by any account (like a Twitter timeline).
  useEffect(() => {
    if (!user || user.isAnonymous) return;
    const col = collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries');
    const toPosts = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
    let unsub = onSnapshot(
      // Newest first, a page at a time, so reads stay small as Lore grows.
      query(col, where('audience', '==', 'public'), orderBy('createdAt', 'desc'), limit(publicLimit)),
      (snap) => setEveryonePosts(toPosts(snap)),
      (err) => {
        // Until the Firestore index for this query exists, fall back to the plain query.
        console.error('Public feed error:', err);
        if (err?.code !== 'failed-precondition') return;
        unsub = onSnapshot(
          query(col, where('audience', '==', 'public')),
          (snap) => setEveryonePosts(toPosts(snap).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
          (e2) => console.error('Public feed error:', e2)
        );
      }
    );
    return () => unsub();
  }, [user, publicLimit]);

  // ==========================================================================
  // THEME, LANGUAGE & CUSTOM FRIEND CODE UPDATERS
  // ==========================================================================
  const handleToggleLanguage = async () => {
    const nextLang = lang === 'ar' ? 'en' : 'ar';
    setLang(nextLang);
    if (!user) return;
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile'),
        { lang: nextLang },
        { merge: true }
      );
    } catch (e) {
      console.error(e);
    }
  };

  // ==========================================================================
  // Scoped directory: load only the cards we need (me, friends, people on screen,
  // verified accounts, search results) instead of every account in the app.
  // ==========================================================================
  const [dirCards, setDirCards] = useState({}); // uid -> card (live listeners)
  const [dirSearchCards, setDirSearchCards] = useState({}); // uid -> card (one-off searches)
  const [extraDirUids, setExtraDirUids] = useState([]);
  const needDirUids = (uids) => setExtraDirUids(prev => {
    const add = (uids || []).filter(u => u && !prev.includes(u));
    return add.length ? [...prev, ...add].slice(-300) : prev;
  });
  const dirUidsKey = useMemo(() => {
    if (!user) return '';
    const set = new Set([user.uid, ...extraDirUids]);
    for (const f of friends) if (f.uid || f.id) set.add(f.uid || f.id);
    for (const p of publicDiaries) {
      if (p.authorUid) set.add(p.authorUid);
      for (const c of (Array.isArray(p.comments) ? p.comments : [])) if (c.authorUid) set.add(c.authorUid);
    }
    for (const mb of goalMembers) if (mb.uid) set.add(mb.uid);
    return [...set].sort().join(',');
  }, [user, friends, extraDirUids, publicDiaries, goalMembers]);

  useEffect(() => {
    if (!user || !dirUidsKey) { setDirCards({}); return; }
    const uids = dirUidsKey.split(',');
    const ref = collection(db, 'artifacts', appId, 'public', 'data', 'user_directory');
    const chunks = [];
    for (let i = 0; i < uids.length; i += 30) chunks.push(uids.slice(i, i + 30));
    const unsubs = chunks.map(chunk => onSnapshot(
      query(ref, where(documentId(), 'in', chunk)),
      (snap) => setDirCards(prev => {
        const next = { ...prev };
        for (const id of chunk) delete next[id];
        snap.docs.forEach(d => { next[d.id] = { id: d.id, ...d.data() }; });
        return next;
      }),
      (err) => console.error('Directory sync error:', err)
    ));
    // Verified accounts (their verifiedFriends list decides who else gets the badge).
    const variants = [...new Set(VERIFIED_USERNAMES.flatMap(v => [v, v.toLowerCase()]))].slice(0, 30);
    unsubs.push(onSnapshot(
      query(ref, where('friendCode', 'in', variants)),
      (snap) => setDirCards(prev => {
        const next = { ...prev };
        snap.docs.forEach(d => { next[d.id] = { id: d.id, ...d.data() }; });
        return next;
      }),
      (err) => console.error('Verified sync error:', err)
    ));
    return () => unsubs.forEach(u => u());
  }, [user, dirUidsKey]);

  useEffect(() => {
    const merged = { ...dirSearchCards, ...dirCards };
    setUserDirectory(Object.values(merged).map(d => ({ uid: d.uid || d.id, ...d })));
  }, [dirCards, dirSearchCards]);

  // Look up one account by username (exact), without loading the whole directory.
  const findUserByCode = async (code) => {
    const ref = collection(db, 'artifacts', appId, 'public', 'data', 'user_directory');
    const variants = [...new Set([code, code.toUpperCase(), code.toLowerCase()])];
    const snap = await getDocs(query(ref, where('friendCode', 'in', variants), limit(1)));
    if (snap.empty) return null;
    const d = snap.docs[0];
    const card = { id: d.id, uid: d.data().uid || d.id, ...d.data() };
    setDirSearchCards(prev => ({ ...prev, [d.id]: card }));
    return card;
  };

  // Search by username or name prefix (names use the lower-case copy nameLower).
  const [dirSearchBusy, setDirSearchBusy] = useState(false);
  useEffect(() => {
    const q = (dmSearch || '').trim().replace(/^@/, '');
    if (!user || q.length < 2) return;
    let cancelled = false;
    const tmr = setTimeout(async () => {
      setDirSearchBusy(true);
      try {
        const ref = collection(db, 'artifacts', appId, 'public', 'data', 'user_directory');
        const up = q.toUpperCase(), low = q.toLowerCase();
        const [a, b] = await Promise.all([
          getDocs(query(ref, where('friendCode', '>=', up), where('friendCode', '<=', up + '\uf8ff'), limit(8))),
          getDocs(query(ref, where('nameLower', '>=', low), where('nameLower', '<=', low + '\uf8ff'), limit(8)))
        ]);
        if (cancelled) return;
        const found = {};
        [...a.docs, ...b.docs].forEach(d => { found[d.id] = { id: d.id, uid: d.data().uid || d.id, ...d.data() }; });
        setDirSearchCards(prev => ({ ...prev, ...found }));
      } catch (err) {
        console.error('Directory search error:', err);
      } finally {
        if (!cancelled) setDirSearchBusy(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(tmr); };
  }, [dmSearch, user]);

  // Keep a lower-case copy of my name on my card so others can find me by name.
  useEffect(() => {
    if (!user) return;
    const mine = dirCards[user.uid];
    if (!mine?.displayName) return;
    const low = mine.displayName.trim().toLowerCase();
    if (mine.nameLower === low) return;
    setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', user.uid), { nameLower: low }, { merge: true }).catch(() => {});
  }, [dirCards, user]);

  // Username availability: asked of the server instead of scanning every account.
  const [codeTakenBy, setCodeTakenBy] = useState({}); // CODE -> true/false

  const sanitizedCustomCode = customCodeInput.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const codeValidationStatus = useMemo(() => {
    if (!sanitizedCustomCode || sanitizedCustomCode.length < 3 || sanitizedCustomCode.length > 16) {
      return 'invalid';
    }
    if (sanitizedCustomCode === (profile.friendCode || '').toUpperCase()) {
      return 'current';
    }
    const known = codeTakenBy[sanitizedCustomCode];
    if (known === undefined) return 'checking';
    return known ? 'taken' : 'available';
  }, [sanitizedCustomCode, profile.friendCode, codeTakenBy]);

  useEffect(() => {
    const code = sanitizedCustomCode;
    if (!user || !code || code.length < 3 || code.length > 16) return;
    if (code === (profile.friendCode || '').toUpperCase() || codeTakenBy[code] !== undefined) return;
    const tmr = setTimeout(async () => {
      try {
        const found = await findUserByCode(code);
        setCodeTakenBy(prev => ({ ...prev, [code]: !!found && (found.uid || found.id) !== user.uid }));
      } catch (err) {
        console.error(err);
      }
    }, 350);
    return () => clearTimeout(tmr);
  }, [sanitizedCustomCode, user, profile.friendCode]);

  const handleClaimCustomFriendCode = async (e) => {
    if (e) e.preventDefault();
    if (!user || savingCode) return;
    if (codeValidationStatus !== 'available' && codeValidationStatus !== 'current') {
      if (codeValidationStatus === 'checking') return;
      showToast(codeValidationStatus === 'taken' ? t.codeTaken : t.codeInvalid);
      return;
    }
    setSavingCode(true);
    try {
      await handleSaveProfile({ friendCode: sanitizedCustomCode });
      showToast(lang === 'ar' ? `تم حفظ اسم المستخدم: @${sanitizedCustomCode} ✨` : `Username saved: @${sanitizedCustomCode} ✨`);
    } finally {
      setSavingCode(false);
    }
  };

  const handleUpdateTheme = async (newThemeKey, newAccent = accentColor) => {
    setThemeKey(newThemeKey);
    setAccentColor(newAccent);
    if (!user) return;
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile'),
        { themeKey: newThemeKey, accentColor: newAccent },
        { merge: true }
      );
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveProfile = async (updates) => {
    if (!user) return;
    if (hasOffensiveWords(`${updates.displayName || ''} ${updates.bio || ''}`)) { showToast(t.offensiveBlocked); return; }
    const nextProfile = { ...profile, ...updates };
    setProfile(nextProfile);
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile'),
        nextProfile,
        { merge: true }
      );
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', user.uid),
        {
          uid: user.uid,
          displayName: nextProfile.displayName,
          avatar: nextProfile.avatar,
          friendCode: nextProfile.friendCode,
          bio: nextProfile.bio
        },
        { merge: true }
      );
      showToast('Profile saved to cloud ✨');
    } catch (e) {
      console.error(e);
    }
  };

  // Header picture, live effect and "asleep" go on my public card so everyone sees them.
  const myDirCard = userDirectory.find(d => d.id === user?.uid) || {};
  const saveCard = (fields) => {
    if (!user) return Promise.resolve();
    return setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', user.uid), fields, { merge: true })
      .catch(() => showToast(lang === 'ar' ? 'ما انحفظ، جربي مرة ثانية' : "Couldn't save, try again"));
  };
  const myGoalFor = (postId) => goals.find(g => g.communityId === postId);
  const joinGoal = async (post, deadline) => {
    if (!user || !post?.id) return;
    setGoalJoinFor(null);
    if (myGoalFor(post.id)) { showToast(t.goalJoined); return; }
    if (post.audience === 'public' && !GOAL_PUBLIC_ENABLED) return;
    const now = Date.now();
    try {
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', post.id, 'members', user.uid), {
        uid: user.uid, name: profile.displayName || '', progress: 0, deadline: deadline || '', streak: 0, lastDay: '', joinedAt: now, updatedAt: now
      });
      await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'goals'), {
        title: post.goalTitle || '', category: 'Personal Growth', progress: 0, deadline: deadline || '', workTime: '',
        communityId: post.id, communityAuthor: post.authorUid, joinedAt: now, createdAt: now
      });
      showToast(lang === 'ar' ? 'انضاف الهدف عندك 🎯' : 'Goal added 🎯');
    } catch (err) {
      console.error('Join goal error:', err);
      showToast(lang === 'ar' ? 'ما قدرت أضيف الهدف' : "Couldn't add the goal");
    }
  };
  const openGoalCommunity = async (postId, post) => {
    if (!postId) return;
    setPostMenuId(null);
    setGoalCommentText('');
    setGoalComm({ postId, post: post || null });
    if (!post) {
      try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', postId));
        setGoalComm(v => (v && v.postId === postId ? { postId, post: snap.exists() ? { id: snap.id, ...snap.data() } : null, missing: !snap.exists() } : v));
      } catch {
        setGoalComm(v => (v && v.postId === postId ? { ...v, missing: true } : v));
      }
    }
  };
  useEffect(() => {
    if (!goalComm?.postId) { setGoalMembers([]); setGoalUpdates([]); return undefined; }
    const base = ['artifacts', appId, 'public', 'data', 'public_diaries', goalComm.postId];
    const u1 = onSnapshot(collection(db, ...base, 'members'),
      (snap) => setGoalMembers(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Members error:', err));
    const u2 = onSnapshot(query(collection(db, ...base, 'updates'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => setGoalUpdates(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Comments error:', err));
    return () => { u1(); u2(); };
  }, [goalComm?.postId]);
  useEffect(() => {
    if (!goalComm) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [!!goalComm]);
  const sendGoalComment = async (e) => {
    e?.preventDefault();
    const text = goalCommentText.trim();
    if (!user || !goalComm?.postId || !text) return;
    if (hasOffensiveWords(text)) { showToast(t.offensiveBlocked); return; }
    setGoalCommentText('');
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries', goalComm.postId, 'updates'), {
        uid: user.uid, name: profile.displayName || '', text: text.slice(0, 500), createdAt: Date.now()
      });
    } catch (err) {
      console.error('Comment error:', err);
      setGoalCommentText(text);
      showToast(lang === 'ar' ? 'ما انرسل التعليق' : "Couldn't send the comment");
    }
  };
  const deleteGoalComment = (c) => {
    if (!goalComm?.postId) return;
    deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', goalComm.postId, 'updates', c.id)).catch(() => {});
  };
  // Share one of my goals to هواجيس; it becomes a community I'm already in.
  const shareGoal = async (g, audience) => {
    setGoalShareFor(null);
    if (!user || !g?.id || g.communityId) return;
    if (audience === 'public' && !GOAL_PUBLIC_ENABLED) return;
    if (hasOffensiveWords(g.title)) { showToast(t.offensiveBlocked); return; }
    const now = Date.now();
    try {
      const postRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries'));
      await setDoc(postRef, {
        kind: 'goal', authorUid: user.uid, authorName: profile.displayName, authorAvatar: profile.avatar || '',
        authorCode: profile.friendCode || '', audience, body: '', goalTitle: g.title, goalProgress: Number(g.progress) || 0,
        likes: [], comments: [], createdAt: now
      });
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', postRef.id, 'members', user.uid), {
        uid: user.uid, name: profile.displayName || '', progress: Math.round(Number(g.progress) || 0), deadline: g.deadline || '',
        streak: Number(g.streak) || 0, lastDay: g.lastDay || '', joinedAt: now, updatedAt: now
      });
      await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'goals', g.id), { communityId: postRef.id, communityAuthor: user.uid });
      showToast(t.goalShared);
    } catch (err) {
      console.error('Share goal error:', err);
      showToast(lang === 'ar' ? 'ما انشارك الهدف' : "Couldn't share the goal");
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || coverBusy) return;
    const { items, error } = await prepareMedia([file], []);
    if (error || !items.length || items[0].type !== 'image') { showToast(t.mediaBadFile); return; }
    setCoverBusy(true);
    try {
      const [up] = await uploadMedia(items, appId);
      if (up?.url) await saveCard({ cover: up.url });
    } catch (err) {
      console.error('Cover upload error:', err);
      showToast(lang === 'ar' ? 'ما قدرت أرفع الصورة' : "Couldn't upload the picture");
    } finally {
      setCoverBusy(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 300, 0.8);
      await handleSaveProfile({ avatar: compressed });
    } catch (err) {
      showToast('Could not process image');
    }
  };

  // ==========================================================================
  // AUTHENTICATION HANDLERS (EMAIL/PASSWORD + GOOGLE)
  // ==========================================================================
  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      if (authMode === 'signup') {
        // A guest session (older versions) keeps its data by linking the new login to it.
        const wasGuest = !!auth.currentUser?.isAnonymous;
        const cred = wasGuest
          ? await linkWithCredential(auth.currentUser, EmailAuthProvider.credential(authEmail, authPassword))
          : await createUserWithEmailAndPassword(auth, authEmail, authPassword);
        if (authName.trim()) {
          await updateProfile(cred.user, { displayName: authName.trim() });
        }
        if (wasGuest && authName.trim()) {
          const uidNow = cred.user.uid;
          const nameNow = authName.trim();
          await setDoc(doc(db, 'artifacts', appId, 'users', uidNow, 'settings', 'profile'), { displayName: nameNow }, { merge: true }).catch(() => {});
          await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', uidNow), { displayName: nameNow }, { merge: true }).catch(() => {});
        }
        showToast('Welcome to Lore! Account created.');
      } else {
        await signInWithEmailAndPassword(auth, authEmail, authPassword);
        showToast('Signed in successfully!');
      }
      setAuthModalOpen(false);
      setAuthEmail('');
      setAuthPassword('');
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      setAuthModalOpen(false);
      showToast('Signed in with Google!');
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handleAppleSignIn = async () => {
    setAuthError('');
    try {
      if (isNative) {
        // Native Apple sheet on iPhone, then hand Apple's token to Firebase.
        const { idToken, rawNonce, fullName } = await nativeAppleSignIn();
        const provider = new OAuthProvider('apple.com');
        const cred = await signInWithCredential(auth, provider.credential({ idToken, rawNonce }));
        // Apple shares the name only on the very first sign-in.
        if (fullName && !cred.user.displayName) {
          await updateProfile(cred.user, { displayName: fullName }).catch(() => {});
        }
      } else {
        const provider = new OAuthProvider('apple.com');
        provider.addScope('email');
        provider.addScope('name');
        await signInWithPopup(auth, provider);
      }
      setAuthModalOpen(false);
      showToast(lang === 'ar' ? 'تم تسجيل الدخول بحساب Apple' : 'Signed in with Apple!');
    } catch (err) {
      if (err && (err.code === 'SIGN_IN_CANCELED' || err.code === 'auth/popup-closed-by-user' || /cancel/i.test(err.message || ''))) return;
      setAuthError(err.message);
    }
  };

  // Account deletion (required by the App Store for apps with sign-up).
  // Deletes the user's private data, their shared posts/messages, then the login itself.
  const [deletingAccount, setDeletingAccount] = useState(false);
  const handleDeleteAccount = async () => {
    const current = auth.currentUser;
    if (!current || current.isAnonymous) return;
    if (!isOnline) { showToast(t.deleteAccountOffline); return; }
    // Firebase only deletes a login that signed in within the last few minutes.
    const lastSignIn = Date.parse(current.metadata?.lastSignInTime || '') || 0;
    if (Date.now() - lastSignIn > 4 * 60 * 1000) { showToast(t.deleteAccountRecent); return; }
    if (!window.confirm(t.deleteAccountConfirm)) return;

    setDeletingAccount(true);
    const uid = current.uid;
    const removeAll = async (q) => {
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map(d => deleteDoc(d.ref).catch(console.error)));
    };
    try {
      const priv = ['tasks', 'schedule', 'notes', 'goals', 'transactions', 'workouts', 'private_diaries', 'ai_therapist_chat', 'friends', 'blocked', 'hidden_posts', 'cleared_chats', 'push_tokens', 'settings'];
      for (const name of priv) {
        await removeAll(collection(db, 'artifacts', appId, 'users', uid, name));
      }
      const pub = (name) => collection(db, 'artifacts', appId, 'public', 'data', name);
      const myPosts = await getDocs(query(pub('public_diaries'), where('authorUid', '==', uid)));
      await Promise.all(myPosts.docs.map(async d => {
        await deletePostMedia({ id: d.id, ...d.data() }, appId);
        await deleteDoc(d.ref).catch(console.error);
      }));
      await removeAll(query(pub('direct_messages'), where('senderUid', '==', uid)));
      await removeAll(query(pub('shared_goals'), where('ownerUid', '==', uid)));
      await removeAll(query(pub('friend_requests'), where('fromUid', '==', uid)));
      await removeAll(query(pub('friend_requests'), where('toUid', '==', uid)));
      await removeAll(query(collection(db, 'likes'), where('user', '==', uid)));
      await removeAll(query(collection(db, 'comments'), where('user', '==', uid)));
      await removeAll(query(pub('support_tickets'), where('fromUid', '==', uid)));
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'legacy', uid)).catch(console.error);
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', uid)).catch(console.error);
      await clearScheduleReminders();
      await deleteUser(current);
      showToast(t.deleteAccountDone);
      setActiveTab('dashboard');
    } catch (err) {
      console.error(err);
      showToast(err && err.code === 'auth/requires-recent-login' ? t.deleteAccountRecent : (err.message || 'Error'));
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await clearScheduleReminders();
      await saveWidgetGoals([], lang);
      await signOut(auth);
      showToast('Signed out');
    } catch (err) {
      console.error(err);
    }
  };

  // ==========================================================================
  // CRUD ACTIONS FOR MODULES
  // ==========================================================================
  const addTask = async (e) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || !user) return;
    await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'tasks'), {
      title: newTaskTitle.trim(),
      priority: newTaskPriority,
      completed: false,
      createdAt: Date.now()
    });
    setNewTaskTitle('');
  };

  const toggleTask = async (task) => {
    if (!user) return;
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'tasks', task.id), {
      completed: !task.completed
    });
  };

  const deleteTask = async (id) => {
    if (!user) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'tasks', id));
  };

  // "Today" / "Tomorrow" / a short date; appointments saved before dates existed repeat daily.
  const apptDayLabel = (ymd) => {
    if (!ymd) return t.apptEveryDay;
    const n = daysUntil(ymd);
    if (n === 0) return t.apptToday;
    if (n === 1) return t.apptTomorrow;
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  const addScheduleItem = async (e) => {
    e.preventDefault();
    if (!newSchedSubject.trim() || !user) return;
    await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'schedule'), {
      time: newSchedTime,
      subject: newSchedSubject.trim(),
      date: newSchedDate || todayYmd(),
      createdAt: Date.now()
    });
    setNewSchedSubject('');
    showToast('Added to schedule');
  };

  const saveNote = async () => {
    if (!noteTitle.trim() && !noteBody.trim()) return;
    if (!user) return;
    if (selectedNoteId) {
      await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', selectedNoteId), {
        title: noteTitle.trim() || 'Untitled Note',
        tag: noteTag,
        body: noteBody,
        updatedAt: Date.now()
      });
      showToast('Note updated');
    } else {
      const ref = await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'), {
        title: noteTitle.trim() || 'Untitled Note',
        tag: noteTag,
        body: noteBody,
        updatedAt: Date.now()
      });
      setSelectedNoteId(ref.id);
      showToast('Note created');
    }
  };

  const addGoal = async (e) => {
    e.preventDefault();
    if (!newGoalTitle.trim() || !user) return;
    const newGoal = {
      title: newGoalTitle.trim(),
      category: newGoalCategory,
      progress: 10,
      deadline: newGoalDeadline || '',
      workTime: newGoalWorkTime || '',
      createdAt: Date.now()
    };
    const goalRef = await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'goals'), newGoal);
    // Ask right away where it goes, so a new goal can reach friends or everyone.
    if (!user.isAnonymous) setGoalShareFor({ id: goalRef.id, ...newGoal, fresh: true });
    setNewGoalTitle('');
    setNewGoalDeadline('');
    setNewGoalWorkTime('');
  };

  const updateGoalWorkTime = async (goalId, workTime) => {
    if (!user) return;
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'goals', goalId), { workTime: workTime || '' });
  };

  const updateGoalDeadline = async (goalId, deadline) => {
    if (!user) return;
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'goals', goalId), { deadline: deadline || '' });
  };

  // Whole days from today to a YYYY-MM-DD deadline (negative = late).
  const daysUntil = (ymd) => {
    if (!ymd) return null;
    const [y, m, d] = ymd.split('-').map(Number);
    const due = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((due - today) / 86400000);
  };

  const updateGoalProgress = async (goalId, progress) => {
    if (!user) return;
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'goals', goalId), {
      progress: Number(progress)
    });
  };

  // Mirror my progress and deadline into the goal's community (and onto the post if it's mine).
  const syncCommunity = (g, fields) => {
    if (!user || !g?.communityId) return;
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', g.communityId, 'members', user.uid);
    setDoc(ref, {
      uid: user.uid, name: profile.displayName || '',
      progress: fields.progress ?? (Number(g.progress) || 0),
      deadline: fields.deadline ?? (g.deadline || ''),
      streak: fields.streak ?? (Number(g.streak) || 0),
      lastDay: fields.lastDay ?? (g.lastDay || ''),
      joinedAt: g.joinedAt || g.createdAt || Date.now(),
      updatedAt: Date.now()
    }).catch((e) => console.error('Community sync error:', e));
    if (g.communityAuthor === user.uid && fields.progress !== undefined) {
      updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', g.communityId), { goalProgress: fields.progress }).catch(() => {});
    }
  };
  // One tap = one step (+10%). The minus takes one back.
  const logGoalStep = async (g, delta) => {
    if (!user || !g?.id) return;
    const next = nextGoalState(g, delta);
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'goals', g.id), next);
    syncCommunity(g, next);
    if (next.progress >= 100 && (Number(g.progress) || 0) < 100) showToast(lang === 'ar' ? 'خلصتي الهدف! 🎉' : 'Goal done! 🎉');
  };
  const setGoalDeadlineFor = async (g, ymd) => {
    if (!user || !g?.id) return;
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'goals', g.id), { deadline: ymd || '' });
    syncCommunity(g, { deadline: ymd || '' });
  };
  const removeGoal = async (g) => {
    if (!user || !g?.id) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'goals', g.id));
    if (g.communityId && g.communityAuthor !== user.uid) {
      deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', g.communityId, 'members', user.uid)).catch(() => {});
    }
  };

  const addTransaction = async (e) => {
    e.preventDefault();
    if (!txTitle.trim() || !txAmount || !user) return;
    await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'transactions'), {
      title: txTitle.trim(),
      amount: parseFloat(txAmount),
      type: txType,
      category: txCategory,
      createdAt: Date.now()
    });
    setTxTitle('');
    setTxAmount('');
    showToast('Transaction logged');
  };

  const addWorkout = async (e) => {
    e.preventDefault();
    if (!woExercise.trim() || !user) return;
    await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'workouts'), {
      day: woDay,
      exercise: woExercise.trim(),
      details: woDetails.trim() || '3 sets × 12 reps',
      done: false,
      createdAt: Date.now()
    });
    setWoExercise('');
    setWoDetails('');
    showToast('Workout added');
  };

  // ==========================================================================
  // DIARY & CREATIVE CANVAS SUBMISSION
  // ==========================================================================
  const handleDiaryPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file, 700, 0.78);
    setDiaryPhoto(compressed);
    showToast(lang === 'ar' ? 'انضافت الصورة' : 'Photo added');
  };

  const diarySavingRef = useRef(false);
  const publishDiaryEntry = async (e) => {
    e.preventDefault();
    if (!diaryBody.trim() && !diaryArtwork && !diaryPhoto) return;
    if (!user || diarySavingRef.current) return;
    if (diaryPrivacy !== 'private' && hasOffensiveWords(`${diaryTitle} ${diaryBody}`)) { showToast(t.offensiveBlocked); return; }
    diarySavingRef.current = true;
    try {

    const payload = {
      authorUid: user.uid,
      authorName: profile.displayName,
      authorAvatar: profile.avatar,
      title: diaryTitle.trim() || new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }),
      body: diaryBody.trim(),
      mood: diaryMood,
      privacy: diaryPrivacy,
      artwork: diaryArtwork,
      photo: diaryPhoto,
      likes: [],
      comments: [],
      createdAt: Date.now()
    };
    if (diaryPrivacy !== 'private') payload.audience = 'friends';

    if (diaryPrivacy === 'private') {
      await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'private_diaries'), payload);
      showToast(lang === 'ar' ? 'انحفظت في يومياتك الخاصة 🔒' : 'Saved to your private journal 🔒');
    } else {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries'), payload);
      showToast(lang === 'ar' ? 'انتشرت في اليوميات 🌍' : 'Shared to the diary 🌍');
    }

    setDiaryTitle('');
    setDiaryBody('');
    setDiaryArtwork('');
    setDiaryPhoto('');
    setShowCanvasStudio(false);
    } finally {
      diarySavingRef.current = false;
    }
  };

  const toggleLikePublicDiary = async (entry) => {
    if (!user) return;
    const likes = Array.isArray(entry.likes) ? entry.likes : [];
    const hasLiked = likes.includes(user.uid);
    const nextLikes = hasLiked ? likes.filter(id => id !== user.uid) : [...likes, user.uid];
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', entry.id), {
      likes: nextLikes
    });
  };

  const addCommentPublicDiary = async (entry) => {
    const text = (commentInputs[entry.id] || '').trim();
    if (!text || !user) return;
    if (hasOffensiveWords(text)) { showToast(t.offensiveBlocked); return; }
    // Clear the box first so a quick second tap can't add the same reply twice.
    setCommentInputs(prev => ({ ...prev, [entry.id]: '' }));
    const comments = Array.isArray(entry.comments) ? entry.comments : [];
    const nextComments = [
      ...comments,
      {
        id: crypto.randomUUID(),
        authorUid: user.uid,
        authorName: profile.displayName,
        text,
        createdAt: Date.now()
      }
    ];
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', entry.id), {
      comments: nextComments
    });
    setCommentInputs(prev => ({ ...prev, [entry.id]: '' }));
  };

  // Timeline posts live in public_diaries, so the author and their friends see them.
  // One post per tap: the box clears right away and a second tap while it's
  // still sending is ignored (that second tap used to post it twice).
  const postingRef = useRef(false);
  // Post asks where it goes first (عام / أصدقاء / أنا بس), then publishes there.
  const askWhereToPost = (e) => {
    e.preventDefault();
    if (!user || postingRef.current) return;
    // Goal on but no goal written: post it as a normal entry instead of doing nothing.
    const isGoal = postMode === 'goal' && !!postGoalTitle.trim();
    if (!isGoal && !postText.trim() && !postMedia.length && !diaryArtwork && !diaryPhoto) {
      if (postMode === 'goal') showToast(t.goalNeedTitle);
      return;
    }
    setAudienceSheetOpen(true);
  };
  const publishPost = async (audience) => {
    setAudienceSheetOpen(false);
    if (!user || postingRef.current) return;
    const isGoal = postMode === 'goal' && !!postGoalTitle.trim();
    if (!isGoal && !postText.trim() && !postMedia.length && !diaryArtwork && !diaryPhoto) return;
    const onlyMe = audience === 'private';
    if (onlyMe && isGoal) { showToast(t.goalNotPrivate); return; }
    if (audience === 'public' && !(isGoal ? GOAL_PUBLIC_ENABLED : DIARY_PUBLIC_ENABLED)) return;
    if (onlyMe && postMedia.length) { showToast(t.mediaNotPrivate); return; }
    setPostAudience(audience);
    if (!onlyMe && hasOffensiveWords(`${postText} ${isGoal ? postGoalTitle : ''}`)) { showToast(t.offensiveBlocked); return; }
    postingRef.current = true;
    const draft = { text: postText, goal: postGoalTitle, mode: postMode, media: postMedia, artwork: diaryArtwork, photo: diaryPhoto };
    if (onlyMe) {
      // Only me: saved in your own private هواجس, which nobody else can read.
      setPostText('');
      setDiaryArtwork('');
      setDiaryPhoto('');
      try {
        await setDoc(doc(collection(db, 'artifacts', appId, 'users', user.uid, 'private_diaries')), {
          authorUid: user.uid,
          title: '',
          body: draft.text.trim(),
          privacy: 'private',
          artwork: draft.artwork || '',
          photo: draft.photo || '',
          createdAt: Date.now()
        });
        showToast(lang === 'ar' ? 'انحفظ لك بس 🔒' : 'Saved just for you 🔒');
      } catch (err) {
        console.error(err);
        setPostText(draft.text);
        setDiaryArtwork(draft.artwork);
        setDiaryPhoto(draft.photo);
        showToast(lang === 'ar' ? 'ما انحفظ، حاول مرة ثانية' : 'Could not save, try again');
      } finally {
        postingRef.current = false;
      }
      return;
    }
    const postRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries'));
    setPostText('');
    setPostGoalTitle('');
    setPostMode('post');
    setDiaryArtwork('');
    setDiaryPhoto('');
    try {
      let media = [];
      if (draft.media.length) {
        setPostUploadPct(0);
        try {
          media = await uploadMedia(draft.media, appId, setPostUploadPct);
        } catch (upErr) {
          const notReady = /not set up|503/i.test(String(upErr?.message || ''));
          throw Object.assign(new Error(notReady ? t.mediaNotReady : t.mediaFailed), { shown: true });
        }
      }
      // The post's id is made once here, so a retry can only rewrite the same post.
      await setDoc(postRef, {
        kind: isGoal ? 'goal' : 'post',
        authorUid: user.uid,
        authorName: profile.displayName,
        authorAvatar: profile.avatar || '',
        authorCode: profile.friendCode || '',
        audience,
        body: draft.text.trim(),
        ...(isGoal ? { goalTitle: draft.goal.trim(), goalProgress: 0 } : {}),
        ...(media.length ? { media } : {}),
        ...(draft.artwork ? { artwork: draft.artwork } : {}),
        ...(draft.photo ? { photo: draft.photo } : {}),
        likes: [],
        comments: [],
        createdAt: Date.now()
      });
      if (isGoal) {
        const now = Date.now();
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', postRef.id, 'members', user.uid), {
          uid: user.uid, name: profile.displayName || '', progress: 0, deadline: '', streak: 0, lastDay: '', joinedAt: now, updatedAt: now
        }).catch((e2) => console.error('Goal member error:', e2));
        await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'goals'), {
          title: draft.goal.trim(), category: 'Personal Growth', progress: 0, deadline: '', workTime: '',
          communityId: postRef.id, communityAuthor: user.uid, createdAt: now
        }).catch((e2) => console.error('Goal link error:', e2));
      }
      draft.media.forEach(m => m.preview && URL.revokeObjectURL(m.preview));
      setPostMedia(prev => (prev === draft.media ? [] : prev));
    } catch (err) {
      console.error(err);
      // Put the text back so nothing is lost.
      setPostText(draft.text);
      setPostGoalTitle(draft.goal);
      setPostMode(draft.mode);
      setDiaryArtwork(draft.artwork);
      setDiaryPhoto(draft.photo);
      showToast(err?.shown ? err.message : (lang === 'ar' ? 'ما انتشرت، حاول مرة ثانية' : 'Could not post, try again'));
    } finally {
      postingRef.current = false;
      setPostUploadPct(null);
    }
  };

  const handlePickPostMedia = async (e) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files?.length) return;
    const { items, error } = await prepareMedia(files, postMedia);
    if (items.length) setPostMedia(prev => [...prev, ...items].slice(0, MAX_PHOTOS));
    const msg = { tooMany: t.mediaTooMany, videoTooLong: t.mediaVideoTooLong, videoTooBig: t.mediaVideoTooBig, mix: t.mediaMix, badFile: t.mediaBadFile }[error];
    if (msg) showToast(msg);
  };

  const removePostMedia = (idx) => {
    setPostMedia(prev => {
      const gone = prev[idx];
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return prev.filter((_, i) => i !== idx);
    });
  };

  // Photos in a grid (tap to open), or one video with controls.
  const renderPostMedia = (media, compact = false) => {
    if (!Array.isArray(media) || !media.length) return null;
    const video = media.find(m => m.type === 'video');
    if (video) {
      return (
        <video
          src={`${video.url}#t=0.1`}
          controls
          playsInline
          preload="metadata"
          className={`mt-2 w-full rounded-2xl bg-black ${compact ? 'max-h-56' : 'max-h-[28rem]'}`}
        />
      );
    }
    const photos = media.filter(m => m.type === 'image').slice(0, MAX_PHOTOS);
    const one = photos.length === 1;
    return (
      <div className={`mt-2 grid gap-1 rounded-2xl overflow-hidden ${one ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {photos.map((m, i) => (
          <button
            key={m.url}
            type="button"
            onClick={(ev) => { ev.stopPropagation(); setMediaViewer(m.url); }}
            className={`block w-full overflow-hidden ${photos.length === 3 && i === 0 ? 'row-span-2' : ''}`}
          >
            <img
              src={m.url}
              alt=""
              loading="lazy"
              className={`w-full object-cover ${one ? (compact ? 'max-h-56' : 'max-h-[28rem]') : (photos.length === 3 && i === 0 ? 'h-full min-h-40' : 'h-40')}`}
            />
          </button>
        ))}
      </div>
    );
  };

  const updateGoalPostProgress = async (entry, value) => {
    if (!user || entry.authorUid !== user.uid) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', entry.id), {
      goalProgress: Number(value)
    });
  };

  const blockedUidSet = useMemo(() => new Set(blockedUsers.map(b => b.uid || b.id)), [blockedUsers]);
  const visiblePost = (p) => !blockedUidSet.has(p.authorUid) && !hiddenPostIds.includes(p.id);
  const feedPosts = useMemo(() => {
    let list;
    if (feedFilter === 'mine') {
      list = publicDiaries.filter(p => p.authorUid === user?.uid);
    } else if (feedFilter === 'friends') {
      list = publicDiaries; // my posts + my friends' posts (public or friends-only)
      if (!DIARY_PUBLIC_ENABLED && GOAL_PUBLIC_ENABLED) {
        // With no public tab, public goals from everyone show here so people can join them.
        const seen = new Set(list.map(p => p.id));
        list = [...list, ...everyonePosts.filter(p => p.kind === 'goal' && !seen.has(p.id))];
      }
    } else {
      list = everyonePosts;
    }
    return list
      .filter(visiblePost)
      .map(p => Array.isArray(p.comments) ? { ...p, comments: p.comments.filter(c => !blockedUidSet.has(c.authorUid)) } : p)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [feedFilter, publicDiaries, everyonePosts, blockedUidSet, hiddenPostIds, user]);

  // ==========================================================================
  // SAFETY: REPORT, BLOCK, REMOVE FRIEND
  // ==========================================================================
  const removeFriendLinks = async (otherUid) => {
    const me = user.uid;
    await Promise.all([
      deleteDoc(doc(db, 'artifacts', appId, 'users', me, 'friends', otherUid)),
      deleteDoc(doc(db, 'artifacts', appId, 'users', otherUid, 'friends', me)),
      deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'friend_requests', `${me}_${otherUid}`)),
      deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'friend_requests', `${otherUid}_${me}`)),
    ].map(p => p.catch(err => console.error(err))));
  };

  const handleRemoveFriend = async (person) => {
    if (!user || !person?.uid) return;
    if (!window.confirm(t.removeFriendConfirm)) return;
    await removeFriendLinks(person.uid);
    if (selectedChatFriend?.uid === person.uid) setSelectedChatFriend(null);
    setChatMenuOpen(false);
    showToast(t.removedDone);
  };

  const handleBlockUser = async (person) => {
    if (!user || !person?.uid || person.uid === user.uid) return;
    if (!window.confirm(t.blockConfirm)) return;
    await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'blocked', person.uid), {
      uid: person.uid,
      displayName: person.displayName || person.authorName || '',
      createdAt: Date.now()
    });
    await removeFriendLinks(person.uid);
    if (selectedChatFriend?.uid === person.uid) setSelectedChatFriend(null);
    setChatMenuOpen(false);
    setPostMenuId(null);
    showToast(t.blockedDone);
  };

  const handleUnblockUser = async (uid) => {
    if (!user) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'blocked', uid));
  };

  const submitReport = async ({ targetUid, postId = '', snippet = '', media = [] }) => {
    if (!user) return false;
    const reason = window.prompt(t.reportReasonPrompt, '');
    if (reason === null) return false; // cancelled
    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'reports'), {
      reporterUid: user.uid,
      targetUid,
      postId,
      reason: reason.trim().slice(0, 500),
      snippet: String(snippet || '').slice(0, 500),
      ...(Array.isArray(media) && media.length ? { media: media.slice(0, MAX_PHOTOS).map(m => ({ type: m.type, url: m.url })) } : {}),
      status: 'open',
      createdAt: Date.now()
    });
    return true;
  };

  const handleReportPost = async (entry) => {
    setPostMenuId(null);
    const sent = await submitReport({ targetUid: entry.authorUid, postId: entry.id, snippet: entry.body || entry.goalTitle || entry.title || (entry.media?.length ? t.mediaLabel : ''), media: entry.media });
    if (!sent) return;
    await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'hidden_posts', entry.id), { createdAt: Date.now() });
    showToast(t.reportThanks);
  };

  const handleReportUser = async (person) => {
    setChatMenuOpen(false);
    const sent = await submitReport({ targetUid: person.uid, snippet: `user:${person.displayName || ''}` });
    if (sent) showToast(t.reportThanks);
  };

  // ---- Founder setup: the account with username "Rahaf" claims the founder role once ----
  const canClaimFounder = !isFounder && user && !user.isAnonymous && (profile.friendCode || '').toLowerCase() === 'rahaf';
  const handleClaimFounder = async () => {
    if (!canClaimFounder) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'admins', user.uid), { uid: user.uid, createdAt: Date.now() });
      batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'config', 'founder'), { uid: user.uid, createdAt: Date.now() });
      await batch.commit();
      showToast(lang === 'ar' ? 'تفعّلت لوحة المؤسِّسة' : 'Founder panel is on');
    } catch (err) {
      console.error(err);
      showToast(lang === 'ar' ? 'ما تفعّلت. تأكدي إن قواعد Firebase الجديدة منشورة.' : 'Could not turn it on. Check the new Firebase rules are published.');
    }
  };

  // ---- Legacy heir ----
  const handleSaveHeir = async () => {
    if (!user || !heirPickUid) return;
    const heir = friends.find(f => f.uid === heirPickUid);
    if (!heir) return;
    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'legacy', user.uid), {
      ownerUid: user.uid,
      ownerName: profile.displayName || '',
      heirUid: heir.uid,
      heirName: heir.displayName || '',
      scope: heirScope === 'all' ? 'all' : 'posts',
      status: 'active',
      updatedAt: Date.now()
    });
    showToast(t.heirSaved);
  };

  const handleRemoveHeir = async () => {
    if (!user) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'legacy', user.uid));
    setHeirPickUid('');
  };

  const handleRequestLegacy = async (legacy) => {
    if (!window.confirm(t.heirRequestConfirm)) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'legacy', legacy.id), {
      status: 'requested',
      requestedAt: Date.now()
    });
    showToast(t.heirRequested);
  };

  const founderDecideLegacy = async (legacy, confirm) => {
    if (!isFounder) return;
    if (confirm && !window.confirm(t.legacyConfirmAsk)) return;
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'legacy', legacy.id);
    if (confirm) {
      const batch = writeBatch(db);
      batch.update(ref, { status: 'memorialized', decidedAt: Date.now() });
      batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'memorial', legacy.ownerUid), { uid: legacy.ownerUid, by: user.uid, createdAt: Date.now() });
      await batch.commit();
    } else {
      await updateDoc(ref, { status: 'active', decidedAt: Date.now() });
    }
  };

  const openLegacyViewer = async (legacy) => {
    const owner = legacy.ownerUid;
    const read = async (q) => (await getDocs(q).catch(() => null))?.docs.map(d => ({ id: d.id, ...d.data() })) || [];
    const posts = await read(query(collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries'), where('authorUid', '==', owner)));
    const goalsOf = await read(collection(db, 'artifacts', appId, 'users', owner, 'goals'));
    const diaries = legacy.scope === 'all' ? await read(collection(db, 'artifacts', appId, 'users', owner, 'private_diaries')) : [];
    const byDate = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
    setLegacyViewer({ owner: legacy.ownerName, posts: posts.sort(byDate), goals: goalsOf, diaries: diaries.sort(byDate) });
  };

  // ---- Customer support ----
  const handleSendSupport = async (e) => {
    e.preventDefault();
    const text = supportText.trim();
    if (!text || !user) return;
    const now = Date.now();
    const open = myTickets.find(tk => tk.status === 'open');
    try {
      if (open) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'support_tickets', open.id), {
          messages: [...(open.messages || []), { from: 'user', text: text.slice(0, 2000), at: now }],
          updatedAt: now
        });
      } else {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'support_tickets'), {
          fromUid: user.uid,
          fromName: profile.displayName || '',
          fromCode: profile.friendCode || '',
          status: 'open',
          messages: [{ from: 'user', text: text.slice(0, 2000), at: now }],
          createdAt: now,
          updatedAt: now
        });
      }
      setSupportText('');
      showToast(t.supportSent);
    } catch (err) {
      console.error(err);
      showToast(lang === 'ar' ? 'ما انرسلت، حاول مرة ثانية' : 'Not sent, try again');
    }
  };

  const founderReplySupport = async (ticket) => {
    const text = (ticketReplies[ticket.id] || '').trim();
    if (!text || !isFounder) return;
    const now = Date.now();
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'support_tickets', ticket.id), {
      messages: [...(ticket.messages || []), { from: 'support', text: text.slice(0, 2000), at: now }],
      updatedAt: now
    });
    setTicketReplies(prev => ({ ...prev, [ticket.id]: '' }));
  };

  const founderCloseTicket = async (ticket) => {
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'support_tickets', ticket.id), { status: 'closed', updatedAt: Date.now() });
  };

  // ---- Founder moderation (allowed by firestore.rules only for founders) ----
  const founderDeletePost = async (entry) => {
    if (!isFounder) return;
    if (!window.confirm(lang === 'ar' ? 'حذف اليومية؟' : 'Delete this entry?')) return;
    setPostMenuId(null);
    await deletePostMedia(entry, appId);
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', entry.id));
  };

  const founderDeleteComment = async (entry, commentId) => {
    if (!isFounder) return;
    if (!window.confirm(lang === 'ar' ? 'حذف التعليق؟' : 'Delete this comment?')) return;
    const comments = (Array.isArray(entry.comments) ? entry.comments : []).filter(c => c.id !== commentId);
    // entry.comments here may be filtered for blocked people, so re-read the stored list.
    const fresh = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', entry.id)).catch(() => null);
    const stored = fresh?.exists() && Array.isArray(fresh.data().comments) ? fresh.data().comments : comments;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', entry.id), {
      comments: stored.filter(c => c.id !== commentId)
    });
  };

  const founderCloseReport = async (report) => {
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'reports', report.id), { status: 'closed', closedAt: Date.now() });
  };

  const founderSuspendAccount = async (targetUid, report = null) => {
    if (!isFounder || !targetUid || targetUid === user?.uid) return;
    if (!window.confirm(t.suspendConfirm)) return;
    try {
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'banned', targetUid), {
        uid: targetUid,
        by: user.uid,
        createdAt: Date.now()
      });
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', targetUid)).catch(console.error);
      const posts = await getDocs(query(
        collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries'),
        where('authorUid', '==', targetUid)
      ));
      await Promise.all(posts.docs.map(async d => {
        await deletePostMedia({ id: d.id, ...d.data() }, appId);
        await deleteDoc(d.ref).catch(console.error);
      }));
      if (report) await founderCloseReport(report);
      showToast(lang === 'ar' ? 'انوقف الحساب' : 'Account suspended');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Error');
    }
  };

  const deletePost = async (entry) => {
    if (!user || entry.authorUid !== user.uid) return;
    if (!window.confirm(lang === 'ar' ? 'حذف اليومية؟' : 'Delete this entry?')) return;
    await deletePostMedia(entry, appId);
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', entry.id));
  };

  // ==========================================================================
  // AI THERAPIST, LIFE COACH & JOURNAL ANALYZER
  // ==========================================================================
  const handleSendAiMessage = async (e) => {
    e.preventDefault();
    if (!aiInput.trim() || !user || aiLoading) return;
    const userText = aiInput.trim();
    setAiInput('');
    setAiLoading(true);
    if (CRISIS_WORDS.test(userText)) setSanadCrisis(true);

    try {
      await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'ai_therapist_chat'), {
        role: 'user',
        text: userText,
        createdAt: Date.now()
      });

      const recentHistory = aiMessages
        .slice(-8)
        .map(m => `${m.role === 'user' ? 'User' : 'سند'}: ${m.text}`)
        .join('\n');

      const recentMoods = privateDiaries.slice(0, 3).map(d => `${d.mood}: ${d.title}`).join('; ');
      const activeGoalsText = goals.map(g => `${g.title} (${g.progress}%)`).join(', ');

      const fullPrompt = `User Context:
- Name: ${profile.displayName}
- Active Goals: ${activeGoalsText || 'None listed yet'}
- Recent Diary Moods: ${recentMoods || 'None yet'}

Recent Conversation:
${recentHistory}

User's New Message:
${userText}`;

      const reply = await callGeminiAPI({
        prompt: fullPrompt,
        systemInstruction: EVIDENCE_BASED_SYSTEM_PROMPT,
        temperature: 0.72
      });

      await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'ai_therapist_chat'), {
        role: 'assistant',
        text: reply,
        createdAt: Date.now()
      });
    } catch (err) {
      showToast(err?.final ? err.message : (lang === 'ar' ? 'سند مشغول الحين، جرّب مرة ثانية' : 'سند is busy, please try again'));
    } finally {
      setAiLoading(false);
    }
  };

  const handleDeepLifeAnalysis = async () => {
    if (!user || analyzingLife) return;
    setAnalyzingLife(true);
    try {
      const allDiaries = [...privateDiaries, ...publicDiaries.filter(d => d.authorUid === user.uid)].slice(0, 8);
      const diarySummary = allDiaries
        .map(d => `[Mood: ${d.mood}] ${d.title}: ${d.body}`)
        .join('\n---\n');
      const tasksSummary = tasks.map(t => `${t.completed ? '[Done]' : '[Pending]'} ${t.title} (${t.priority})`).join(', ');
      const goalsSummary = goals.map(g => `${g.title}: ${g.progress}%`).join(', ');

      const analysisPrompt = `Write a warm, friendly reflection on the past days for ${profile.displayName}, like a caring friend, not a therapist. Do not diagnose or use clinical or psychological terms.
Analyze the following real data from their Life OS:

1. RECENT DIARY ENTRIES & MOODS:
${diarySummary || 'No diary entries written yet.'}

2. CURRENT TASKS & PRODUCTIVITY:
${tasksSummary || 'No tasks logged yet.'}

3. LIFE GOALS:
${goalsSummary || 'No goals set yet.'}

Write to them like a caring friend who read their journal, in the same language as their entries, in a few short warm paragraphs of plain text (no Markdown, no asterisks, no headings, no lists). Gently reflect the feelings and patterns you notice, name the strengths you see in them, and end with two or three small, kind suggestions for this week woven into the sentences.`;

      const report = await callGeminiAPI({
        prompt: analysisPrompt,
        systemInstruction: EVIDENCE_BASED_SYSTEM_PROMPT,
        temperature: 0.65
      });
      setAiAnalysisReport(report);
    } catch (err) {
      showToast(err?.final ? err.message : (lang === 'ar' ? 'ما قدرت أكمل التحليل الحين' : 'Could not complete the analysis right now'));
    } finally {
      setAnalyzingLife(false);
    }
  };

  // ==========================================================================
  // SOCIAL, FRIENDS, SHARED GOALS & DIRECT MESSAGES
  // ==========================================================================
  const handleSendFriendRequest = async (e) => {
    e.preventDefault();
    const code = friendSearchCode.trim().toUpperCase().replace(/^@/, '');
    if (!code || !user) return;
    if (code === (profile.friendCode || '').toUpperCase()) {
      showToast(lang === 'ar' ? 'هذا كودك الشخصي!' : "That's your own Friend Code!");
      return;
    }

    let found = null;
    try { found = await findUserByCode(code); } catch (err) { console.error(err); }
    if (!found) {
      showToast(lang === 'ar' ? 'لم يتم العثور على مستخدم بهذا الكود' : 'No user found with that Friend Code');
      return;
    }
    const sent = await sendFriendRequestTo(found);
    if (sent) setFriendSearchCode('');
  };

  // Sends a friend request to an account from the public directory.
  const sendFriendRequestTo = async (found) => {
    if (!user || !found?.uid || found.uid === user.uid) return false;
    if (blockedUidSet.has(found.uid)) return false;
    try {
      if (friends.some(f => f.uid === found.uid)) {
        showToast(lang === 'ar' ? 'أنتما أصدقاء بالفعل!' : 'You are already friends!');
        return;
      }
      // Deterministic id (<from>_<to>) lets firestore.rules confirm an accepted
      // request exists before anyone is added to a friends list.
      const reqRef = doc(db, 'artifacts', appId, 'public', 'data', 'friend_requests', `${user.uid}_${found.uid}`);
      const existing = await getDoc(reqRef).catch(() => null);
      if (existing?.exists()) {
        showToast(lang === 'ar' ? 'لقد أرسلت طلب صداقة لهذا المستخدم مسبقاً' : 'You already sent this user a friend request');
        return;
      }
      await setDoc(reqRef, {
        fromUid: user.uid,
        fromName: profile.displayName,
        fromAvatar: profile.avatar,
        fromCode: profile.friendCode,
        toUid: found.uid,
        toName: found.displayName,
        status: 'pending',
        createdAt: Date.now()
      });
      showToast(lang === 'ar' ? `تم إرسال طلب الصداقة إلى ${found.displayName}!` : `Friend request sent to ${found.displayName}!`);
      return true;
    } catch (err) {
      showToast('Error sending friend request');
      return false;
    }
  };

  const handleAcceptFriendRequest = async (req) => {
    if (!user) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'friend_requests', req.id), {
      status: 'accepted'
    });
    await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'friends', req.fromUid), {
      uid: req.fromUid,
      displayName: req.fromName,
      avatar: req.fromAvatar || '',
      friendCode: req.fromCode || ''
    });
    await setDoc(doc(db, 'artifacts', appId, 'users', req.fromUid, 'friends', user.uid), {
      uid: user.uid,
      displayName: profile.displayName,
      avatar: profile.avatar || '',
      friendCode: profile.friendCode
    });
    showToast(`You and ${req.fromName} are now friends!`);
  };

  const handleCreateSharedGoal = async (e) => {
    e.preventDefault();
    if (!sharedGoalTitle.trim() || !sharedGoalFriendUid || !user) return;
    const friend = friends.find(f => f.uid === sharedGoalFriendUid);
    if (!friend) return;

    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'shared_goals'), {
      title: sharedGoalTitle.trim(),
      ownerUid: user.uid,
      ownerName: profile.displayName,
      ownerProgress: 10,
      partnerUid: friend.uid,
      partnerName: friend.displayName,
      partnerProgress: 10,
      createdAt: Date.now()
    });
    setSharedGoalTitle('');
    showToast('Shared Goal created!');
  };

  const updateSharedGoalProgress = async (sg, newVal) => {
    if (!user) return;
    const isOwner = sg.ownerUid === user.uid;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'shared_goals', sg.id), {
      [isOwner ? 'ownerProgress' : 'partnerProgress']: Number(newVal)
    });
  };

  // Asks the server to send a push alert to the friend's phones (best effort).
  const notifyNewMessage = async (toUid, payload) => {
    try {
      if (!navigator.onLine || !auth.currentUser) return;
      const idToken = await auth.currentUser.getIdToken();
      const preview = payload.kind === 'text' ? String(payload.text || '').slice(0, 120)
        : payload.kind === 'sticker' ? t.stickerLabel
        : payload.kind === 'image' ? t.attachImageShort
        : payload.kind === 'audio' ? t.voiceNoteShort
        : payload.kind === 'video' ? t.attachVideoShort
        : payload.kind === 'gif' ? 'GIF'
        : t.attachFileShort;
      await fetch(apiUrl('/api/notify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ appId, toUid, fromName: profile.displayName, fromCode: profile.friendCode || '', preview })
      });
    } catch (err) {
      console.warn('[lore] push notify skipped', err);
    }
  };

  // Sends a chat message: text, a sticker, or a GIF.
  const sendDm = async (payload) => {
    if (!selectedChatFriend || !user) return;
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'direct_messages'), {
        senderUid: user.uid,
        senderName: profile.displayName,
        receiverUid: selectedChatFriend.uid,
        kind: 'text',
        text: '',
        ...payload,
        createdAt: Date.now()
      });
      notifyNewMessage(selectedChatFriend.uid, payload);
    } catch (err) {
      console.error(err);
      showToast(lang === 'ar' ? 'ما انرسلت الرسالة، حاول مرة ثانية' : 'Message not sent, try again');
    }
  };

  const handleSendDirectMessage = async (e) => {
    e.preventDefault();
    if (!dmInput.trim()) return;
    const text = dmInput.trim();
    setDmInput('');
    await sendDm({ kind: 'text', text });
  };

  // Attachments are stored inside the message (Firestore documents max out near 1 MB).
  const MAX_ATTACH = 750 * 1024;
  const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
  const tooBigToast = () => showToast(lang === 'ar'
    ? 'الملف كبير (الحد حاليًا 750KB)'
    : 'File too big (current limit 750KB)');

  const handleDmAttachment = async (e, type) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setDmPanel(null);
    if (!file) return;
    try {
      if (type === 'image') {
        const dataUrl = file.type === 'image/gif'
          ? (file.size > MAX_ATTACH ? null : await readAsDataUrl(file))
          : await compressImageFile(file, 1280, 0.78);
        if (!dataUrl) return tooBigToast();
        await sendDm({ kind: file.type === 'image/gif' ? 'gif' : 'image', [file.type === 'image/gif' ? 'gifUrl' : 'imageUrl']: dataUrl });
      } else {
        if (file.size > MAX_ATTACH) return tooBigToast();
        const dataUrl = await readAsDataUrl(file);
        if (type === 'video') await sendDm({ kind: 'video', videoUrl: dataUrl });
        else await sendDm({ kind: 'file', fileUrl: dataUrl, fileName: file.name, fileSize: file.size });
      }
    } catch (err) {
      console.error(err);
      showToast(lang === 'ar' ? 'ما انرسل، حاول مرة ثانية' : 'Could not send, try again');
    }
  };

  // Voice notes (MediaRecorder; Safari records mp4/aac, others webm/opus).
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recRef = useRef({ rec: null, chunks: [], timer: null, cancel: false, start: 0 });
  const startVoiceNote = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';
      const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
      const st = recRef.current;
      st.rec = rec; st.chunks = []; st.cancel = false; st.start = Date.now();
      rec.ondataavailable = (ev) => { if (ev.data.size) st.chunks.push(ev.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(tr => tr.stop());
        clearInterval(st.timer);
        setRecording(false);
        if (st.cancel) return;
        const blob = new Blob(st.chunks, { type: rec.mimeType || mime || 'audio/mp4' });
        if (blob.size > MAX_ATTACH) return tooBigToast();
        const dataUrl = await readAsDataUrl(blob);
        await sendDm({ kind: 'audio', audioUrl: dataUrl, duration: Math.round((Date.now() - st.start) / 1000) });
      };
      rec.start();
      setRecSeconds(0);
      setRecording(true);
      st.timer = setInterval(() => setRecSeconds(Math.round((Date.now() - st.start) / 1000)), 500);
    } catch (err) {
      console.error(err);
      showToast(lang === 'ar' ? 'لازم تسمح للتطبيق يستخدم المايك' : 'Microphone permission is needed');
    }
  };
  const stopVoiceNote = (send) => {
    const st = recRef.current;
    if (!st.rec) return;
    st.cancel = !send;
    if (st.rec.state !== 'inactive') st.rec.stop();
  };

  // GIF from the phone: sent as-is (keeps the animation). Firestore docs max out near 1 MB.
  const handleGifUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 700 * 1024) {
      showToast(lang === 'ar' ? 'الـGIF كبير (الحد 700KB)' : 'GIF too big, pick one under 700KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      await sendDm({ kind: 'gif', gifUrl: reader.result });
      setDmPanel(null);
    };
    reader.readAsDataURL(file);
  };

  // GIF from a link (Giphy / Tenor / any direct https image link).
  const handleGifLink = async (e) => {
    e.preventDefault();
    const url = gifLinkInput.trim();
    if (!/^https:\/\/\S+$/i.test(url)) {
      showToast(lang === 'ar' ? 'الرابط لازم يبدأ بـ https' : 'Paste a link starting with https');
      return;
    }
    await sendDm({ kind: 'gif', gifUrl: url });
    setGifLinkInput('');
    setDmPanel(null);
  };

  // ==========================================================================
  // COMPUTED ANALYTICS
  // ==========================================================================
  const financeStats = useMemo(() => {
    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
    const expense = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
    const balance = income - expense;
    const budgetPct = profile.monthlyBudget > 0 ? Math.min(100, Math.round((expense / profile.monthlyBudget) * 100)) : 0;
    return { income, expense, balance, budgetPct };
  }, [transactions, profile.monthlyBudget]);

  const completedTasksCount = tasks.filter(t => t.completed).length;

  const activeChatMessages = useMemo(() => {
    if (!selectedChatFriend || !user) return [];
    const clearedAt = clearedChats[selectedChatFriend.uid] || 0;
    return directMessages.filter(
      m =>
        m.kind !== 'read' &&
        (m.createdAt || 0) > clearedAt &&
        ((m.senderUid === user.uid && m.receiverUid === selectedChatFriend.uid) ||
        (m.senderUid === selectedChatFriend.uid && m.receiverUid === user.uid))
    );
  }, [directMessages, selectedChatFriend, user, clearedChats]);

  // Delete a chat for me: hides every message so far (the friend keeps their copy).
  const unsendMessage = async (msg) => {
    setMsgActionId(null);
    if (!user || msg?.senderUid !== user.uid) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'direct_messages', msg.id));
      showToast(t.unsent);
    } catch (err) {
      console.error('Unsend error:', err);
      showToast(lang === 'ar' ? 'ما قدرت أتراجع عن الرسالة، جربي مرة ثانية' : "Couldn't unsend, try again");
    }
  };
  const holdToAct = (msg) => {
    const start = () => {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = setTimeout(() => setMsgActionId(msg.id), 450);
    };
    const cancel = () => clearTimeout(holdTimerRef.current);
    return {
      onTouchStart: start, onTouchEnd: cancel, onTouchMove: cancel, onTouchCancel: cancel,
      onMouseDown: start, onMouseUp: cancel, onMouseLeave: cancel,
      onContextMenu: (e) => { e.preventDefault(); setMsgActionId(msg.id); },
      style: { WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }
    };
  };

  // Friends show with the name and photo they use now (the friends list keeps
  // whatever name they had when you became friends, e.g. "Lore Explorer").
  const liveFriends = useMemo(() => {
    const dir = new Map(userDirectory.map(d => [d.id, d]));
    return friends.map(f => {
      const d = dir.get(f.uid);
      return d ? { ...f, displayName: d.displayName || f.displayName, avatar: d.avatar || f.avatar, friendCode: d.friendCode || f.friendCode } : f;
    });
  }, [friends, userDirectory]);

  // Unread messages per friend: their messages after my last read marker
  // (and after I deleted the chat, if I did).
  const unreadByFriend = useMemo(() => {
    if (!user) return {};
    const myRead = {};
    for (const msg of directMessages) {
      if (msg.kind === 'read' && msg.senderUid === user.uid) myRead[msg.receiverUid] = Math.max(myRead[msg.receiverUid] || 0, msg.readUpTo || 0);
    }
    const out = {};
    for (const msg of directMessages) {
      if (msg.kind === 'read' || msg.receiverUid !== user.uid) continue;
      const from = msg.senderUid;
      const seen = Math.max(myRead[from] || 0, clearedChats[from] || 0);
      if ((msg.createdAt || 0) > seen) out[from] = (out[from] || 0) + 1;
    }
    if (activeTab === 'messages' && selectedChatFriend) delete out[selectedChatFriend.uid];
    return out;
  }, [directMessages, clearedChats, user, activeTab, selectedChatFriend]);
  const totalUnread = Object.entries(unreadByFriend)
    .filter(([uid]) => friends.some(f => f.uid === uid))
    .reduce((n, [, c]) => n + c, 0);

  // The friend's own photo in the open chat, so it's clear whose messages are whose.
  const chatFriendAvatar = selectedChatFriend
    ? (userDirectory.find(d => d.id === selectedChatFriend.uid)?.avatar || selectedChatFriend.avatar || '')
    : '';

  const handleDeleteChat = async (friend) => {
    if (!user || !friend?.uid) return;
    setChatMenuOpen(false);
    if (!window.confirm(t.deleteChatConfirm)) return;
    await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'cleared_chats', friend.uid), { clearedAt: Date.now() });
    showToast(t.chatDeleted);
  };

  // Read receipts: each side posts a small "read" marker (kind: 'read', readUpTo)
  // when it opens the chat. Markers are never shown as messages.
  const readUpTo = (fromUid, toUid) => {
    let tmax = 0;
    for (const m of directMessages) {
      if (m.kind === 'read' && m.senderUid === fromUid && m.receiverUid === toUid) tmax = Math.max(tmax, m.readUpTo || 0);
    }
    return tmax;
  };
  const friendReadUpTo = selectedChatFriend && user ? readUpTo(selectedChatFriend.uid, user.uid) : 0;
  const myReadUpTo = selectedChatFriend && user ? readUpTo(user.uid, selectedChatFriend.uid) : 0;
  const lastReadSentRef = useRef(0);
  useEffect(() => {
    if (!user || !selectedChatFriend || activeTab !== 'messages') return;
    const incoming = activeChatMessages.filter(m => m.senderUid === selectedChatFriend.uid);
    const last = incoming[incoming.length - 1];
    if (!last?.createdAt || last.createdAt <= myReadUpTo || last.createdAt <= lastReadSentRef.current) return;
    lastReadSentRef.current = last.createdAt;
    addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'direct_messages'), {
      senderUid: user.uid,
      receiverUid: selectedChatFriend.uid,
      kind: 'read',
      readUpTo: last.createdAt,
      createdAt: Date.now()
    }).catch(console.error);
  }, [activeChatMessages, myReadUpTo, selectedChatFriend, user, activeTab]);

  // Latest message with each friend, for the inbox preview.
  const lastDmByFriend = useMemo(() => {
    const map = {};
    if (!user) return map;
    for (const m of directMessages) {
      if (m.kind === 'read') continue;
      const other = m.senderUid === user.uid ? m.receiverUid : m.senderUid;
      if ((m.createdAt || 0) <= (clearedChats[other] || 0)) continue;
      if (!map[other] || (m.createdAt || 0) >= (map[other].createdAt || 0)) map[other] = m;
    }
    return map;
  }, [directMessages, user, clearedChats]);

  // Keep the open chat scrolled to the newest message.
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'end' });
  }, [activeChatMessages.length, selectedChatFriend]);

  // Keep my friend count on my public card, so others see the number but never the list.
  useEffect(() => {
    if (!user || !friendsLoadedRef.current) return;
    const mine = userDirectory.find(d => d.id === user.uid);
    if (!mine || mine.friendsCount === friends.length) return;
    setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', user.uid), { friendsCount: friends.length }, { merge: true }).catch(() => {});
  }, [user, friends.length, userDirectory]);

  // While a profile page is open, the feed behind it stays still.
  useEffect(() => {
    if (!profileView) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [!!profileView]);

  // Leaving the chats tab for هواجيس closes the add-friends panel.
  useEffect(() => {
    if (activeTab === 'timeline') setDmShowAdd(false);
  }, [activeTab]);

  // Verification: verified accounts vouch for their friends. A verified account keeps
  // the list of its friends' uids on its own directory card (verifiedFriends); everyone
  // who reads the directory then shows the blue check for those friends too.
  const verifiedCodeSet = useMemo(() => {
    const set = new Set(VERIFIED_USERNAMES);
    const byId = new Map(userDirectory.map(d => [d.id, d]));
    for (const d of userDirectory) {
      if (!VERIFIED_USERNAMES.includes(String(d.friendCode || '').toUpperCase())) continue;
      for (const fid of d.verifiedFriends || []) {
        const fc = byId.get(fid)?.friendCode;
        if (fc) set.add(String(fc).toUpperCase());
      }
    }
    return set;
  }, [userDirectory]);
  // eslint-disable-next-line no-shadow
  const isVerifiedCode = (code) => !!code && verifiedCodeSet.has(String(code).toUpperCase());

  useEffect(() => {
    if (!user || !friendsLoadedRef.current) return;
    if (!VERIFIED_USERNAMES.includes(String(profile.friendCode || '').toUpperCase())) return;
    const ids = [...new Set(friends.map(f => f.uid || f.id).filter(Boolean))].sort();
    const mine = userDirectory.find(d => d.id === user.uid);
    const current = [...(mine?.verifiedFriends || [])].sort();
    if (JSON.stringify(ids) === JSON.stringify(current)) return;
    setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_directory', user.uid), { verifiedFriends: ids }, { merge: true })
      .catch(console.error);
  }, [friends, profile.friendCode, user, userDirectory]);

  const openUserProfile = async (uid, entry) => {
    if (!uid) return;
    setPostMenuId(null);
    needDirUids([uid]);
    const card = userDirectory.find(d => d.id === uid) || {};
    const base = {
      uid,
      displayName: card.displayName || entry?.authorName || '',
      avatar: card.avatar || entry?.authorAvatar || '',
      bio: card.bio || '',
      friendCode: card.friendCode || entry?.authorCode || '',
      friendsCount: typeof card.friendsCount === 'number' ? card.friendsCount : null,
      cover: card.cover || '',
      coverEffect: card.coverEffect || 'none',
      sleeping: !!card.sleeping,
      posts: [],
      loading: true
    };
    setProfileView(base);
    if (blockedUidSet.has(uid)) { setProfileView({ ...base, loading: false }); return; }
    try {
      const snap = await getDocs(query(
        collection(db, 'artifacts', appId, 'public', 'data', 'public_diaries'),
        where('authorUid', '==', uid),
        where('audience', '==', 'public')
      ));
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(p => !hiddenPostIds.includes(p.id))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setProfileView(v => (v && v.uid === uid ? { ...v, posts: all, postCount: all.length, shown: 20, loading: false } : v));
    } catch (err) {
      console.error('Profile posts error:', err);
      setProfileView(v => (v && v.uid === uid ? { ...v, loading: false } : v));
    }
  };

  const renderDmAvatar = (f, size) => (
    f?.avatar ? (
      <img src={f.avatar} alt="" className="rounded-full object-cover shrink-0" style={{ width: size, height: size }} />
    ) : (
      <div
        className="rounded-full flex items-center justify-center font-bold text-white shrink-0"
        style={{
          width: size, height: size, fontSize: Math.round(size * 0.4),
          background: 'linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #fff))'
        }}
      >
        {(f?.displayName || '?').charAt(0).toUpperCase()}
      </div>
    )
  );

  // Date/time labels for direct messages (follow the app language).
  const dmLocale = lang === 'ar' ? 'ar-u-ca-gregory' : 'en';
  const formatDmTime = (ts) =>
    new Date(ts).toLocaleTimeString(dmLocale, { hour: 'numeric', minute: '2-digit' });
  const formatDmListTime = (ts) => {
    const d = new Date(ts);
    return d.toDateString() === new Date().toDateString()
      ? formatDmTime(ts)
      : d.toLocaleDateString(dmLocale, { day: 'numeric', month: 'short' });
  };
  const formatDmDay = (ts) => {
    const d = new Date(ts);
    const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diffDays = Math.round((startOf(new Date()) - startOf(d)) / 86400000);
    const full = d.toLocaleDateString(dmLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (diffDays === 0 || diffDays === 1) {
      const word = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar' : 'en', { numeric: 'auto' }).format(-diffDays, 'day');
      return `${word.charAt(0).toLocaleUpperCase() + word.slice(1)} · ${full}`;
    }
    return full;
  };

  // ==========================================================================
  // NAVIGATION ITEMS
  // ==========================================================================
  const navItems = [
    { id: 'dashboard', label: t.navDashboard, icon: Sparkles },
    { id: 'timeline', label: t.timelineTitle, icon: PlusSquare },
    { id: 'messages', label: t.navMessages, icon: MessageCircle },
    { id: 'therapist', label: t.navTherapist, icon: HeartHandshake },
    { id: 'profile', label: t.navSettings, icon: SettingsIcon }
  ];

  if (!authReady) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: 'radial-gradient(120% 90% at 85% 0%, #d9bfd6, #e9dbe7 62%)', color: '#1c1c1e' }}
      >
        <div className="flex flex-col items-center gap-3">
          <Sparkles className="w-10 h-10 animate-spin" style={{ color: '#8e5f8a' }} />
          <p className="lore-script text-3xl" style={{ color: '#8e5f8a' }}>Lore</p>
        </div>
      </div>
    );
  }

  if (isMemorial && user && !user.isAnonymous) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6 text-center"
        style={{ background: 'radial-gradient(120% 90% at 85% 0%, #d9bfd6, #e9dbe7 62%)', color: '#1c1c1e' }}
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <div className="max-w-sm space-y-3">
          <p className="lore-script text-4xl" style={{ color: '#8e5f8a' }}>Lore</p>
          <h1 className="text-lg font-bold">{t.memorialTitle}</h1>
          <p className="text-sm opacity-80">{t.memorialBody}</p>
          <button onClick={handleSignOut} className="px-5 py-2.5 rounded-full text-sm font-bold text-white" style={{ backgroundColor: '#8e5f8a' }}>
            {t.signOut}
          </button>
        </div>
      </div>
    );
  }

  if (isSuspended && user && !user.isAnonymous) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6 text-center"
        style={{ background: 'radial-gradient(120% 90% at 85% 0%, #d9bfd6, #e9dbe7 62%)', color: '#1c1c1e' }}
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <div className="max-w-sm space-y-3">
          <p className="lore-script text-4xl" style={{ color: '#8e5f8a' }}>Lore</p>
          <h1 className="text-lg font-bold">{t.suspendedTitle}</h1>
          <p className="text-sm opacity-80">{t.suspendedBody}</p>
          <button onClick={handleSignOut} className="px-5 py-2.5 rounded-full text-sm font-bold text-white" style={{ backgroundColor: '#8e5f8a' }}>
            {t.signOut}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      style={{
        '--accent': accentColor,
        '--rim': currentTheme.border,
        backgroundColor: currentTheme.bg,
        backgroundImage: currentTheme.glass
          ? `radial-gradient(120% 90% at 85% 0%, color-mix(in srgb, ${accentColor} 30%, ${currentTheme.bg}), ${currentTheme.bg} 62%)`
          : undefined,
        backgroundAttachment: 'fixed',
        color: currentTheme.text
      }}
      className={`${currentTheme.glass ? 'lore-glass' : ''} ${currentTheme.mode === 'dark' ? 'lore-dark' : ''} min-h-screen flex flex-col md:flex-row transition-colors duration-300 font-sans selection:bg-indigo-500 selection:text-white`}
    >
      {currentTheme.glass && (
        <div className="lore-blobs" aria-hidden="true"><i /><i /></div>
      )}

      {/* Toast Notification */}
      {!isOnline && !inConversation && (
        <div
          className="lore-offline fixed inset-x-0 z-40 flex justify-center pointer-events-none px-4"
          role="status"
        >
          <div
            className="flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-medium shadow-lg border backdrop-blur-md"
            style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border, color: currentTheme.text }}
          >
            <WifiOff className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <span>{t.offlineNotice}</span>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          className={`lore-toast fixed top-4 ${isRTL ? 'left-4' : 'right-4'} z-50 px-4 py-2.5 rounded-2xl shadow-2xl text-sm font-medium text-white flex items-center gap-2 animate-bounce`}
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Sparkles className="w-4 h-4" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* DESKTOP & IPAD LANDSCAPE SIDEBAR                                     */}
      {/* ==================================================================== */}
      <aside
        className={`hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 ${isRTL ? 'md:right-0 border-l' : 'md:left-0 border-r'} p-4 justify-between z-30`}
        style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
      >
        <div>
          {/* Brand Logo */}
          <div className="flex items-center justify-between px-2 py-3 mb-6">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-bold text-xl shadow-lg"
                style={{ background: 'linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #fff))' }}
              >
                L
              </div>
              <div>
                <h1 className="lore-script text-2xl tracking-tight">Lore</h1>
                <p className="text-xs" style={{ color: currentTheme.muted }}>{t.tagline}</p>
              </div>
            </div>
            <button
              onClick={handleToggleLanguage}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all hover:opacity-80"
              style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: 'var(--accent)' }}
              title="Switch Language / تغيير اللغة"
            >
              {lang === 'ar' ? 'EN' : 'عربي'}
            </button>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1.5">
            {navItems.map(item => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? '#ffffff' : currentTheme.text
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {item.id === 'social' && friendRequests.length > 0 && (
                    <span className={`${isRTL ? 'mr-auto' : 'ml-auto'} text-xs bg-rose-500 text-white px-2 py-0.5 rounded-full`}>
                      {friendRequests.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Card & Theme Button */}
        <div className="space-y-3 pt-4 border-t" style={{ borderColor: currentTheme.border }}>
          <button
            onClick={() => setThemeDrawerOpen(!themeDrawerOpen)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium border transition-all"
            style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border }}
          >
            <span className="flex items-center gap-2">
              <Palette className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <span>{t.themeAndColors}</span>
            </span>
            <Sliders className="w-3.5 h-3.5" style={{ color: currentTheme.muted }} />
          </button>

          <div
            onClick={() => setActiveTab('profile')}
            className="flex items-center gap-3 p-2.5 rounded-2xl cursor-pointer transition-all hover:opacity-90"
            style={{ backgroundColor: currentTheme.surface2 }}
          >
            {profile.avatar ? (
              <img src={profile.avatar} alt="Avatar" className="w-9 h-9 rounded-full object-cover" />
            ) : (
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-sm"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {profile.displayName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate">{profile.displayName}{isVerifiedCode(profile.friendCode) && <VerifiedBadge size={13} />}</p>
              <p className="text-[11px] font-mono truncate" style={{ color: 'var(--accent)' }}>
                @{profile.friendCode}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* ==================================================================== */}
      {/* MOBILE & IPAD PORTRAIT TOP BAR & BOTTOM NAVIGATION                   */}
      {/* ==================================================================== */}
      <header
        className={`lore-top-bar md:hidden ${inConversation || activeTab === 'therapist' ? 'hidden' : ''} sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b backdrop-blur-md`}
        style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-bold"
            style={{ background: 'linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #fff))' }}
          >
            L
          </div>
          <span className="lore-script text-2xl">Lore</span>
        </div>
      </header>

      <nav
        ref={bottomNavRef}
        className={`lore-bottom-nav md:hidden ${inConversation ? 'hidden' : ''} fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t backdrop-blur-md`}
        style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
      >
        {[
          { id: 'dashboard', icon: HomeIcon, label: t.navDashboard },
          { id: 'create', icon: PlusSquare, label: '+' },
          { id: 'messages', icon: Send, label: t.navMessages },
          { id: 'therapist', icon: HeartHandshake, label: t.navTherapist },
          { id: 'profile', icon: null, label: t.navSettings }
        ].map(item => {
          const Icon = item.icon;
          const active = activeTab === item.id || (item.id === 'create' && activeTab === 'timeline');
          const go = () => {
            if (item.id === 'create') {
              setActiveTab('timeline');
              setDmShowAdd(false);
            } else if (item.id === 'messages') {
              setActiveTab('messages');
              setSelectedChatFriend(null);
            } else {
              setActiveTab(item.id);
            }
          };
          return (
            <button key={item.id} onClick={go} aria-label={item.label} className="relative flex-1 flex items-center justify-center py-3">
              {item.id === 'messages' && (friendRequests.length + totalUnread) > 0 && (
                <span className="absolute top-1.5 left-1/2 ms-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {friendRequests.length + totalUnread}
                </span>
              )}
              {item.id === 'profile' ? (
                <span
                  className="rounded-full p-[2px]"
                  style={{ boxShadow: active ? `0 0 0 2px ${currentTheme.text}` : 'none' }}
                >
                  {profile.avatar ? (
                    <img src={profile.avatar} alt="" className="w-7 h-7 rounded-full object-cover" />
                  ) : (
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold"
                      style={{ background: 'linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #fff))' }}
                    >
                      {(profile.displayName || 'L').charAt(0).toUpperCase()}
                    </span>
                  )}
                </span>
              ) : (
                <Icon
                  className={`w-7 h-7 ${item.id === 'messages' && isRTL ? '-scale-x-100' : ''}`}
                  strokeWidth={active ? 2.5 : 1.7}
                  style={{ color: active ? currentTheme.text : currentTheme.muted }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* ==================================================================== */}
      {/* LIVE THEME & COLOR CUSTOMIZER DRAWER                                 */}
      {/* ==================================================================== */}
      {/* Goal community: members, their own progress and deadlines, and comments */}
      <AnimatePresence>
      {goalComm && (() => {
        const post = goalComm.post;
        const myLinked = myGoalFor(goalComm.postId);
        const isAuthor = post?.authorUid === user?.uid;
        const joined = !!myLinked || goalMembers.some(mb => mb.uid === user?.uid);
        const dirOf = (uid) => userDirectory.find(d => d.id === uid) || {};
        const members = [...goalMembers].sort((a, b) => (b.progress || 0) - (a.progress || 0));
        const card = { backgroundColor: currentTheme.surface, borderColor: currentTheme.border };
        return (
          <m.div
            key="goal-community"
            initial={{ x: isRTL ? '-100%' : '100%' }} animate={{ x: 0 }} exit={{ x: isRTL ? '-100%' : '100%' }}
            transition={{ type: 'spring', damping: 34, stiffness: 330 }}
            className="fixed inset-0 z-[125] overflow-y-auto overscroll-contain"
            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
          >
            <div
              className="sticky top-0 z-10 flex items-center gap-3 px-3 pb-2 border-b backdrop-blur-md"
              style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top, 0px))', backgroundColor: `color-mix(in srgb, ${currentTheme.bg} 88%, transparent)`, borderColor: currentTheme.border }}
            >
              <button type="button" onClick={() => setGoalComm(null)} className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: currentTheme.surface2 }} aria-label="back">
                <ChevronRight className={`w-5 h-5 ${isRTL ? '' : 'rotate-180'}`} />
              </button>
              <div className="min-w-0">
                <p className="font-bold truncate leading-tight">{t.goalCommunity}</p>
                <p className="text-xs" style={{ color: currentTheme.muted }}>{t.goalMembers(members.length)}</p>
              </div>
            </div>

            <div className="max-w-xl mx-auto px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] space-y-5">
              {goalComm.missing ? (
                <p className="text-sm text-center py-10" style={{ color: currentTheme.muted }}>{lang === 'ar' ? 'هالهدف ما عاد موجود.' : 'This goal is no longer here.'}</p>
              ) : (
                <>
                  {/* The goal */}
                  <div className="p-5 rounded-3xl border text-center" style={{ ...card, backgroundImage: 'linear-gradient(160deg, color-mix(in srgb, var(--accent) 16%, transparent), transparent 70%)' }}>
                    <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center" style={{ backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)' }}>
                      <Target className="w-6 h-6" style={{ color: 'var(--accent)' }} />
                    </div>
                    <p dir="auto" className="text-xl font-extrabold mt-3">{post?.goalTitle || '…'}</p>
                    {post && (
                      <button type="button" onClick={() => { setGoalComm(null); openUserProfile(post.authorUid, post); }} className="inline-flex items-center gap-1.5 mt-2 text-xs font-semibold" style={{ color: currentTheme.muted }}>
                        {renderDmAvatar({ avatar: dirOf(post.authorUid).avatar || post.authorAvatar, displayName: post.authorName }, 20)}
                        <span>{post.authorName}</span>
                      </button>
                    )}
                    <div className="flex justify-center -space-x-2 rtl:space-x-reverse mt-3">
                      {members.slice(0, 6).map(mb => (
                        <span key={mb.uid} className="rounded-full p-0.5" style={{ backgroundColor: currentTheme.bg }}>
                          {renderDmAvatar({ avatar: dirOf(mb.uid).avatar, displayName: mb.name }, 30)}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs mt-1.5" style={{ color: currentTheme.muted }}>{t.goalMembers(members.length)}</p>
                    {post && !joined && !isAuthor && (GOAL_PUBLIC_ENABLED || post.audience !== 'public') && (
                      <button type="button" onClick={() => { setGoalJoinDeadline(''); setGoalJoinFor(post); }} className="mt-4 w-full py-3 rounded-2xl text-sm font-bold text-white flex items-center justify-center gap-1.5" style={{ backgroundColor: 'var(--accent)' }}>
                        <Plus className="w-4 h-4" />{t.goalJoin}
                      </button>
                    )}
                  </div>

                  {/* My progress */}
                  {myLinked && (() => {
                    const n = myLinked.deadline ? daysUntil(myLinked.deadline) : null;
                    const done = (myLinked.progress || 0) >= 100;
                    return (
                      <div>
                        <p className="text-xs font-bold px-1 mb-2" style={{ color: currentTheme.muted }}>{t.goalMyProgress}</p>
                        <div className="p-4 rounded-3xl border" style={card}>
                          <div className="flex items-center gap-4">
                            <GoalRing value={myLinked.progress} size={84} stroke={9} />
                            <div className="flex-1 min-w-0 space-y-1">
                              {myLinked.deadline
                                ? <p className="text-sm font-bold" style={{ color: n < 0 && !done ? '#f43f5e' : 'var(--accent)' }}>{done ? '✓' : t.daysLeft(n)}</p>
                                : <p className="text-sm" style={{ color: currentTheme.muted }}>{t.goalNoDeadline}</p>}
                              {(Number(myLinked.streak) || 0) > 0 && <p className="text-xs">🔥 {t.goalStreak(Number(myLinked.streak))}</p>}
                              <label className="flex items-center gap-1.5 text-xs" style={{ color: currentTheme.muted }}>
                                <Clock className="w-3.5 h-3.5" />
                                <input type="date" value={myLinked.deadline || ''} onChange={(e) => setGoalDeadlineFor(myLinked, e.target.value)} className="bg-transparent outline-none" style={{ color: currentTheme.text }} aria-label={t.goalDeadline} />
                              </label>
                            </div>
                          </div>
                          <div className="flex gap-2 mt-3">
                            <m.button type="button" whileTap={{ scale: 0.95 }} disabled={done} onClick={() => logGoalStep(myLinked, 10)} className="flex-1 py-3 rounded-2xl text-sm font-bold text-white disabled:opacity-50" style={{ backgroundColor: 'var(--accent)' }}>
                              {done ? '✓' : t.goalStep}
                            </m.button>
                            <button type="button" onClick={() => logGoalStep(myLinked, -10)} disabled={(myLinked.progress || 0) <= 0} className="w-12 rounded-2xl text-lg font-bold border disabled:opacity-40" style={{ borderColor: currentTheme.border }} aria-label="undo">−</button>
                          </div>
                          <p className="text-[11px] mt-2 text-center" style={{ color: currentTheme.muted }}>{t.goalStepHint}</p>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Members */}
                  <div>
                    <p className="text-xs font-bold px-1 mb-2" style={{ color: currentTheme.muted }}>{t.goalMembers(members.length)}</p>
                    <div className="rounded-3xl border overflow-hidden" style={card}>
                      {members.map((mb, i) => {
                        const n = mb.deadline ? daysUntil(mb.deadline) : null;
                        const pct = Math.max(0, Math.min(100, mb.progress || 0));
                        return (
                          <button
                            key={mb.uid}
                            type="button"
                            onClick={() => { setGoalComm(null); openUserProfile(mb.uid, { authorName: mb.name }); }}
                            className="w-full flex items-center gap-3 px-4 py-3 text-start"
                            style={{ borderTop: i ? `1px solid ${currentTheme.border}` : 'none' }}
                          >
                            {renderDmAvatar({ avatar: dirOf(mb.uid).avatar, displayName: mb.name }, 40)}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span dir="auto" className="text-sm font-bold truncate">{dirOf(mb.uid).displayName || mb.name}</span>
                                <span className="text-xs font-extrabold" style={{ color: 'var(--accent)' }}>{pct >= 100 ? '✓' : `${pct}%`}</span>
                              </div>
                              <div className="h-1.5 rounded-full mt-1.5 overflow-hidden" style={{ backgroundColor: currentTheme.border }}>
                                <m.div className="h-full rounded-full" style={{ backgroundColor: 'var(--accent)' }} initial={false} animate={{ width: `${pct}%` }} transition={{ type: 'spring', damping: 24, stiffness: 140 }} />
                              </div>
                              <div className="flex items-center gap-3 mt-1 text-[11px]" style={{ color: currentTheme.muted }}>
                                {mb.deadline && <span>{pct >= 100 ? '✓' : t.daysLeft(n)}</span>}
                                {(Number(mb.streak) || 0) > 0 && <span>🔥 {Number(mb.streak)}</span>}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Comments */}
                  <div>
                    <p className="text-xs font-bold px-1 mb-2" style={{ color: currentTheme.muted }}>{t.goalComments}</p>
                    {(joined || isAuthor) ? (
                      <form onSubmit={sendGoalComment} className="flex items-center gap-2 p-2 rounded-2xl border mb-3" style={card}>
                        <input
                          type="text"
                          dir="auto"
                          value={goalCommentText}
                          onChange={(e) => setGoalCommentText(e.target.value)}
                          placeholder={t.goalCommentPlaceholder}
                          maxLength={500}
                          className="flex-1 min-w-0 bg-transparent outline-none px-2 text-[15px]"
                          style={{ color: currentTheme.text }}
                        />
                        <button type="submit" disabled={!goalCommentText.trim()} className="w-9 h-9 rounded-full flex items-center justify-center text-white disabled:opacity-40" style={{ backgroundColor: 'var(--accent)' }} aria-label="send">
                          <Send className={`w-4 h-4 ${isRTL ? 'rotate-180' : ''}`} />
                        </button>
                      </form>
                    ) : (
                      <p className="text-xs px-1 mb-3" style={{ color: currentTheme.muted }}>{t.goalJoinToComment}</p>
                    )}
                    {goalUpdates.length === 0 ? (
                      <p className="text-sm text-center py-6" style={{ color: currentTheme.muted }}>{t.goalNoComments}</p>
                    ) : (
                      <div className="space-y-2.5">
                        {goalUpdates.filter(c => !blockedUidSet.has(c.uid)).map(c => (
                          <div key={c.id} className="flex gap-2.5">
                            <button type="button" onClick={() => { setGoalComm(null); openUserProfile(c.uid, { authorName: c.name }); }} className="self-start shrink-0">
                              {renderDmAvatar({ avatar: dirOf(c.uid).avatar, displayName: c.name }, 32)}
                            </button>
                            <div className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl" style={{ backgroundColor: currentTheme.surface2 }}>
                              <div className="flex items-center gap-2">
                                <span dir="auto" className="text-xs font-bold truncate flex-1 min-w-0">{dirOf(c.uid).displayName || c.name}</span>
                                <span className="text-[10px] shrink-0" style={{ color: currentTheme.muted }}>{c.createdAt ? formatDmListTime(c.createdAt) : ''}</span>
                                {(c.uid === user?.uid || isAuthor || isFounder) && (
                                  <button type="button" onClick={() => deleteGoalComment(c)} className="p-0.5 opacity-60" aria-label="delete"><Trash2 className="w-3 h-3" /></button>
                                )}
                              </div>
                              <p dir="auto" className="text-sm mt-0.5 whitespace-pre-wrap break-words">{c.text}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </m.div>
        );
      })()}
      </AnimatePresence>

      {/* Join a goal: pick your own deadline */}
      <AnimatePresence>
      {goalJoinFor && (
        <m.div
          key="goal-join"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/45"
          onClick={() => setGoalJoinFor(null)}
        >
          <m.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 340 }}
            className="w-full sm:max-w-sm p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] rounded-t-3xl sm:rounded-3xl space-y-4"
            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              <p dir="auto" className="font-bold truncate">{goalJoinFor.goalTitle}</p>
            </div>
            <label className="block">
              <span className="text-xs font-bold block mb-1.5" style={{ color: currentTheme.muted }}>{t.goalPickDeadline}</span>
              <input type="date" value={goalJoinDeadline} onChange={(e) => setGoalJoinDeadline(e.target.value)} className="w-full px-4 py-3 rounded-2xl border outline-none" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border, color: currentTheme.text }} />
            </label>
            <button type="button" onClick={() => joinGoal(goalJoinFor, goalJoinDeadline)} className="w-full py-3 rounded-2xl text-sm font-bold text-white" style={{ backgroundColor: 'var(--accent)' }}>
              {t.goalJoinBtn}
            </button>
            <button type="button" onClick={() => setGoalJoinFor(null)} className="w-full py-1 text-sm font-semibold" style={{ color: currentTheme.muted }}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
          </m.div>
        </m.div>
      )}
      </AnimatePresence>

      {/* Share one of my goals */}
      <AnimatePresence>
      {goalShareFor && (
        <m.div
          key="goal-share"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/45"
          onClick={() => setGoalShareFor(null)}
        >
          <m.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 340 }}
            className="w-full sm:max-w-sm p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] rounded-t-3xl sm:rounded-3xl space-y-2"
            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
            onClick={(ev) => ev.stopPropagation()}
          >
            <p className="text-base font-bold text-center pb-1">{t.goalShareTitle}</p>
            {goalShareFor.fresh && (
              <p dir="auto" className="text-xs text-center pb-1" style={{ color: currentTheme.muted }}>{t.goalShareHint}</p>
            )}
            {[{ id: 'public', icon: Globe, label: t.audiencePublic }, { id: 'friends', icon: Users, label: t.audienceFriends }].filter(opt => GOAL_PUBLIC_ENABLED || opt.id !== 'public').map(opt => {
              const AIcon = opt.icon;
              return (
                <button key={opt.id} type="button" onClick={() => shareGoal(goalShareFor, opt.id)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl text-[15px] font-bold" style={{ backgroundColor: currentTheme.surface2 }}>
                  <AIcon className="w-5 h-5" style={{ color: 'var(--accent)' }} /><span>{opt.label}</span>
                </button>
              );
            })}
            {goalShareFor.fresh ? (
              <button type="button" onClick={() => setGoalShareFor(null)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl text-[15px] font-bold" style={{ backgroundColor: currentTheme.surface2 }}>
                <Lock className="w-5 h-5" style={{ color: 'var(--accent)' }} /><span>{t.goalKeepPrivate}</span>
              </button>
            ) : (
              <button type="button" onClick={() => setGoalShareFor(null)} className="w-full py-2.5 text-sm font-semibold" style={{ color: currentTheme.muted }}>
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
            )}
          </m.div>
        </m.div>
      )}
      </AnimatePresence>

      {/* Someone's profile: a full page like the big apps. Friend count is a number only. */}
      <AnimatePresence>
      {profileView && (() => {
        const pv = profileView;
        const isMe = pv.uid === user?.uid;
        const friendObj = friends.find(f => (f.uid || f.id) === pv.uid);
        const blocked = blockedUidSet.has(pv.uid);
        const postCount = typeof pv.postCount === 'number' ? pv.postCount : pv.posts.length;
        const statCell = (num, label) => (
          <div className="flex-1 text-center">
            <p className="text-lg font-extrabold leading-tight">{num}</p>
            <p className="text-xs" style={{ color: currentTheme.muted }}>{label}</p>
          </div>
        );
        return (
          <m.div
            key="profile-page"
            initial={{ x: isRTL ? '-100%' : '100%' }} animate={{ x: 0 }} exit={{ x: isRTL ? '-100%' : '100%' }}
            transition={{ type: 'spring', damping: 34, stiffness: 330 }}
            className="lore-profile-page fixed inset-0 z-[120] overflow-y-auto overscroll-contain"
            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
          >
            {/* Live effect over the whole profile: rain, snow, sea, sheep */}
            <ProfileFx effect={pv.coverEffect} sleeping={pv.sleeping} full />
            {/* Header */}
            <div
              className="sticky top-0 z-10 flex items-center gap-3 px-3 pb-2 border-b backdrop-blur-md"
              style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top, 0px))', backgroundColor: `color-mix(in srgb, ${currentTheme.bg} 88%, transparent)`, borderColor: currentTheme.border }}
            >
              <button type="button" onClick={() => setProfileView(null)} className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: currentTheme.surface2 }} aria-label="back">
                <ChevronRight className={`w-5 h-5 ${isRTL ? '' : 'rotate-180'}`} />
              </button>
              <div className="min-w-0">
                <p dir="auto" className="font-bold truncate leading-tight">{pv.displayName}{isVerifiedCode(pv.friendCode) && <VerifiedBadge size={15} />}</p>
                {!pv.loading && <p className="text-xs" style={{ color: currentTheme.muted }}>{postCount} {t.profilePostsLabel}</p>}
              </div>
            </div>

            <div className="relative z-[1] max-w-xl mx-auto pb-[calc(2rem+env(safe-area-inset-bottom))]">
              {/* Cover + avatar */}
              <ProfileCover cover={pv.cover} effect={pv.coverEffect} sleeping={pv.sleeping} height={170} />
              <div className="px-4 relative z-[2]">
                <div className="flex items-end justify-between -mt-12">
                  <div className="rounded-full p-1 shadow-md" style={{ backgroundColor: currentTheme.bg }}>
                    {renderDmAvatar({ avatar: pv.avatar, displayName: pv.displayName }, 92)}
                  </div>
                </div>
                <p dir="auto" className="text-xl font-extrabold mt-2">{pv.displayName}{isVerifiedCode(pv.friendCode) && <VerifiedBadge size={20} />}</p>
                {pv.bio && <p dir="auto" className="text-[15px] mt-1 whitespace-pre-wrap break-words">{pv.bio}</p>}

                {/* Stats */}
                <div className="flex mt-4 py-3 rounded-2xl border" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                  {statCell(pv.loading ? '–' : postCount, t.profilePostsLabel)}
                  <div className="w-px" style={{ backgroundColor: currentTheme.border }} />
                  {statCell(typeof pv.friendsCount === 'number' ? pv.friendsCount : '–', t.profileFriendsLabel)}
                </div>

                {/* Actions */}
                <div className="flex gap-2 mt-3">
                  {isMe ? (
                    <button type="button" onClick={() => { setProfileView(null); setActiveTab('profile'); }} className="flex-1 py-2.5 rounded-xl text-sm font-bold border" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                      {t.profileEdit}
                    </button>
                  ) : blocked ? null : (
                    <>
                      {friendObj ? (
                        <span className="flex-1 py-2.5 rounded-xl text-sm font-bold border flex items-center justify-center gap-1.5" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                          <Check className="w-4 h-4" style={{ color: 'var(--accent)' }} />{t.profileIsFriend}
                        </span>
                      ) : (
                        <m.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => sendFriendRequestTo({ uid: pv.uid, displayName: pv.displayName })}
                          className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-1.5"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          <UserPlus className="w-4 h-4" />{t.profileAddFriend}
                        </m.button>
                      )}
                      {friendObj && (
                        <button
                          type="button"
                          onClick={() => { setProfileView(null); setActiveTab('messages'); setSelectedChatFriend(friendObj); }}
                          className="flex-1 py-2.5 rounded-xl text-sm font-bold border flex items-center justify-center gap-1.5"
                          style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
                        >
                          <MessageCircle className="w-4 h-4" />{t.profileMessage}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Public posts */}
              <div className="px-4 mt-6">
                <p className="text-sm font-bold mb-2 flex items-center gap-1.5">
                  <Globe className="w-4 h-4" style={{ color: 'var(--accent)' }} />{t.profilePublicPosts}
                </p>
                {pv.loading ? (
                  <div className="space-y-2">
                    {[0, 1].map(i => <div key={i} className="h-20 rounded-3xl animate-pulse" style={{ backgroundColor: currentTheme.surface2 }} />)}
                  </div>
                ) : pv.posts.length === 0 ? (
                  <div className="rounded-3xl border py-10 px-6 flex flex-col items-center text-center gap-2" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                    <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ backgroundColor: currentTheme.surface2 }}>
                      <PenTool className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                    </div>
                    <p className="font-bold text-sm">{t.profileNoPosts}</p>
                    <p className="text-xs" style={{ color: currentTheme.muted }}>{t.profileNoPostsHint}</p>
                  </div>
                ) : (
                  <div className="rounded-3xl border overflow-hidden" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                    {pv.posts.slice(0, pv.shown || 20).map((p, i) => {
                      const likeN = Array.isArray(p.likes) ? p.likes.length : 0;
                      const commentN = Array.isArray(p.comments) ? p.comments.length : 0;
                      return (
                        <div key={p.id} className="px-4 py-3.5 flex gap-3" style={{ borderTop: i ? `1px solid ${currentTheme.border}` : 'none' }}>
                          {renderDmAvatar({ avatar: pv.avatar, displayName: pv.displayName }, 40)}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 text-sm">
                              <span dir="auto" className="font-bold truncate">{pv.displayName}{isVerifiedCode(pv.friendCode) && <VerifiedBadge size={15} />}</span>
                              <span className="text-xs shrink-0" style={{ color: currentTheme.muted }}>· {p.createdAt ? formatDmListTime(p.createdAt) : ''}</span>
                              <Globe className="w-3 h-3 shrink-0" style={{ color: currentTheme.muted }} />
                            </div>
                            {p.kind === 'goal' ? (
                              <div className="mt-2 p-3 rounded-2xl border" style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border }}>
                                <div className="flex items-center justify-between gap-2">
                                  <span dir="auto" className="flex items-center gap-1.5 text-sm font-bold min-w-0">
                                    <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                                    <span className="truncate">{p.goalTitle}</span>
                                  </span>
                                  <span className="text-xs font-bold" style={{ color: 'var(--accent)' }}>{p.goalProgress || 0}%</span>
                                </div>
                                <div className="h-2 rounded-full mt-2 overflow-hidden" style={{ backgroundColor: currentTheme.border }}>
                                  <div className="h-full rounded-full" style={{ width: `${p.goalProgress || 0}%`, backgroundColor: 'var(--accent)' }} />
                                </div>
                              </div>
                            ) : (p.kind !== 'post' && p.title) ? (
                              <p dir="auto" className="font-semibold text-sm mt-0.5">{p.title}</p>
                            ) : null}
                            {p.body && <p dir="auto" className="text-[15px] leading-relaxed mt-0.5 whitespace-pre-wrap break-words">{p.body}</p>}
                            {renderPostMedia(p.media)}
                            {p.photo && <img src={p.photo} alt="" className="mt-2 rounded-2xl max-h-80 w-full object-cover border" style={{ borderColor: currentTheme.border }} />}
                            {p.artwork && <img src={p.artwork} alt="" className="mt-2 rounded-2xl max-h-80 w-full object-contain border bg-white" style={{ borderColor: currentTheme.border }} />}
                            <div className="flex items-center gap-6 mt-2.5 text-xs" style={{ color: currentTheme.muted }}>
                              <span className="flex items-center gap-1.5"><MessageCircle className="w-[17px] h-[17px]" />{commentN || ''}</span>
                              <span className="flex items-center gap-1.5"><Heart className="w-[17px] h-[17px]" />{likeN || ''}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {!pv.loading && pv.posts.length > (pv.shown || 20) && (
                  <button
                    type="button"
                    onClick={() => setProfileView(v => (v ? { ...v, shown: (v.shown || 20) + 20 } : v))}
                    className="w-full mt-3 py-3 rounded-2xl text-sm font-bold border"
                    style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border, color: 'var(--accent)' }}
                  >
                    {t.showMore || (lang === 'ar' ? 'عرض المزيد' : 'Show more')}
                  </button>
                )}
              </div>
            </div>
          </m.div>
        );
      })()}
      </AnimatePresence>
      <AnimatePresence>
      {themeDrawerOpen && (
        <m.div
          key="theme-sheet"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/45"
          onClick={() => setThemeDrawerOpen(false)}
        >
          <m.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 330 }}
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5"
            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Palette className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                <span>{t.appearanceStudio}</span>
              </h3>
              <button onClick={() => setThemeDrawerOpen(false)} className="w-9 h-9 rounded-full flex items-center justify-center" style={{ backgroundColor: currentTheme.surface2 }} aria-label="close">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <p className="text-xs font-bold mb-2 px-1" style={{ color: currentTheme.muted }}>{t.aestheticThemes}</p>
              <div className="grid grid-cols-2 gap-2.5">
                {Object.entries(THEMES).map(([key, th]) => {
                  const on = themeKey === key;
                  return (
                    <button
                      key={key}
                      onClick={() => handleUpdateTheme(key, th.defaultAccent)}
                      className="relative rounded-2xl border overflow-hidden text-start transition-all"
                      style={{ backgroundColor: th.bg, color: th.text, borderColor: on ? accentColor : th.border, borderWidth: on ? 2 : 1 }}
                    >
                      <div className="px-3 pt-3 pb-2 space-y-1.5">
                        <div className="h-2 w-3/4 rounded-full" style={{ backgroundColor: th.text, opacity: 0.18 }} />
                        <div className="h-2 w-1/2 rounded-full" style={{ backgroundColor: th.defaultAccent }} />
                      </div>
                      <div className="flex items-center justify-between px-3 pb-3">
                        <span className="font-bold text-sm">{lang === 'ar' ? th.nameAr : th.name}</span>
                        {on && (
                          <span className="w-5 h-5 rounded-full flex items-center justify-center text-white" style={{ backgroundColor: accentColor }}>
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold mb-2 px-1" style={{ color: currentTheme.muted }}>{t.customAccentColor}</p>
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-2xl border" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                {['#818cf8', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#a855f7', '#f43f5e'].map(c => (
                  <button
                    key={c}
                    onClick={() => handleUpdateTheme(themeKey, c)}
                    aria-label={c}
                    className="w-9 h-9 rounded-full flex items-center justify-center transition-transform active:scale-90"
                    style={{ backgroundColor: c, boxShadow: accentColor.toLowerCase() === c ? `0 0 0 2px ${currentTheme.bg}, 0 0 0 4px ${c}` : 'none' }}
                  >
                    {accentColor.toLowerCase() === c && <Check className="w-4 h-4 text-white" />}
                  </button>
                ))}
                <label className="relative w-9 h-9 rounded-full overflow-hidden cursor-pointer border-2 border-dashed flex items-center justify-center" style={{ borderColor: currentTheme.muted }} aria-label={lang === 'ar' ? 'لون آخر' : 'Other colour'}>
                  <Plus className="w-4 h-4" style={{ color: currentTheme.muted }} />
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => handleUpdateTheme(themeKey, e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <button
              onClick={() => setThemeDrawerOpen(false)}
              className="w-full py-3 rounded-2xl font-bold text-white text-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {t.done}
            </button>
          </m.div>
        </m.div>
      )}
      </AnimatePresence>

      {/* ==================================================================== */}
      {/* AUTHENTICATION MODAL (SIGN UP / LOGIN / GOOGLE)                      */}
      {/* ==================================================================== */}
      {/* First run: a new account picks its theme before the app opens */}
      {!needsAccount && user && profile.themeChosen === false && (
        <div
          className="fixed inset-0 z-[85] overflow-y-auto"
          style={{ backgroundColor: currentTheme.bg, paddingTop: 'calc(1.25rem + env(safe-area-inset-top, 0px))', paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="max-w-md mx-auto px-5 space-y-4">
            <div className="text-center space-y-1 pt-4">
              <p className="lore-script text-4xl" style={{ color: 'var(--accent)' }}>Lore</p>
              <h2 className="text-xl font-bold" style={{ color: currentTheme.text }}>{t.pickThemeTitle}</h2>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {Object.entries(THEMES).map(([key, th]) => (
                <button
                  key={key}
                  onClick={() => handleUpdateTheme(key, th.defaultAccent)}
                  className="flex items-center justify-between p-4 rounded-2xl border text-start transition-all"
                  style={{
                    backgroundColor: th.bg,
                    color: th.text,
                    borderColor: themeKey === key ? th.defaultAccent : th.border,
                    borderWidth: themeKey === key ? '2px' : '1px'
                  }}
                >
                  <span className="font-semibold text-sm">{lang === 'ar' ? th.nameAr : th.name}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full" style={{ backgroundColor: th.surface, border: `1px solid ${th.border}` }} />
                    <span className="w-5 h-5 rounded-full" style={{ backgroundColor: th.defaultAccent }} />
                    {themeKey === key && <Check className="w-4 h-4" style={{ color: th.defaultAccent }} />}
                  </div>
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setProfile(prev => ({ ...prev, themeChosen: true }));
                setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile'), { themeChosen: true }, { merge: true }).catch(console.error);
              }}
              className="w-full py-3 rounded-2xl font-bold text-white text-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {t.pickThemeContinue}
            </button>
          </div>
        </div>
      )}

      {legacyViewer && (
        <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm">
          <div
            className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
            style={{ backgroundColor: currentTheme.surface, paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">{t.legacyViewerTitle} · {legacyViewer.owner} 🕊️</h3>
              <button onClick={() => setLegacyViewer(null)} className="p-1.5"><X className="w-5 h-5" /></button>
            </div>
            {legacyViewer.goals.length > 0 && (
              <div className="space-y-2">
                {legacyViewer.goals.map(g => (
                  <div key={g.id} className="px-3 py-2 rounded-2xl" style={{ backgroundColor: currentTheme.surface2 }}>
                    <p className="text-sm font-semibold flex items-center gap-1.5"><Target className="w-4 h-4" style={{ color: 'var(--accent)' }} />{g.title} · {g.progress || 0}%</p>
                  </div>
                ))}
              </div>
            )}
            {[...legacyViewer.diaries, ...legacyViewer.posts].map(p => (
              <div key={p.id} className="p-3 rounded-2xl space-y-1" style={{ backgroundColor: currentTheme.surface2 }}>
                {p.title && <p dir="auto" className="text-sm font-bold">{p.title}</p>}
                {p.body && <p dir="auto" className="text-sm whitespace-pre-wrap break-words">{p.body}</p>}
                {p.goalTitle && <p dir="auto" className="text-sm font-semibold">{p.goalTitle}</p>}
                {renderPostMedia(p.media, true)}
                {p.photo && <img src={p.photo} alt="" className="rounded-xl max-h-72 w-full object-cover" />}
                {p.artwork && <img src={p.artwork} alt="" className="rounded-xl max-h-72 w-full object-contain bg-white" />}
                {p.createdAt && <p className="text-[10px]" style={{ color: currentTheme.muted }}>{new Date(p.createdAt).toLocaleDateString(lang === 'ar' ? 'ar' : 'en')}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {mediaViewer && (
        <div
          className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setMediaViewer(null)}
        >
          <button
            type="button"
            onClick={() => setMediaViewer(null)}
            aria-label="Close"
            className="absolute top-[max(1rem,env(safe-area-inset-top))] end-4 w-10 h-10 rounded-full flex items-center justify-center bg-white/15 text-white"
          >
            <X className="w-5 h-5" />
          </button>
          <img src={mediaViewer} alt="" className="max-w-full max-h-full object-contain rounded-xl" />
        </div>
      )}

      {(authModalOpen || needsAccount) && (
        <div
          className={`fixed inset-0 z-[80] flex items-center justify-center p-4 ${needsAccount ? '' : 'bg-black/60 backdrop-blur-sm'}`}
          style={needsAccount ? { background: `radial-gradient(120% 90% at 85% 0%, color-mix(in srgb, ${accentColor} 30%, ${currentTheme.bg}), ${currentTheme.bg} 62%)`, paddingTop: 'calc(1rem + env(safe-area-inset-top, 0px))' } : undefined}
        >
          <div
            className="w-full max-w-md rounded-3xl p-6 border shadow-2xl space-y-4 max-h-full overflow-y-auto"
            style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
          >
            {needsAccount && (
              <div className="flex flex-col items-center gap-1 pb-1">
                <span className="lore-script text-4xl" style={{ color: 'var(--accent)' }}>Lore</span>
                <p className="text-xs text-center" style={{ color: currentTheme.muted }}>{t.accountRequired}</p>
              </div>
            )}
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold">
                {founderLoginMode ? t.founderLogin : authMode === 'login' ? t.signInToLore : t.createLoreAccount}
              </h3>
              {!needsAccount && (
                <button onClick={() => setAuthModalOpen(false)} className="p-1.5 rounded-xl">
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs">
                {authError}
              </div>
            )}

            <form onSubmit={handleEmailAuth} className="space-y-3">
              {authMode === 'signup' && (
                <input
                  type="text"
                  placeholder={t.displayNameLabel}
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  required
                  className="w-full px-4 py-3 rounded-2xl border text-sm outline-none"
                  style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
                />
              )}
              <input
                type="email"
                placeholder="Email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-2xl border text-sm outline-none"
                style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
              />
              <input
                type="password"
                placeholder="Password (min 6)"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-2xl border text-sm outline-none"
                style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
              />
              <button
                type="submit"
                className="w-full py-3 rounded-2xl font-semibold text-white text-sm shadow-lg"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {authMode === 'login' ? t.signIn : t.signUp}
              </button>
            </form>

            {/* Sign in with Apple: always in the iPhone app; on the website only once
                Apple's web sign-in is set up in Firebase (VITE_APPLE_WEB_SIGNIN=true). */}
            {(isNative || import.meta.env.VITE_APPLE_WEB_SIGNIN === 'true') && (
            <button
              type="button"
              onClick={handleAppleSignIn}
              className="w-full py-3 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2"
              style={{ backgroundColor: currentTheme.mode === 'dark' ? '#ffffff' : '#000000', color: currentTheme.mode === 'dark' ? '#000000' : '#ffffff' }}
            >
              <svg viewBox="0 0 384 512" className="w-4 h-4" fill="currentColor" aria-hidden="true">
                <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
              </svg>
              <span>{t.continueWithApple}</span>
            </button>
            )}

            {/* Google blocks its sign-in inside app web views, so it's offered on the website only. */}
            {!isNative && (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="w-full py-3 rounded-2xl font-semibold text-sm border flex items-center justify-center gap-2"
                style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border }}
              >
                <Globe className="w-4 h-4" />
                <span>{t.continueWithGoogle}</span>
              </button>
            )}

            {authMode === 'signup' && (
              <p className="text-center text-[11px] leading-relaxed" style={{ color: currentTheme.muted }}>
                {t.termsAgree}{' '}
                <a href={apiUrl('/terms.html')} className="font-bold underline" style={{ color: 'var(--accent)' }}>{t.termsLink}</a>
                {' '}{t.termsNote}
              </p>
            )}

            <p className="text-center text-xs" style={{ color: currentTheme.muted }}>
              {authMode === 'login' ? t.dontHaveAccount : t.alreadyHaveAccount}
              <button
                type="button"
                onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
                className="font-bold underline"
                style={{ color: 'var(--accent)' }}
              >
                {authMode === 'login' ? t.signUp : t.signIn}
              </button>
            </p>

            {/* Founder sign-in: same login; the founder panel opens after it for the founder account */}
            {authMode === 'login' && (
              <button
                type="button"
                onClick={() => setFounderLoginMode(!founderLoginMode)}
                className="w-full flex items-center justify-center gap-1.5 text-[11px] font-semibold"
                style={{ color: founderLoginMode ? 'var(--accent)' : currentTheme.muted }}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>{t.founderLogin}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MAIN CONTENT WORKSPACE                                               */}
      {/* ==================================================================== */}
      <main className={`lore-main flex-1 ${isRTL ? 'md:pr-64' : 'md:pl-64'} pb-24 md:pb-10`}>
        <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {/* ================================================================ */}
          {/* TAB 1: SMART SECRETARY & LIFE DASHBOARD                          */}
          {/* ================================================================ */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* لور يعني أثر */}
              <div
                className="p-5 rounded-3xl border space-y-1.5"
                style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border, backgroundImage: 'linear-gradient(135deg, color-mix(in srgb, var(--accent) 14%, transparent), transparent 70%)' }}
              >
                <p className="lore-script text-2xl" style={{ color: 'var(--accent)' }}>Lore</p>
                <p className="text-base font-bold">{t.atharTitle}</p>
                <p dir="auto" className="text-sm leading-relaxed" style={{ color: currentTheme.muted }}>{t.atharBody}</p>
              </div>

              {/* Long-term goals (appointments were removed from Lore on Dec 19, 2026; saved data is kept) */}
              <div className="grid grid-cols-1 gap-6">
                {/* Life Goals & Progress Tracker */}
                <div className="p-6 rounded-3xl border space-y-4" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-lg flex items-center gap-2">
                      <Target className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                      <span>{t.lifeGoalsMilestones}</span>
                    </h3>
                  </div>

                  <form onSubmit={addGoal} className="space-y-2">
                    <div className="flex items-stretch gap-2">
                      <input
                        type="text"
                        placeholder={t.newGoalPlaceholder}
                        value={newGoalTitle}
                        onChange={(e) => setNewGoalTitle(e.target.value)}
                        className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border text-xs outline-none"
                        style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
                      />
                      <button
                        type="submit"
                        className="shrink-0 px-3.5 py-2 rounded-xl text-white text-xs font-semibold"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        {t.addBtn}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="min-w-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border text-[11px]" style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.muted }}>
                        <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="shrink-0">{t.goalDeadline}</span>
                        <input
                          type="date"
                          value={newGoalDeadline}
                          onChange={(e) => setNewGoalDeadline(e.target.value)}
                          aria-label={t.goalDeadline}
                          className="flex-1 min-w-0 bg-transparent outline-none text-[11px]"
                          style={{ color: currentTheme.text }}
                        />
                      </label>
                      <label className="min-w-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border text-[11px]" style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.muted }}>
                        <Sun className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="shrink-0">{t.goalWorkTime}</span>
                        <input
                          type="time"
                          value={newGoalWorkTime}
                          onChange={(e) => setNewGoalWorkTime(e.target.value)}
                          aria-label={t.goalWorkTime}
                          className="flex-1 min-w-0 bg-transparent outline-none text-[11px]"
                          style={{ color: currentTheme.text }}
                        />
                      </label>
                    </div>
                  </form>

                  <div className="space-y-3">
                    {goals.length === 0  ? null : (
                      goals.map(g => {
                        const n = g.deadline ? daysUntil(g.deadline) : null;
                        const done = (g.progress || 0) >= 100;
                        return (
                        <div
                          key={g.id}
                          className="p-3.5 rounded-2xl border"
                          style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border }}
                        >
                          <div className="flex items-center gap-3">
                            <GoalRing value={g.progress} size={60} />
                            <div className="flex-1 min-w-0">
                              <p dir="auto" className="text-sm font-bold truncate">{g.title}</p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px]" style={{ color: currentTheme.muted }}>
                                {g.deadline && (
                                  <span className="font-bold" style={{ color: n < 0 && !done ? '#f43f5e' : 'var(--accent)' }}>{done ? '✓' : t.daysLeft(n)}</span>
                                )}
                                {(Number(g.streak) || 0) > 0 && <span>🔥 {t.goalStreak(Number(g.streak))}</span>}
                                {g.communityId && (
                                  <button type="button" onClick={() => openGoalCommunity(g.communityId)} className="flex items-center gap-1 font-semibold" style={{ color: 'var(--accent)' }}>
                                    <Users className="w-3 h-3" />{t.goalCommunity}
                                  </button>
                                )}
                              </div>
                            </div>
                            <button onClick={() => removeGoal(g)} className="text-rose-400 p-1 self-start" aria-label="delete">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-2 mt-3">
                            <m.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              disabled={done}
                              onClick={() => logGoalStep(g, 10)}
                              className="flex-1 py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              {done ? '✓' : t.goalStep}
                            </m.button>
                            <button type="button" onClick={() => logGoalStep(g, -10)} disabled={(g.progress || 0) <= 0} className="w-10 py-2 rounded-xl text-sm font-bold border disabled:opacity-40" style={{ borderColor: currentTheme.border }} aria-label="undo">−</button>
                            {!g.communityId && (
                              <button type="button" onClick={() => setGoalShareFor(g)} className="px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1" style={{ borderColor: currentTheme.border }}>
                                <Globe className="w-3.5 h-3.5" />{t.goalShare}
                              </button>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] mt-2.5">
                            <label className="flex items-center gap-1.5" style={{ color: currentTheme.muted }}>
                              <Clock className="w-3.5 h-3.5" />
                              <input
                                type="date"
                                value={g.deadline || ''}
                                onChange={(e) => setGoalDeadlineFor(g, e.target.value)}
                                aria-label={t.goalDeadline}
                                className="bg-transparent outline-none text-[11px]"
                                style={{ color: currentTheme.text }}
                              />
                            </label>
                            <label className="flex items-center gap-1.5" style={{ color: currentTheme.muted }}>
                              <Sun className="w-3.5 h-3.5" />
                              <input
                                type="time"
                                value={g.workTime || ''}
                                onChange={(e) => updateGoalWorkTime(g.id, e.target.value)}
                                aria-label={t.goalWorkTime}
                                className="bg-transparent outline-none text-[11px]"
                                style={{ color: currentTheme.text }}
                              />
                            </label>
                          </div>
                        </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}


          {/* ================================================================ */}
          {/* TAB 3: LONG-FORM DIARY & PRO CREATIVE DRAWING STUDIO             */}
          {/* ================================================================ */}

          {/* ================================================================ */}
          {/* TAB 4: EVIDENCE-BASED AI THERAPIST, LIFE COACH & JOURNAL ANALYZER*/}
          {/* ================================================================ */}
          {activeTab === 'therapist' && (
            <div className="lore-sanad-page">
              <div className="lore-sanad-head flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold flex items-center gap-2">
                    <Brain className="w-6 h-6" style={{ color: 'var(--accent)' }} />
                    <span>{t.therapistTitle}</span>
                  </h2>
                </div>

                <button
                  onClick={handleDeepLifeAnalysis}
                  disabled={analyzingLife}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold text-white shadow-lg disabled:opacity-60"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Sparkles className={`w-4 h-4 ${analyzingLife ? 'animate-spin' : ''}`} />
                  <span>{analyzingLife ? t.analyzingLifeBtn : t.analyzeLifeBtn}</span>
                </button>
              </div>

              {/* Only the conversation scrolls; the title stays on top and the box at the bottom. */}
              <div className="lore-sanad-scroll space-y-4">
              {/* Deep Diary & Psychological Analysis Report */}
              {aiAnalysisReport && (
                <div
                  className="p-6 rounded-3xl border space-y-3 shadow-xl"
                  style={{ backgroundColor: currentTheme.surface, borderColor: 'var(--accent)' }}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-base flex items-center gap-2" style={{ color: 'var(--accent)' }}>
                      <Sparkles className="w-5 h-5" />
                      <span>{t.insightReportTitle}</span>
                    </h3>
                    <button onClick={() => setAiAnalysisReport('')} className="p-1">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="text-sm whitespace-pre-wrap leading-relaxed" dir="auto">
                    {plainText(aiAnalysisReport)}
                  </div>
                </div>
              )}

              {/* سند as one clean conversation: bubbles across the screen, box fixed at the bottom */}
              <div className="lore-sanad-chat space-y-3">
                {aiMessages.length === 0 && (
                  <div className="flex items-end gap-2">
                    <div className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-white" style={{ backgroundColor: 'var(--accent)' }}>
                      <HeartHandshake className="w-4 h-4" />
                    </div>
                    <div dir="auto" className="max-w-[85%] px-4 py-3 rounded-3xl rounded-es-md text-[15px] leading-relaxed" style={{ backgroundColor: currentTheme.surface, color: currentTheme.text }}>
                      {t.aiWelcomeMsg}
                    </div>
                  </div>
                )}

                {aiMessages.map((msg, i) => {
                  const mine = msg.role === 'user';
                  const nextSame = aiMessages[i + 1]?.role === msg.role;
                  return (
                    <div key={msg.id} className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'}`}>
                      {!mine && (
                        <div className="w-8 h-8 shrink-0">
                          {!nextSame && (
                            <div className="w-8 h-8 rounded-full flex items-center justify-center text-white" style={{ backgroundColor: 'var(--accent)' }}>
                              <HeartHandshake className="w-4 h-4" />
                            </div>
                          )}
                        </div>
                      )}
                      <div
                        dir="auto"
                        className={`${mine ? 'max-w-[85%]' : 'max-w-[calc(100%-2.5rem)]'} px-4 py-3 rounded-3xl text-[15px] whitespace-pre-wrap leading-relaxed break-words ${mine ? 'rounded-ee-md' : 'rounded-es-md'}`}
                        style={{
                          backgroundColor: mine ? 'var(--accent)' : currentTheme.surface,
                          color: mine ? '#ffffff' : currentTheme.text,
                          boxShadow: mine ? 'none' : '0 4px 14px rgba(60,30,70,0.06)'
                        }}
                      >
                        {mine ? msg.text : plainText(msg.text)}
                      </div>
                    </div>
                  );
                })}

                {aiLoading && (
                  <div className="flex items-end gap-2">
                    <div className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-white" style={{ backgroundColor: 'var(--accent)' }}>
                      <HeartHandshake className="w-4 h-4" />
                    </div>
                    <div className="px-4 py-3 rounded-3xl rounded-es-md text-sm animate-pulse" style={{ backgroundColor: currentTheme.surface, color: currentTheme.muted }}>
                      {t.aiReflecting}
                    </div>
                  </div>
                )}
                <div ref={sanadEndRef} />
              </div>
              </div>

                {/* Message box, pinned above the tab bar */}
                <div className="lore-sanad-compose z-20 pt-2">
                  {sanadCrisis && (
                    <div className="mb-2 p-3 rounded-2xl border space-y-1.5" style={{ backgroundColor: currentTheme.surface, borderColor: 'var(--accent)' }}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold" dir="auto">{t.crisisTitle}</p>
                        <button type="button" onClick={() => setSanadCrisis(false)} aria-label="Close" className="p-0.5 shrink-0"><X className="w-4 h-4" /></button>
                      </div>
                      <a href="tel:911" className="block text-sm font-semibold" style={{ color: 'var(--accent)' }} dir="auto">{t.crisisEmergency}</a>
                      <a href="tel:920033360" className="block text-sm font-semibold" style={{ color: 'var(--accent)' }} dir="auto">{t.crisisSupport}</a>
                      <p className="text-[11px]" style={{ color: currentTheme.muted }} dir="auto">{t.crisisElsewhere}</p>
                    </div>
                  )}
                  <form
                    onSubmit={handleSendAiMessage}
                    className="flex items-center gap-2 p-1.5 rounded-full border backdrop-blur-md"
                    style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
                  >
                    <input
                      type="text"
                      placeholder={t.aiInputPlaceholder}
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      dir="auto"
                      className="flex-1 min-w-0 px-4 py-2.5 bg-transparent text-[16px] outline-none"
                      style={{ color: currentTheme.text }}
                    />
                    <button
                      type="submit"
                      disabled={aiLoading || !aiInput.trim()}
                      aria-label={t.supportSend}
                      className="w-10 h-10 shrink-0 rounded-full text-white flex items-center justify-center disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Send className={`w-4 h-4 ${isRTL ? '-scale-x-100' : ''}`} />
                    </button>
                  </form>
                  {/* Safety note */}
                  <p className="text-[10px] text-center mt-1.5 px-2 leading-snug" style={{ color: currentTheme.muted }}>{t.coachDisclaimer}</p>
                </div>
            </div>
          )}


          {/* ================================================================ */}
          {/* TAB 6: FITNESS, WORKOUT SCHEDULE & HYDRATION                      */}
          {/* ================================================================ */}
          {/* MESSAGES: full-page private chats                                */}
          {/* ================================================================ */}
          {/* ================================================================ */}
          {/* TIMELINE: Twitter-style posts + shared goals                     */}
          {/* ================================================================ */}
          {activeTab === 'timeline' && (
            <div className="space-y-4 max-w-2xl mx-auto">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                  {[{ id: 'public', label: t.feedPublic }, { id: 'friends', label: t.feedFriendsOnly }, { id: 'mine', label: t.feedMine }].filter(tab => DIARY_PUBLIC_ENABLED || tab.id !== 'public').map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => { setFeedFilter(tab.id); setDmShowAdd(false); }}
                      className="relative px-3 py-2 text-sm font-bold transition-colors"
                      style={{ color: feedFilter === tab.id && !dmShowAdd ? currentTheme.text : currentTheme.muted }}
                    >
                      {tab.label}
                      {feedFilter === tab.id && !dmShowAdd && (
                        <span className="absolute inset-x-3 -bottom-0.5 h-[3px] rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {!dmShowAdd && feedFilter !== 'private' && (<>
              {/* Drawing studio for the next هاجس */}
              {showCanvasStudio && (
                <CreativeCanvasStudio
                  theme={currentTheme}
                  t={t}
                  initialImage={diaryArtwork}
                  onSaveArtwork={(dataUrl) => {
                    setDiaryArtwork(dataUrl);
                    setShowCanvasStudio(false);
                  }}
                />
              )}

              {/* Composer */}
              <form
                onSubmit={askWhereToPost}
                className="p-4 rounded-3xl border"
                style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
              >
                <div className="flex gap-3">
                  {renderDmAvatar({ avatar: profile.avatar, displayName: profile.displayName }, 42)}
                  <div className="flex-1 min-w-0 space-y-2">
                    {postMode === 'goal' && (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-2xl" style={{ backgroundColor: currentTheme.surface2 }}>
                        <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                        <input
                          type="text"
                          value={postGoalTitle}
                          onChange={(e) => setPostGoalTitle(e.target.value)}
                          placeholder={t.goalTitlePlaceholder}
                          dir="auto"
                          className="flex-1 min-w-0 bg-transparent outline-none text-sm font-semibold"
                          style={{ color: currentTheme.text }}
                        />
                        <button type="button" onClick={() => setPostMode('post')} className="p-1 rounded-full opacity-60" aria-label="close goal">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <textarea
                      value={postText}
                      onChange={(e) => setPostText(e.target.value)}
                      aria-label={t.composePlaceholder}
                      rows={postText ? 3 : 2}
                      dir="auto"
                      className="w-full bg-transparent outline-none resize-none text-[15px] leading-relaxed"
                      style={{ color: currentTheme.text }}
                    />
                    {(diaryArtwork || diaryPhoto) && (
                      <div className="flex flex-wrap gap-2">
                        {[{ src: diaryArtwork, clear: () => setDiaryArtwork(''), contain: true }, { src: diaryPhoto, clear: () => setDiaryPhoto('') }].filter(x => x.src).map((x, i) => (
                          <div key={i} className="relative rounded-2xl overflow-hidden border" style={{ borderColor: currentTheme.border }}>
                            <img src={x.src} alt="" className={`h-32 w-auto max-w-full ${x.contain ? 'object-contain bg-white' : 'object-cover'}`} />
                            <button type="button" onClick={x.clear} aria-label="Remove" className="absolute top-1.5 end-1.5 w-7 h-7 rounded-full flex items-center justify-center bg-black/60 text-white">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {postMedia.length > 0 && (
                      <div className={`grid gap-1.5 ${postMedia.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                        {postMedia.map((m, i) => (
                          <div key={m.preview} className="relative rounded-2xl overflow-hidden bg-black/5">
                            {m.type === 'video'
                              ? <video src={m.preview} muted playsInline controls className="w-full max-h-64 bg-black" />
                              : <img src={m.preview} alt="" className={`w-full object-cover ${postMedia.length === 1 ? 'max-h-64' : 'h-32'}`} />}
                            {postUploadPct === null && (
                              <button
                                type="button"
                                onClick={() => removePostMedia(i)}
                                aria-label="Remove"
                                className="absolute top-1.5 end-1.5 w-7 h-7 rounded-full flex items-center justify-center bg-black/60 text-white"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {postUploadPct !== null && (
                      <div className="space-y-1">
                        <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: currentTheme.border }}>
                          <div className="h-full rounded-full transition-all" style={{ width: `${postUploadPct}%`, backgroundColor: 'var(--accent)' }} />
                        </div>
                        <p className="text-[11px]" style={{ color: currentTheme.muted }}>{t.mediaUploading} {postUploadPct}%</p>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 mt-1 border-t" style={{ borderColor: currentTheme.border }}>
                  <div className="flex items-center gap-1.5">
                  <label
                    aria-label={t.attachPhoto}
                    title={t.attachPhoto}
                    className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${MEDIA_ENABLED ? 'hidden' : ''}`}
                    style={{ color: 'var(--accent)', backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)' }}
                  >
                    <ImageIcon className="w-4 h-4" />
                    <input type="file" accept="image/*" onChange={handleDiaryPhotoUpload} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCanvasStudio(!showCanvasStudio)}
                    aria-label={t.drawStickers}
                    title={t.drawStickers}
                    className="w-8 h-8 rounded-full flex items-center justify-center"
                    style={showCanvasStudio
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { color: 'var(--accent)', backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)' }}
                  >
                    <Brush className="w-4 h-4" />
                  </button>
                  {MEDIA_ENABLED && (<>
                  <input
                    ref={postMediaInputRef}
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    className="hidden"
                    onChange={handlePickPostMedia}
                  />
                  <button
                    type="button"
                    onClick={() => postMediaInputRef.current?.click()}
                    disabled={postMode === 'goal' || postUploadPct !== null}
                    aria-label={t.addMedia}
                    title={t.addMedia}
                    className="w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-40"
                    style={{ color: 'var(--accent)', backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)' }}
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>
                  </>)}
                  <button
                    type="button"
                    onClick={() => setPostMode(postMode === 'goal' ? 'post' : 'goal')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold"
                    style={postMode === 'goal'
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { color: 'var(--accent)', backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)' }}
                  >
                    <Target className="w-4 h-4" />
                    <span>{t.goalModeBtn}</span>
                  </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={postUploadPct !== null || ((postMode !== 'goal' || !postGoalTitle.trim()) && !postText.trim() && !postMedia.length && !diaryArtwork && !diaryPhoto)}
                      className="px-5 py-2 rounded-full text-white text-sm font-bold disabled:opacity-40"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      {t.postBtn}
                    </button>
                  </div>
                </div>
              </form>

              {/* Where to post: shown when Post is pressed */}
              <AnimatePresence>
              {audienceSheetOpen && (
                <m.div
                  key="audience-sheet"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                  className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/40"
                  onClick={() => setAudienceSheetOpen(false)}
                >
                  <m.div
                    initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
                    transition={{ type: 'spring', damping: 32, stiffness: 340 }}
                    className="w-full sm:max-w-sm m-0 sm:m-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] rounded-t-3xl sm:rounded-3xl space-y-2"
                    style={{ backgroundColor: currentTheme.surface, color: currentTheme.text }}
                    onClick={(ev) => ev.stopPropagation()}
                  >
                    <p className="text-base font-bold text-center pb-1">{t.whereToPost}</p>
                    {[
                      { id: 'public', icon: Globe, label: t.audiencePublic },
                      { id: 'friends', icon: Users, label: t.audienceFriends },
                      { id: 'private', icon: Lock, label: t.audiencePrivate }
                    ].map(opt => {
                      const AIcon = opt.icon;
                      const goalOn = postMode === 'goal' && !!postGoalTitle.trim();
                      if (opt.id === 'public' && !(goalOn ? GOAL_PUBLIC_ENABLED : DIARY_PUBLIC_ENABLED)) return null;
                      const off = opt.id === 'private' && (goalOn || postMedia.length > 0);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={off}
                          onClick={() => publishPost(opt.id)}
                          className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl text-[15px] font-bold disabled:opacity-40"
                          style={{ backgroundColor: currentTheme.surface2 }}
                        >
                          <AIcon className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                    <button type="button" onClick={() => setAudienceSheetOpen(false)} className="w-full py-2.5 text-sm font-semibold" style={{ color: currentTheme.muted }}>
                      {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                  </m.div>
                </m.div>
              )}
              </AnimatePresence>


              {/* Feed */}
              {feedPosts.length > 0 && <div className="rounded-3xl border overflow-hidden" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                {feedPosts.map((entry, idx) => {
                  const likes = Array.isArray(entry.likes) ? entry.likes : [];
                  const comments = Array.isArray(entry.comments) ? entry.comments : [];
                  const liked = likes.includes(user?.uid);
                  const mineEntry = entry.authorUid === user?.uid;
                  const isGoal = entry.kind === 'goal';
                  const open = !!openThreads[entry.id];
                  return (
                    <m.article
                      key={entry.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, ease: 'easeOut' }}
                      className="px-4 py-3.5"
                      style={{ borderTop: idx ? `1px solid ${currentTheme.border}` : 'none' }}
                    >
                      <div className="flex gap-3">
                        <button type="button" onClick={() => openUserProfile(entry.authorUid, entry)} className="self-start shrink-0" aria-label={entry.authorName}>
                          {renderDmAvatar({ avatar: entry.authorAvatar, displayName: entry.authorName }, 42)}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-sm">
                            <button type="button" onClick={() => openUserProfile(entry.authorUid, entry)} className="font-bold truncate text-start">{entry.authorName}{isVerifiedCode((entry.authorCode || (entry.authorUid === user?.uid ? profile.friendCode : ''))) && <VerifiedBadge size={15} />}</button>
                            <span className="text-xs shrink-0" style={{ color: currentTheme.muted }}>
                              · {entry.createdAt ? formatDmListTime(entry.createdAt) : ''}
                            </span>
                            {entry.audience === 'public' ? (
                              <Globe className="w-3 h-3 shrink-0" style={{ color: currentTheme.muted }} />
                            ) : (
                              <Users className="w-3 h-3 shrink-0" style={{ color: currentTheme.muted }} />
                            )}
                            {mineEntry ? (
                              <button onClick={() => deletePost(entry)} className="ms-auto p-1 opacity-50 hover:opacity-100" aria-label="delete">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <div className="ms-auto relative">
                                <button onClick={() => setPostMenuId(postMenuId === entry.id ? null : entry.id)} className="p-1 opacity-60 hover:opacity-100" aria-label="more">
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                                {postMenuId === entry.id && (
                                  <div
                                    className="absolute end-0 top-7 z-20 min-w-[170px] rounded-2xl border shadow-xl overflow-hidden text-sm"
                                    style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
                                  >
                                    <button onClick={() => handleReportPost(entry)} className="w-full flex items-center gap-2 px-4 py-2.5 text-start">
                                      <Flag className="w-4 h-4" /><span>{t.reportPost}</span>
                                    </button>
                                    <button onClick={() => handleBlockUser({ uid: entry.authorUid, displayName: entry.authorName })} className="w-full flex items-center gap-2 px-4 py-2.5 text-start text-rose-500">
                                      <Ban className="w-4 h-4" /><span>{t.blockUser}</span>
                                    </button>
                                    {isFounder && (
                                      <>
                                        <button onClick={() => founderDeletePost(entry)} className="w-full flex items-center gap-2 px-4 py-2.5 text-start text-rose-500 border-t" style={{ borderColor: currentTheme.border }}>
                                          <Trash2 className="w-4 h-4" /><span>{t.deleteAsFounder}</span>
                                        </button>
                                        <button onClick={() => { setPostMenuId(null); founderSuspendAccount(entry.authorUid); }} className="w-full flex items-center gap-2 px-4 py-2.5 text-start text-rose-500">
                                          <UserX className="w-4 h-4" /><span>{t.suspendAccount}</span>
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {!isGoal && entry.kind !== 'post' && entry.title && (
                            <p dir="auto" className="font-semibold text-sm mt-0.5">{entry.title}</p>
                          )}
                          {entry.body && (
                            <p dir="auto" className="text-[15px] leading-relaxed mt-0.5 whitespace-pre-wrap break-words">{entry.body}</p>
                          )}
                          {renderPostMedia(entry.media)}
                          {entry.photo && <img src={entry.photo} alt="" className="mt-2 rounded-2xl max-h-80 w-full object-cover border" style={{ borderColor: currentTheme.border }} />}
                          {entry.artwork && <img src={entry.artwork} alt="" className="mt-2 rounded-2xl max-h-80 w-full object-contain border bg-white" style={{ borderColor: currentTheme.border }} />}

                          {isGoal && (() => {
                            const linked = myGoalFor(entry.id);
                            return (
                              <div className="mt-2 p-3 rounded-2xl border" style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border }}>
                                <div className="flex items-center gap-3">
                                  <GoalRing value={mineEntry && linked ? linked.progress : (entry.goalProgress || 0)} size={56} />
                                  <div className="flex-1 min-w-0">
                                    <p dir="auto" className="text-sm font-bold flex items-center gap-1.5 min-w-0">
                                      <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                                      <span className="truncate">{entry.goalTitle}</span>
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 mt-2">
                                      <button type="button" onClick={() => openGoalCommunity(entry.id, entry)} className="px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1" style={{ borderColor: currentTheme.border, backgroundColor: currentTheme.surface }}>
                                        <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />{t.goalCommunity}
                                      </button>
                                      {linked ? (
                                        <m.button
                                          type="button"
                                          whileTap={{ scale: 0.92 }}
                                          disabled={(linked.progress || 0) >= 100}
                                          onClick={() => logGoalStep(linked, 10)}
                                          className="px-3 py-1.5 rounded-full text-xs font-bold text-white disabled:opacity-50"
                                          style={{ backgroundColor: 'var(--accent)' }}
                                        >
                                          {(linked.progress || 0) >= 100 ? '✓' : t.goalStep}
                                        </m.button>
                                      ) : !mineEntry && (GOAL_PUBLIC_ENABLED || entry.audience !== 'public') && (
                                        <button type="button" onClick={() => { setGoalJoinDeadline(''); setGoalJoinFor(entry); }} className="px-3 py-1.5 rounded-full text-xs font-bold text-white flex items-center gap-1" style={{ backgroundColor: 'var(--accent)' }}>
                                          <Plus className="w-3.5 h-3.5" />{t.goalJoin}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Actions */}
                          <div className="flex items-center gap-6 mt-2.5" style={{ color: currentTheme.muted }}>
                            <button onClick={() => setOpenThreads(p => ({ ...p, [entry.id]: !p[entry.id] }))} className="flex items-center gap-1.5 text-xs">
                              <MessageCircle className="w-[18px] h-[18px]" />
                              <span>{comments.length || ''}</span>
                            </button>
                            <m.button
                              whileTap={{ scale: 0.85 }}
                              onClick={() => { if (!liked) { setLikePop(entry.id); setTimeout(() => setLikePop(v => (v === entry.id ? null : v)), 450); } toggleLikePublicDiary(entry); }}
                              className="flex items-center gap-1.5 text-xs"
                              style={liked ? { color: '#f91880' } : undefined}
                            >
                              <m.span
                                className="inline-flex"
                                animate={likePop === entry.id ? { scale: [1, 1.45, 0.9, 1] } : { scale: 1 }}
                                transition={{ duration: 0.42, ease: 'easeOut' }}
                              >
                                <Heart className="w-[18px] h-[18px]" fill={liked ? '#f91880' : 'none'} />
                              </m.span>
                              <span>{likes.length || ''}</span>
                            </m.button>
                          </div>

                          {/* Replies */}
                          {open && (
                            <div className="mt-3 space-y-2.5">
                              {comments.map(c => (
                                <div key={c.id} className="flex gap-2">
                                  <button type="button" onClick={() => c.authorUid && openUserProfile(c.authorUid, { authorName: c.authorName })} className="self-start shrink-0" aria-label={c.authorName}>
                                    {renderDmAvatar({ displayName: c.authorName, avatar: userDirectory.find(d => d.id === c.authorUid)?.avatar }, 28)}
                                  </button>
                                  <div className="flex-1 min-w-0 px-3 py-2 rounded-2xl" style={{ backgroundColor: currentTheme.surface2 }}>
                                    <div className="flex items-center gap-2">
                                      <button type="button" onClick={() => c.authorUid && openUserProfile(c.authorUid, { authorName: c.authorName })} className="text-xs font-bold flex-1 min-w-0 truncate text-start">{c.authorName}</button>
                                      {isFounder && (
                                        <button onClick={() => founderDeleteComment(entry, c.id)} className="p-0.5 text-rose-500 opacity-70" aria-label="delete comment">
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                    <p dir="auto" className="text-sm break-words">{c.text}</p>
                                  </div>
                                </div>
                              ))}
                              <form
                                onSubmit={(e) => { e.preventDefault(); addCommentPublicDiary(entry); }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  value={commentInputs[entry.id] || ''}
                                  onChange={(e) => setCommentInputs(p => ({ ...p, [entry.id]: e.target.value }))}
                                  placeholder={t.replyPlaceholder}
                                  dir="auto"
                                  className="flex-1 min-w-0 px-3 py-2 rounded-full border text-sm outline-none"
                                  style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
                                />
                                <button type="submit" className="px-3 py-2 rounded-full text-white text-xs font-bold" style={{ backgroundColor: 'var(--accent)' }}>
                                  {t.replyBtn}
                                </button>
                              </form>
                            </div>
                          )}
                        </div>
                      </div>
                    </m.article>
                  );
                })}
              </div>}
              {feedFilter === 'public' && !dmShowAdd && everyonePosts.length >= publicLimit && (
                <button
                  type="button"
                  onClick={() => setPublicLimit(n => n + 30)}
                  className="w-full py-3 rounded-2xl text-sm font-bold"
                  style={{ color: 'var(--accent)', backgroundColor: 'color-mix(in srgb, var(--accent) 10%, transparent)' }}
                >
                  {lang === 'ar' ? 'عرض المزيد' : 'Show more'}
                </button>
              )}
              </>)}

              {/* Only me: هواجس saved for yourself, shown under يومياتي */}
              {!dmShowAdd && feedFilter === 'mine' && privateDiaries.length > 0 && (
              <div className="space-y-4">
                <h3 className="font-bold text-lg flex items-center gap-2">
                  <Lock className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                  <span>{t.privateVaultTitle} ({privateDiaries.length})</span>
                </h3>

                {privateDiaries.length === 0 ? null : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {privateDiaries.map(entry => (
                      <div
                        key={entry.id}
                        className="p-5 rounded-3xl border space-y-3"
                        style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
                      >
                        <div className="flex items-center justify-between">
                          <span />
                          <div className="flex items-center gap-2">
                            <span className="text-[11px]" style={{ color: currentTheme.muted }}>
                              {new Date(entry.createdAt).toLocaleDateString()}
                            </span>
                            <button
                              onClick={() => deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'private_diaries', entry.id))}
                              className="text-rose-400"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <h4 className="font-bold text-base" dir="auto">{entry.title}</h4>
                        <p className="text-sm whitespace-pre-wrap leading-relaxed" dir="auto" style={{ color: currentTheme.text }}>
                          {entry.body}
                        </p>
                        {entry.artwork && (
                          <img src={entry.artwork} alt="Diary Artwork" className="w-full rounded-2xl border" style={{ borderColor: currentTheme.border }} />
                        )}
                        {entry.photo && (
                          <img src={entry.photo} alt="Diary Photo" className="w-full rounded-2xl border" style={{ borderColor: currentTheme.border }} />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              )}
            </div>
          )}

          {activeTab === 'messages' && (
            <div className="space-y-5">
              {/* Inbox header */}
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold">{t.messagesTitle}</h2>
                </div>
                <button
                  onClick={() => setDmShowAdd(!dmShowAdd)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold border"
                  style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
                >
                  <UserPlus className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  <span>{dmShowAdd ? t.backToChats : t.addFriendsShort}</span>
                </button>
              </div>

              {!dmShowAdd && (<>
              {/* Search */}
              <div
                className="flex items-center gap-2 px-4 py-2.5 rounded-full border"
                style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
              >
                <Search className="w-4 h-4 shrink-0" style={{ color: currentTheme.muted }} />
                <input
                  type="text"
                  value={dmSearch}
                  onChange={(e) => setDmSearch(e.target.value)}
                  placeholder={t.searchChats}
                  dir="auto"
                  className="flex-1 bg-transparent outline-none text-sm"
                  style={{ color: currentTheme.text }}
                />
              </div>

              {/* Search also finds every Lore account by name or username, not only friends */}
              {dmSearch.trim().length > 0 && (() => {
                const q = dmSearch.trim().toLowerCase().replace(/^@/, '');
                const friendSet = new Set(friends.map(f => f.uid));
                const people = userDirectory
                  .filter(u => u.uid && u.uid !== user?.uid && !friendSet.has(u.uid) && !blockedUidSet.has(u.uid))
                  .filter(u => (u.displayName || '').toLowerCase().includes(q) || (u.friendCode || '').toLowerCase().includes(q))
                  .slice(0, 8);
                if (!people.length) return null;
                return (
                  <div className="rounded-3xl border overflow-hidden" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                    {people.map((u, idx) => (
                      <div key={`p-${u.uid}`} className="flex items-center gap-3 px-4 py-3" style={{ borderTop: idx ? `1px solid ${currentTheme.border}` : 'none' }}>
                        <button type="button" onClick={() => openUserProfile(u.uid, { authorName: u.displayName, authorAvatar: u.avatar })} className="flex-1 min-w-0 flex items-center gap-3 text-start">
                        {renderDmAvatar(u, 44)}
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm truncate">{u.displayName}{isVerifiedCode(u.friendCode) && <VerifiedBadge size={14} />}</p>
                          <p className="text-[11px] font-mono truncate" style={{ color: 'var(--accent)' }}>@{u.friendCode}</p>
                        </div>
                        </button>
                        <button
                          onClick={() => sendFriendRequestTo(u)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{t.addFriendsShort}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {friends.length === 0 ? (
                <div
                  className="p-8 rounded-3xl border text-center space-y-3"
                  style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}
                >
                  <div
                    className="w-16 h-16 mx-auto rounded-full flex items-center justify-center"
                    style={{ backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)' }}
                  >
                    <MessageCircle className="w-8 h-8" style={{ color: 'var(--accent)' }} />
                  </div>
                  <button
                    onClick={() => setDmShowAdd(true)}
                    className="px-5 py-2.5 rounded-full text-sm font-semibold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {t.addFriendsShort}
                  </button>
                </div>
              ) : (
                <>
                  {/* Story-style row of friends */}
                  <div className="flex gap-4 overflow-x-auto pb-1 -mx-1 px-1">
                    {liveFriends.map((f) => (
                      <button key={`s-${f.uid}`} onClick={() => setSelectedChatFriend(f)} className="flex flex-col items-center gap-1.5 shrink-0 w-16">
                        <div
                          className="p-[2.5px] rounded-full"
                          style={{ background: 'linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 35%, #ffd6a5))' }}
                        >
                          <div className="p-[2px] rounded-full" style={{ backgroundColor: currentTheme.bg }}>
                            {renderDmAvatar(f, 56)}
                          </div>
                        </div>
                        <span className="text-[11px] truncate w-full text-center">{f.displayName?.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>

                  {/* Conversation list */}
                  <div className="rounded-3xl border overflow-hidden" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                    {liveFriends
                      .filter((f) => !dmSearch.trim() || (f.displayName || '').toLowerCase().includes(dmSearch.trim().toLowerCase()))
                      .sort((a, b) => (lastDmByFriend[b.uid]?.createdAt || 0) - (lastDmByFriend[a.uid]?.createdAt || 0))
                      .map((f, idx) => {
                        const last = lastDmByFriend[f.uid];
                        const unread = unreadByFriend[f.uid] || 0;
                        return (
                          <button
                            key={f.uid}
                            onClick={() => setSelectedChatFriend(f)}
                            className="w-full flex items-center gap-3 px-4 py-3 text-start transition-colors"
                            style={{ borderTop: idx ? `1px solid ${currentTheme.border}` : 'none' }}
                          >
                            <span
                              role="button"
                              tabIndex={0}
                              aria-label={f.displayName}
                              onClick={(e) => { e.stopPropagation(); openUserProfile(f.uid, { authorName: f.displayName, authorAvatar: f.avatar }); }}
                              className="shrink-0"
                            >
                              {renderDmAvatar(f, 52)}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`${unread ? 'font-extrabold' : 'font-semibold'} text-sm truncate`}>{f.displayName}{isVerifiedCode(f.friendCode) && <VerifiedBadge size={14} />}</span>
                                {last?.createdAt && (
                                  <span className={`text-[11px] shrink-0 ${unread ? 'font-bold' : ''}`} style={{ color: unread ? 'var(--accent)' : currentTheme.muted }}>
                                    {formatDmListTime(last.createdAt)}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                              <p dir="auto" className={`text-xs truncate flex-1 min-w-0 ${unread ? 'font-semibold' : ''}`} style={{ color: unread ? currentTheme.text : currentTheme.muted }}>
                                {last
                                  ? `${last.senderUid === user?.uid ? t.youPrefix : ''}${
                                      last.kind === 'sticker' ? t.stickerLabel : last.kind === 'gif' ? 'GIF' : last.kind === 'image' ? t.attachImageShort : last.kind === 'video' ? t.attachVideoShort : last.kind === 'audio' ? t.voiceNoteShort : last.kind === 'file' ? t.attachFileShort : last.text}`
                                  : ''}
                              </p>
                              {unread > 0 && (
                                <span className="min-w-[20px] h-5 px-1.5 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--accent)' }}>
                                  {unread > 99 ? '99+' : unread}
                                </span>
                              )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </>
              )}
              </>)}
            </div>
          )}

          {/* Full-screen conversation: cute cat notebook style */}
          {activeTab === 'messages' && selectedChatFriend && (
            <div className="cat-chat fixed inset-x-0 top-0 z-50 flex flex-col">
              {/* Header: sketchy name + date pills */}
              <div className="cat-chat-head flex items-center gap-2 px-3 pt-3 pb-2">
                <button onClick={() => { setSelectedChatFriend(null); setDmPanel(null); setChatMenuOpen(false); }} className="cat-pill w-10 h-10 flex items-center justify-center shrink-0" aria-label="back">
                  <ChevronRight className={`w-5 h-5 ${isRTL ? '' : 'rotate-180'}`} />
                </button>
                <button
                  type="button"
                  onClick={() => openUserProfile(selectedChatFriend.uid, { authorName: selectedChatFriend.displayName, authorAvatar: selectedChatFriend.avatar })}
                  className="cat-pill flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 text-start"
                >
                  <CatFace size={30} variant={catVariantFor(selectedChatFriend.uid)} />
                  <span className="font-bold text-sm truncate">{selectedChatFriend.displayName}{isVerifiedCode(selectedChatFriend.friendCode) && <VerifiedBadge size={15} />}</span>
                </button>
                <div className="cat-pill px-3 py-2 text-xs font-bold shrink-0">
                  {new Date().toLocaleDateString(dmLocale, { day: 'numeric', month: 'short' })}
                </div>
                <div className="relative shrink-0">
                  <button onClick={() => setChatMenuOpen(!chatMenuOpen)} className="cat-pill w-10 h-10 flex items-center justify-center" aria-label="more">
                    <MoreHorizontal className="w-5 h-5" />
                  </button>
                  {chatMenuOpen && (
                    <div className="cat-drawer absolute end-0 top-12 z-30 min-w-[180px] overflow-hidden text-sm">
                      <button onClick={() => handleDeleteChat(selectedChatFriend)} className="w-full flex items-center gap-2 px-4 py-2.5 text-start">
                        <Trash2 className="w-4 h-4" /><span>{t.deleteChat}</span>
                      </button>
                      <button onClick={() => handleRemoveFriend(selectedChatFriend)} className="w-full flex items-center gap-2 px-4 py-2.5 text-start">
                        <UserMinus className="w-4 h-4" /><span>{t.removeFriend}</span>
                      </button>
                      <button onClick={() => handleReportUser(selectedChatFriend)} className="w-full flex items-center gap-2 px-4 py-2.5 text-start">
                        <Flag className="w-4 h-4" /><span>{t.reportUser}</span>
                      </button>
                      <button onClick={() => handleBlockUser(selectedChatFriend)} className="w-full flex items-center gap-2 px-4 py-2.5 text-start text-rose-600">
                        <Ban className="w-4 h-4" /><span>{t.blockUser}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="cat-rule mx-3" />

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-3 py-4">
                {activeChatMessages.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center gap-2">
                    <CatFace size={96} variant={catVariantFor(selectedChatFriend.uid)} />
                    <p className="font-bold mt-2">{selectedChatFriend.displayName}{isVerifiedCode(selectedChatFriend.friendCode) && <VerifiedBadge size={16} />}</p>
                  </div>
                )}
                {activeChatMessages.map((m, i) => {
                  const mine = m.senderUid === user?.uid;
                  const lastMineIndex = activeChatMessages.map(x => x.senderUid).lastIndexOf(user?.uid);
                  const prev = activeChatMessages[i - 1];
                  const next = activeChatMessages[i + 1];
                  const newDay = m.createdAt && (!prev?.createdAt ||
                    new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString());
                  // One "group" = the same person, the same day, a few minutes apart.
                  // Each group shows the name and face once, and the time once.
                  const closeTo = (a, b) => !!a && !!b && a.senderUid === b.senderUid
                    && (!a.createdAt || !b.createdAt || (
                      new Date(a.createdAt).toDateString() === new Date(b.createdAt).toDateString()
                      && Math.abs(b.createdAt - a.createdAt) <= 5 * 60 * 1000));
                  const sameAsPrev = closeTo(prev, m) && !newDay;
                  const lastOfGroup = !closeTo(m, next);
                  // Visual side of the tail: friend's bubbles sit on the reading-start side.
                  const tailSide = mine ? (isRTL ? 'left' : 'right') : (isRTL ? 'right' : 'left');
                  // Only the friend's side gets a face (their photo, or their cat), like WhatsApp.
                  const cat = mine ? null : (
                    <div className="w-10 shrink-0 flex justify-center">
                      {lastOfGroup && (chatFriendAvatar
                        ? <img src={chatFriendAvatar} alt="" className="w-9 h-9 rounded-full object-cover border-2" style={{ borderColor: 'var(--ink)' }} />
                        : <CatFace size={40} variant={catVariantFor(selectedChatFriend.uid)} />)}
                    </div>
                  );
                  let body;
                  if (m.kind === 'image' && m.imageUrl) {
                    body = (
                      <div className={`cat-bubble cat-media ${lastOfGroup ? `tail-${tailSide}` : ''}`}>
                        <img src={m.imageUrl} alt="" className="block rounded-xl max-h-72 max-w-[240px] object-cover" loading="lazy" />
                      </div>
                    );
                  } else if (m.kind === 'video' && m.videoUrl) {
                    body = (
                      <div className={`cat-bubble cat-media ${lastOfGroup ? `tail-${tailSide}` : ''}`}>
                        <video src={m.videoUrl} controls playsInline className="block rounded-xl max-h-72 max-w-[240px]" />
                      </div>
                    );
                  } else if (m.kind === 'audio' && m.audioUrl) {
                    body = (
                      <div className={`cat-bubble ${mine ? 'mine' : ''} ${lastOfGroup ? `tail-${tailSide}` : ''} px-2 py-2 flex items-center gap-2`}>
                        <Mic className="w-4 h-4 shrink-0 ms-1" />
                        <audio src={m.audioUrl} controls preload="metadata" className="h-9 w-52 max-w-full" />
                      </div>
                    );
                  } else if (m.kind === 'file' && m.fileUrl) {
                    body = (
                      <a href={m.fileUrl} download={m.fileName || 'file'} className={`cat-bubble ${mine ? 'mine' : ''} ${lastOfGroup ? `tail-${tailSide}` : ''} px-3 py-2.5 flex items-center gap-2.5 max-w-[240px]`}>
                        <FileText className="w-6 h-6 shrink-0" />
                        <span className="min-w-0">
                          <span dir="auto" className="block text-sm font-semibold truncate">{m.fileName || 'file'}</span>
                          <span className="block text-[11px] opacity-60">{m.fileSize ? `${Math.max(1, Math.round(m.fileSize / 1024))} KB` : ''}</span>
                        </span>
                      </a>
                    );
                  } else if (m.kind === 'sticker') {
                    body = <div className="cat-sticker">{renderSticker(m.sticker, 92)}</div>;
                  } else if (m.kind === 'gif' && m.gifUrl) {
                    body = (
                      <div className={`cat-bubble cat-media ${lastOfGroup ? `tail-${tailSide}` : ''}`}>
                        <img src={m.gifUrl} alt="GIF" className="block rounded-xl max-h-60 max-w-[220px] object-cover" loading="lazy" />
                      </div>
                    );
                  } else {
                    body = (
                      <div dir="auto" className={`cat-bubble ${mine ? 'mine' : ''} ${lastOfGroup ? `tail-${tailSide}` : ''} px-4 py-2.5 text-[15px] leading-snug whitespace-pre-wrap break-words`}>
                        {m.text}
                      </div>
                    );
                  }
                  return (
                    <React.Fragment key={m.id}>
                      {newDay && (
                        <div className="flex justify-center py-3">
                          <span className="cat-pill px-3 py-1 text-[11px] font-bold">{formatDmDay(m.createdAt)}</span>
                        </div>
                      )}
                      <div className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'} ${sameAsPrev ? 'mt-1' : 'mt-4'}`}>
                        {!mine && cat}
                        <div className={`flex flex-col max-w-[72%] ${mine ? 'items-end' : 'items-start'}`}>
                          {!mine && !sameAsPrev && (
                            <span dir="auto" className="text-[11px] font-bold mb-1 px-1 opacity-70">{selectedChatFriend.displayName}</span>
                          )}
                          {mine ? <div {...holdToAct(m)}>{body}</div> : body}
                          <AnimatePresence>
                            {mine && msgActionId === m.id && (
                              <MotionDiv
                                key="unsend"
                                initial={{ opacity: 0, scale: 0.9, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }}
                                transition={{ duration: 0.15 }}
                                className="cat-drawer mt-1.5 flex text-sm overflow-hidden"
                              >
                                <button type="button" onClick={() => unsendMessage(m)} className="flex items-center gap-1.5 px-3 py-2 text-rose-500 font-bold">
                                  <Trash2 className="w-4 h-4" />{t.unsendMessage}
                                </button>
                                <button type="button" onClick={() => setMsgActionId(null)} className="px-3 py-2 border-s-2" style={{ borderColor: 'var(--ink)' }}>
                                  <X className="w-4 h-4" />
                                </button>
                              </MotionDiv>
                            )}
                          </AnimatePresence>
                          {m.createdAt && (lastOfGroup || (mine && i === lastMineIndex)) && (
                            <span className="text-[10px] mt-0.5 px-1 opacity-60 flex items-center gap-1">
                              {formatDmTime(m.createdAt)}
                              {mine && i === lastMineIndex && (
                                <>
                                  <span>·</span>
                                  {m.createdAt <= friendReadUpTo
                                    ? <><CheckCheck className="w-3.5 h-3.5" style={{ color: '#3b82f6' }} /><span>{t.seenLabel}</span></>
                                    : <span>{t.sentLabel}</span>}
                                </>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              {/* Sticker / GIF drawer */}
              {dmPanel === 'stickers' && (
                <div className="cat-drawer mx-3 mb-2 p-3 grid grid-cols-5 gap-2 max-h-56 overflow-y-auto">
                  {STICKERS.map((st) => (
                    <button key={st} onClick={() => sendDm({ kind: 'sticker', sticker: st })} className="aspect-square flex items-center justify-center rounded-xl active:scale-90 transition-transform">
                      {renderSticker(st, 48)}
                    </button>
                  ))}
                </div>
              )}
              {dmPanel === 'attach' && (
                <div className="cat-drawer mx-3 mb-2 p-3 grid grid-cols-3 gap-2">
                  {[
                    { type: 'image', icon: ImageIcon, label: t.attachImage, accept: 'image/*' },
                    { type: 'video', icon: Film, label: t.attachVideo, accept: 'video/*' },
                    { type: 'file', icon: FileText, label: t.attachFile, accept: '*/*' }
                  ].map(opt => (
                    <label key={opt.type} className="cat-pill flex flex-col items-center gap-1 py-3 text-xs font-bold cursor-pointer">
                      <opt.icon className="w-5 h-5" />
                      <span>{opt.label}</span>
                      <input type="file" accept={opt.accept} className="hidden" onChange={(e) => handleDmAttachment(e, opt.type)} />
                    </label>
                  ))}
                </div>
              )}
              {dmPanel === 'gif' && (
                <div className="cat-drawer mx-3 mb-2 p-3 space-y-2.5">
                  <label className="cat-pill flex items-center justify-center gap-2 py-2.5 text-sm font-bold cursor-pointer">
                    <ImageIcon className="w-4 h-4" />
                    <span>{t.gifFromPhone}</span>
                    <input type="file" accept="image/gif,image/*" className="hidden" onChange={handleGifUpload} />
                  </label>
                  <form onSubmit={handleGifLink} className="flex gap-2">
                    <input
                      type="url"
                      value={gifLinkInput}
                      onChange={(e) => setGifLinkInput(e.target.value)}
                      placeholder={t.gifLinkPlaceholder}
                      dir="ltr"
                      className="cat-pill flex-1 min-w-0 px-3 py-2 text-xs outline-none"
                    />
                    <button type="submit" className="cat-pill px-3 text-xs font-bold">{t.sendBtn}</button>
                  </form>
                </div>
              )}

              {/* Composer */}
              <form onSubmit={handleSendDirectMessage} className="lore-chat-compose px-3 pt-1">
                {recording ? (
                  <div className="cat-pill flex items-center gap-3 ps-4 pe-1.5 py-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                    <span className="flex-1 font-bold text-sm tabular-nums" dir="ltr">
                      {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}
                    </span>
                    <button type="button" onClick={() => stopVoiceNote(false)} className="w-9 h-9 rounded-full flex items-center justify-center" aria-label="cancel">
                      <Trash2 className="w-5 h-5" />
                    </button>
                    <button type="button" onClick={() => stopVoiceNote(true)} className="cat-send w-9 h-9 rounded-full flex items-center justify-center" aria-label="send voice">
                      <Send className={`w-4 h-4 ${isRTL ? '-scale-x-100' : ''}`} />
                    </button>
                  </div>
                ) : (
                  <div className="cat-pill flex items-center gap-1 ps-1.5 pe-1.5 py-1.5">
                    <button type="button" onClick={() => setDmPanel(dmPanel === 'attach' ? null : 'attach')} className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" aria-label="attach">
                      <Paperclip className="w-5 h-5" />
                    </button>
                    <button type="button" onClick={() => setDmPanel(dmPanel === 'stickers' ? null : 'stickers')} className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" aria-label="stickers">
                      <Smile className="w-5 h-5" />
                    </button>
                    <button type="button" onClick={() => setDmPanel(dmPanel === 'gif' ? null : 'gif')} className="h-7 px-2 rounded-md border-2 border-current text-[11px] font-black shrink-0" aria-label="gif">
                      GIF
                    </button>
                    <input
                      type="text"
                      placeholder={t.messageInputPlaceholder}
                      value={dmInput}
                      onChange={(e) => setDmInput(e.target.value)}
                      onFocus={() => setDmPanel(null)}
                      dir="auto"
                      className="flex-1 min-w-0 bg-transparent outline-none text-[15px] py-1.5 px-1"
                    />
                    {dmInput.trim() ? (
                      <button type="submit" className="cat-send w-9 h-9 rounded-full flex items-center justify-center shrink-0" aria-label="send">
                        <Send className={`w-4 h-4 ${isRTL ? '-scale-x-100' : ''}`} />
                      </button>
                    ) : (
                      <button type="button" onClick={startVoiceNote} className="cat-send w-9 h-9 rounded-full flex items-center justify-center shrink-0" aria-label="voice note">
                        <Mic className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </form>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 8: USER PROFILE, AVATAR UPLOAD & CUSTOM CODE SETTINGS        */}
          {/* ================================================================ */}
          {activeTab === 'profile' && (
            <div className="max-w-2xl mx-auto space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold">{t.profileTitle}</h2>
                </div>
                <button
                  onClick={() => setThemeDrawerOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border me-2"
                  style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: 'var(--accent)' }}
                >
                  <Palette className="w-4 h-4" />
                  <span>{t.themeAndColors}</span>
                </button>
                <button
                  onClick={handleToggleLanguage}
                  className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold border"
                  style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border, color: 'var(--accent)' }}
                >
                  <Languages className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
                </button>
              </div>

              {(() => {
                const codeChanged = codeValidationStatus !== 'current' && customCodeInput !== '';
                const sectionLabel = (txt) => <p className="text-xs font-bold px-1 mb-2" style={{ color: currentTheme.muted }}>{txt}</p>;
                const card = { backgroundColor: currentTheme.surface, borderColor: currentTheme.border };
                const field = { backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text };
                return (
                  <>
                    {/* Header, photo, name and username at a glance */}
                    <div className="rounded-3xl border overflow-hidden" style={card}>
                    <ProfileCover cover={myDirCard.cover} effect={myDirCard.coverEffect} sleeping={!!myDirCard.sleeping} height={120} />
                    <div className="px-5 pb-5 -mt-12 flex flex-col items-center text-center gap-2 relative">
                      <label className="relative cursor-pointer rounded-full p-1" style={{ backgroundColor: currentTheme.bg }} aria-label={t.uploadPhotoBtn}>
                        {profile.avatar ? (
                          <img src={profile.avatar} alt="" className="w-24 h-24 rounded-full object-cover border-2" style={{ borderColor: 'var(--accent)' }} />
                        ) : (
                          <div className="w-24 h-24 rounded-full flex items-center justify-center text-white text-3xl font-bold" style={{ backgroundColor: 'var(--accent)' }}>
                            {profile.displayName.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <span className="absolute bottom-0 end-0 w-8 h-8 rounded-full flex items-center justify-center text-white border-2" style={{ backgroundColor: 'var(--accent)', borderColor: currentTheme.bg }}>
                          <ImageIcon className="w-4 h-4" />
                        </span>
                        <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                      </label>
                      <p dir="auto" className="text-lg font-bold mt-1">{profile.displayName}{isVerifiedCode(profile.friendCode) && <VerifiedBadge size={18} />}</p>
                      <button
                        type="button"
                        onClick={() => { navigator.clipboard?.writeText(profile.friendCode); showToast(lang === 'ar' ? 'تم نسخ اسم المستخدم' : 'Username copied'); }}
                        className="flex items-center gap-1.5 text-sm font-semibold"
                        style={{ color: currentTheme.muted }}
                      >
                        <span dir="ltr">@{profile.friendCode}</span>
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    </div>

                    {/* Header: picture, live effect, asleep */}
                    <div>
                      {sectionLabel(t.coverTitle)}
                      <div className="p-5 rounded-3xl border space-y-4" style={card}>
                        <div className="flex flex-wrap gap-2">
                          <label className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-bold text-white cursor-pointer ${coverBusy ? 'opacity-60' : ''}`} style={{ backgroundColor: 'var(--accent)' }}>
                            <ImageIcon className="w-4 h-4" />
                            <span>{coverBusy ? t.coverUploading : t.coverUpload}</span>
                            <input type="file" accept="image/*" onChange={handleCoverUpload} disabled={coverBusy} className="hidden" />
                          </label>
                          {myDirCard.cover && (
                            <button type="button" onClick={() => saveCard({ cover: '' })} className="px-4 py-2.5 rounded-2xl text-sm font-semibold border" style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border }}>
                              {t.coverRemove}
                            </button>
                          )}
                        </div>
                        <div>
                          <div className="grid grid-cols-4 gap-2">
                            {[
                              { id: 'none', label: t.coverEffectNone, icon: '✨' },
                              { id: 'rain', label: t.coverEffectRain, icon: '🌧️' },
                              { id: 'snow', label: t.coverEffectSnow, icon: '❄️' },
                              { id: 'sea', label: t.coverEffectSea, icon: '🌊' }
                            ].map(opt => {
                              const on = (myDirCard.coverEffect || 'none') === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => saveCard({ coverEffect: opt.id })}
                                  className="flex flex-col items-center gap-1 py-2.5 rounded-2xl border text-xs font-bold"
                                  style={{ backgroundColor: on ? 'color-mix(in srgb, var(--accent) 15%, transparent)' : currentTheme.surface2, borderColor: on ? 'var(--accent)' : currentTheme.border }}
                                >
                                  <span className="text-xl leading-none">{opt.icon}</span>
                                  <span>{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-xs mt-2 px-1" style={{ color: currentTheme.muted }}>{t.coverEffectHint}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => saveCard({ sleeping: !myDirCard.sleeping })}
                          className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl border text-start"
                          style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border }}
                        >
                          <span className="text-xl">🐑</span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-bold">{t.sleepingLabel}</span>
                            <span className="block text-xs" style={{ color: currentTheme.muted }}>{t.sleepingHint}</span>
                          </span>
                          <span className="w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex" style={{ backgroundColor: myDirCard.sleeping ? 'var(--accent)' : currentTheme.border, justifyContent: myDirCard.sleeping ? 'flex-end' : 'flex-start' }}>
                            <span className="block w-5 h-5 rounded-full bg-white shadow" />
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Profile details */}
                    <div>
                      {sectionLabel(lang === 'ar' ? 'الملف الشخصي' : 'Profile')}
                      <div className="p-5 rounded-3xl border space-y-4" style={card}>
                        <div>
                          <label className="text-xs font-semibold block mb-1.5" style={{ color: currentTheme.muted }}>{t.displayNameLabel}</label>
                          <input
                            type="text"
                            value={profile.displayName}
                            onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                            className="w-full px-4 py-3 rounded-2xl border text-[15px] outline-none"
                            style={field}
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold block mb-1.5" style={{ color: currentTheme.muted }}>{t.bioLabel}</label>
                          <textarea
                            rows={3}
                            value={profile.bio}
                            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                            className="w-full px-4 py-3 rounded-2xl border text-[15px] outline-none resize-none"
                            style={field}
                          />
                        </div>
                        <button
                          onClick={() => handleSaveProfile({ displayName: profile.displayName, bio: profile.bio })}
                          className="w-full py-3 rounded-2xl text-white text-sm font-bold"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          {t.saveProfileBtn}
                        </button>
                      </div>
                    </div>

                    {/* Username: "available" shows only while you're changing it */}
                    <div>
                      {sectionLabel(t.yourFriendCode)}
                      <form onSubmit={handleClaimCustomFriendCode} className="p-5 rounded-3xl border space-y-2" style={card}>
                        <div className="flex items-center gap-2 px-4 py-3 rounded-2xl border" style={field}>
                          <AtSign className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                          <input
                            type="text"
                            dir="ltr"
                            maxLength={16}
                            placeholder={t.customizeCodePlaceholder}
                            value={customCodeInput}
                            onChange={(e) => setCustomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                            className="flex-1 min-w-0 bg-transparent font-bold text-[15px] tracking-wide outline-none uppercase"
                            style={{ color: currentTheme.text }}
                          />
                          {codeChanged && (
                            <button
                              type="submit"
                              disabled={savingCode || codeValidationStatus !== 'available'}
                              className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white disabled:opacity-40 shrink-0"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              {t.claimCodeBtn}
                            </button>
                          )}
                        </div>
                        {codeChanged && (
                          <p className={`text-xs font-semibold px-1 ${codeValidationStatus === 'available' ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {codeValidationStatus === 'checking' ? '…' : codeValidationStatus === 'taken' ? t.codeTaken : codeValidationStatus === 'invalid' ? t.codeInvalid : t.codeAvailable}
                          </p>
                        )}
                      </form>
                    </div>

                    {/* Account */}
                    <div>
                      {sectionLabel(t.accountStatus)}
                      <div className="rounded-3xl border overflow-hidden" style={card}>
                        <div className="px-5 py-4">
                          <p className="text-sm" style={{ color: currentTheme.muted }}>
                            {user?.isAnonymous ? t.guestStatusDesc : <>{t.signedInAs} <span dir="ltr" style={{ color: currentTheme.text }}>{user?.email}</span></>}
                          </p>
                        </div>
                        {user?.isAnonymous ? (
                          <button
                            onClick={() => setAuthModalOpen(true)}
                            className="w-full flex items-center gap-3 px-5 py-4 border-t text-sm font-bold"
                            style={{ borderColor: currentTheme.border, color: 'var(--accent)' }}
                          >
                            <LogIn className="w-5 h-5" />
                            <span>{t.signIn} / {t.signUp}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={handleSignOut}
                              className="w-full flex items-center gap-3 px-5 py-4 border-t text-sm font-semibold text-start"
                              style={{ borderColor: currentTheme.border }}
                            >
                              <LogOut className="w-5 h-5" style={{ color: currentTheme.muted }} />
                              <span className="flex-1">{t.signOut}</span>
                            </button>
                            <button
                              onClick={handleDeleteAccount}
                              disabled={deletingAccount}
                              className="w-full flex items-center gap-3 px-5 py-4 border-t text-sm font-semibold text-start text-rose-500 disabled:opacity-60"
                              style={{ borderColor: currentTheme.border }}
                            >
                              <UserX className="w-5 h-5" />
                              <span className="flex-1">{t.deleteAccount}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* About */}
                    <div>
                      {sectionLabel(lang === 'ar' ? 'عن لور' : 'About')}
                      <div className="rounded-3xl border overflow-hidden" style={card}>
                        <a href={apiUrl('/privacy.html')} className="flex items-center gap-3 px-5 py-4 text-sm font-semibold">
                          <Shield className="w-5 h-5" style={{ color: currentTheme.muted }} />
                          <span className="flex-1">{t.privacyPolicy}</span>
                          <ChevronRight className={`w-4 h-4 ${isRTL ? 'rotate-180' : ''}`} style={{ color: currentTheme.muted }} />
                        </a>
                        <a href={apiUrl('/terms.html')} className="flex items-center gap-3 px-5 py-4 border-t text-sm font-semibold" style={{ borderColor: currentTheme.border }}>
                          <FileText className="w-5 h-5" style={{ color: currentTheme.muted }} />
                          <span className="flex-1">{t.termsLink}</span>
                          <ChevronRight className={`w-4 h-4 ${isRTL ? 'rotate-180' : ''}`} style={{ color: currentTheme.muted }} />
                        </a>
                      </div>
                    </div>
                  </>
                );
              })()}

              <div className="p-5 rounded-3xl border space-y-5" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                {/* أثر: what Lore means + legacy heir */}
                <div className="space-y-3">
                  <div className="space-y-2">
                    <p className="text-xs font-bold flex items-center gap-2"><Heart className="w-4 h-4" style={{ color: 'var(--accent)' }} />{t.heirTitle}</p>
                    <p className="text-xs leading-relaxed" style={{ color: currentTheme.muted }}>{t.heirExplain}</p>
                    {myLegacy?.heirName && (
                      <p className="text-xs font-semibold">{t.heirCurrent}: <span style={{ color: 'var(--accent)' }}>{myLegacy.heirName}</span></p>
                    )}
                    {friends.length === 0 ? (
                      <p className="text-xs" style={{ color: currentTheme.muted }}>{t.heirNoFriends}</p>
                    ) : (
                      <>
                        <select
                          value={heirPickUid}
                          onChange={(e) => setHeirPickUid(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border text-sm outline-none"
                          style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
                        >
                          <option value="">{t.heirPick}</option>
                          {friends.map(f => <option key={f.uid} value={f.uid}>{f.displayName}</option>)}
                        </select>
                        <div className="flex flex-wrap gap-2">
                          {[{ id: 'posts', label: t.heirScopePosts }, { id: 'all', label: t.heirScopeAll }].map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setHeirScope(opt.id)}
                              className="px-3 py-1.5 rounded-full text-xs font-semibold border"
                              style={heirScope === opt.id ? { backgroundColor: 'var(--accent)', color: '#fff', borderColor: 'transparent' } : { borderColor: currentTheme.border, color: currentTheme.muted }}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <button onClick={handleSaveHeir} disabled={!heirPickUid} className="px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50" style={{ backgroundColor: 'var(--accent)' }}>
                            {t.heirSave}
                          </button>
                          {myLegacy && (
                            <button onClick={handleRemoveHeir} className="px-4 py-2 rounded-xl text-xs font-bold border" style={{ borderColor: currentTheme.border }}>
                              {t.heirRemove}
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {heirOfList.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold">{t.heirOfTitle}</p>
                      {heirOfList.map(l => (
                        <div key={l.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl" style={{ backgroundColor: currentTheme.surface2 }}>
                          <span className="text-sm truncate">{l.ownerName}</span>
                          {l.status === 'memorialized' ? (
                            <button onClick={() => openLegacyViewer(l)} className="text-xs font-bold" style={{ color: 'var(--accent)' }}>{t.heirOpen}</button>
                          ) : l.status === 'requested' ? (
                            <span className="text-xs" style={{ color: currentTheme.muted }}>{t.heirRequested}</span>
                          ) : (
                            <button onClick={() => handleRequestLegacy(l)} className="text-xs font-bold" style={{ color: 'var(--accent)' }}>{t.heirRequest}</button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Customer support */}
                <div className="pt-4 border-t space-y-2" style={{ borderColor: currentTheme.border }}>
                  <p className="text-xs font-bold flex items-center gap-2"><MessageSquare className="w-4 h-4" />{t.supportTitle}</p>
                  {myTickets.slice(0, 1).map(tk => (
                    <div key={tk.id} className="space-y-1.5 max-h-60 overflow-y-auto">
                      {(tk.messages || []).map((m, i) => (
                        <div key={i} className={`px-3 py-2 rounded-2xl text-sm ${m.from === 'support' ? '' : 'ms-8'}`} style={{ backgroundColor: m.from === 'support' ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : currentTheme.surface2 }}>
                          <p className="text-[10px] font-bold" style={{ color: m.from === 'support' ? 'var(--accent)' : currentTheme.muted }}>{m.from === 'support' ? t.supportReplyLabel : t.supportYou}</p>
                          <p dir="auto" className="break-words whitespace-pre-wrap">{m.text}</p>
                        </div>
                      ))}
                      {tk.status === 'closed' && <p className="text-[10px]" style={{ color: currentTheme.muted }}>{t.supportClosed}</p>}
                    </div>
                  ))}
                  <form onSubmit={handleSendSupport} className="flex gap-2">
                    <input
                      type="text"
                      value={supportText}
                      onChange={(e) => setSupportText(e.target.value)}
                      placeholder={t.supportPlaceholder}
                      dir="auto"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border text-sm outline-none"
                      style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
                    />
                    <button type="submit" disabled={!supportText.trim()} className="px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50" style={{ backgroundColor: 'var(--accent)' }}>
                      {t.supportSend}
                    </button>
                  </form>
                </div>

                {/* Blocked accounts */}
                <div className="pt-4 border-t space-y-2" style={{ borderColor: currentTheme.border }}>
                  <p className="text-xs font-bold flex items-center gap-2"><Ban className="w-4 h-4" />{t.blockedUsers}</p>
                  {blockedUsers.length === 0 ? (
                    <p className="text-xs" style={{ color: currentTheme.muted }}>{t.noBlocked}</p>
                  ) : blockedUsers.map(b => (
                    <div key={b.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl" style={{ backgroundColor: currentTheme.surface2 }}>
                      <span className="text-sm truncate">{b.displayName || b.id}</span>
                      <button onClick={() => handleUnblockUser(b.id)} className="text-xs font-bold" style={{ color: 'var(--accent)' }}>{t.unblock}</button>
                    </div>
                  ))}
                </div>

                {/* Founder panel: only for the founder account (checked by firestore.rules too) */}
                {canClaimFounder && (
                  <button
                    onClick={handleClaimFounder}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Shield className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'تفعيل لوحة المؤسِّسة' : 'Turn on founder panel'}</span>
                  </button>
                )}
                {isFounder && (
                  <div className="pt-4 border-t space-y-3" style={{ borderColor: currentTheme.border }}>
                    <p className="text-sm font-bold flex items-center gap-2"><Shield className="w-4 h-4" style={{ color: 'var(--accent)' }} />{t.founderPanel}</p>
                    <p className="text-xs font-bold">{t.supportInbox} ({allTickets.length})</p>
                    {allTickets.length === 0 ? (
                      <p className="text-xs" style={{ color: currentTheme.muted }}>{t.supportNoTickets}</p>
                    ) : allTickets.map(tk => (
                      <div key={tk.id} className="p-3 rounded-2xl space-y-2" style={{ backgroundColor: currentTheme.surface2 }}>
                        <p className="text-[11px] font-bold" style={{ color: 'var(--accent)' }}>{tk.fromName} · @{tk.fromCode}</p>
                        <div className="space-y-1 max-h-48 overflow-y-auto">
                          {(tk.messages || []).map((m, i) => (
                            <p key={i} dir="auto" className="text-sm break-words">
                              <span className="font-bold text-[11px]" style={{ color: m.from === 'support' ? 'var(--accent)' : currentTheme.muted }}>{m.from === 'support' ? t.supportReplyLabel : tk.fromName}: </span>
                              {m.text}
                            </p>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={ticketReplies[tk.id] || ''}
                            onChange={(e) => setTicketReplies(prev => ({ ...prev, [tk.id]: e.target.value }))}
                            placeholder={t.supportReplyPlaceholder}
                            dir="auto"
                            className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border text-sm outline-none"
                            style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border, color: currentTheme.text }}
                          />
                          <button onClick={() => founderReplySupport(tk)} className="px-3 py-1.5 rounded-xl text-white text-xs font-bold" style={{ backgroundColor: 'var(--accent)' }}>{t.supportSend}</button>
                          <button onClick={() => founderCloseTicket(tk)} className="px-3 py-1.5 rounded-xl text-xs font-bold border" style={{ borderColor: currentTheme.border }}>{t.supportClose}</button>
                        </div>
                      </div>
                    ))}

                    {legacyRequestsList.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <p className="text-xs font-bold">{t.legacyRequests} ({legacyRequestsList.length})</p>
                        {legacyRequestsList.map(l => (
                          <div key={l.id} className="p-3 rounded-2xl space-y-2" style={{ backgroundColor: currentTheme.surface2 }}>
                            <p className="text-sm">{l.heirName} ← {l.ownerName}</p>
                            <div className="flex gap-2">
                              <button onClick={() => founderDecideLegacy(l, true)} className="px-3 py-1.5 rounded-full text-xs font-bold text-white" style={{ backgroundColor: 'var(--accent)' }}>{t.legacyConfirm}</button>
                              <button onClick={() => founderDecideLegacy(l, false)} className="px-3 py-1.5 rounded-full text-xs font-bold border" style={{ borderColor: currentTheme.border }}>{t.legacyDecline}</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <details className="pt-2">
                      <summary className="text-xs font-bold cursor-pointer">{lang === 'ar' ? 'أعطال التطبيق' : 'App errors'} ({errorLogs.length})</summary>
                      <div className="space-y-1.5 mt-2">
                        {errorLogs.length === 0 && <p className="text-xs" style={{ color: currentTheme.muted }}>{lang === 'ar' ? 'ما فيه أعطال' : 'No errors'}</p>}
                        {errorLogs.map(e => (
                          <div key={e.id} className="p-2.5 rounded-xl flex items-start gap-2" style={{ backgroundColor: currentTheme.surface2 }}>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs break-words font-mono" dir="ltr">{e.message}</p>
                              <p className="text-[10px]" style={{ color: currentTheme.muted }}>{e.platform} · {new Date(e.at || 0).toLocaleString(lang === 'ar' ? 'ar' : 'en')}</p>
                            </div>
                            <button type="button" onClick={() => deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'error_logs', e.id)).catch(console.error)} className="p-1 shrink-0" aria-label="Delete">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </details>

                    <p className="text-xs font-bold pt-2">{t.reportsTitle} ({openReports.length})</p>
                    {openReports.length === 0 ? (
                      <p className="text-xs" style={{ color: currentTheme.muted }}>{t.noReports}</p>
                    ) : openReports.map(r => {
                      const who = userDirectory.find(u => u.uid === r.targetUid);
                      return (
                        <div key={r.id} className="p-3 rounded-2xl space-y-2" style={{ backgroundColor: currentTheme.surface2 }}>
                          <p className="text-[11px] font-bold" style={{ color: 'var(--accent)' }}>
                            {r.postId ? t.reportedPost : t.reportedUser} · {who?.displayName || r.targetUid}
                          </p>
                          {r.snippet && <p dir="auto" className="text-sm break-words">{r.snippet}</p>}
                          {renderPostMedia(r.media, true)}
                          {r.reason && <p dir="auto" className="text-xs" style={{ color: currentTheme.muted }}>{r.reason}</p>}
                          <div className="flex flex-wrap gap-2">
                            {r.postId && (
                              <button
                                onClick={async () => {
                                  if (!window.confirm(lang === 'ar' ? 'حذف اليومية؟' : 'Delete this entry?')) return;
                                  await deletePostMedia({ id: r.postId, media: [{}] }, appId);
                                  await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'public_diaries', r.postId)).catch(console.error);
                                  await founderCloseReport(r);
                                }}
                                className="px-3 py-1.5 rounded-full text-xs font-bold text-white bg-rose-500"
                              >
                                {t.deleteAsFounder}
                              </button>
                            )}
                            <button onClick={() => founderSuspendAccount(r.targetUid, r)} className="px-3 py-1.5 rounded-full text-xs font-bold border text-rose-500" style={{ borderColor: currentTheme.border }}>
                              {t.suspendAccount}
                            </button>
                            <button onClick={() => founderCloseReport(r)} className="px-3 py-1.5 rounded-full text-xs font-bold border" style={{ borderColor: currentTheme.border }}>
                              {t.dismissReport}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}


          {/* ================================================================ */}
          {/* TAB 7: FRIENDS, PUBLIC DIARY FEED, SHARED GOALS & PRIVATE CHAT   */}
          {/* ================================================================ */}
          {(activeTab === 'messages' || activeTab === 'timeline') && dmShowAdd && !selectedChatFriend && (
            <div className="space-y-6">
              {/* Custom Friend Code Selector & Add Friend Row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-5 rounded-3xl border space-y-3" style={{ backgroundColor: currentTheme.surface, borderColor: currentTheme.border }}>
                  {/* Search & Add Friend by Custom Code */}
                  <form onSubmit={handleSendFriendRequest} className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      placeholder={t.addFriendPlaceholder}
                      value={friendSearchCode}
                      onChange={(e) => setFriendSearchCode(e.target.value)}
                      className="flex-1 px-3.5 py-2.5 rounded-xl border text-xs outline-none uppercase font-mono"
                      style={{ backgroundColor: currentTheme.surface2, borderColor: currentTheme.border, color: currentTheme.text }}
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-xs font-semibold"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{t.addBtn}</span>
                    </button>
                  </form>

                  {/* Incoming Requests */}
                  {friendRequests.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <p className="text-xs font-bold text-rose-400">{t.incomingRequests} ({friendRequests.length})</p>
                      {friendRequests.map(req => (
                        <div key={req.id} className="flex items-center justify-between p-2.5 rounded-xl" style={{ backgroundColor: currentTheme.surface2 }}>
                          <button type="button" onClick={() => openUserProfile(req.fromUid, { authorName: req.fromName, authorAvatar: req.fromAvatar })} className="text-xs font-semibold text-start">{req.fromName} (@{req.fromCode})</button>
                          <button
                            onClick={() => handleAcceptFriendRequest(req)}
                            className="px-3 py-1 rounded-lg text-xs font-bold text-white bg-emerald-500"
                          >
                            {t.acceptBtn}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>

            </div>
          )}

        </div>
      </main>
    </div>
  );
}
