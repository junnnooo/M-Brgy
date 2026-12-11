const { createApp } = Vue;

// Today's date in Philippine time (YYYY-MM-DD). toISOString() is UTC, which gives yesterday's date
// between midnight and 8 AM in Manila.
const todayString = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

// Password: 8 characters minimum (was 6). Same number as MIN_PASSWORD in server/routes/auth.js
const MIN_PASSWORD = 8;

// Reference numbers: <brgy PSGC>-<10|20|21>-<year>-<5 digits>[-<update>], dashes optional.
//                    10 = document request, 20 = concern report, 21 = update to a concern report.
const parseRef = (value) => {
  const m = String(value ?? "")
    .replace(/\s+/g, "")
    .match(/^(\d{10})-?(\d{2})-?(\d{4})-?(\d{5})(?:-?(\d{2,}))?$/);
  if (!m) return null;
  const [, brgy, type, year, no, update] = m;
  return { type, canonical: `${brgy}-${type}-${year}-${no}${update ? "-" + update : ""}` };
};

// Dismissed emergency banner: remembered per resident account, in this browser only
const DISMISSED_KEY = "kabrgy_dismissed_alerts";
const loadDismissed = () => {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) || "{}") || {};
  } catch (e) {
    return {};
  }
};
const saveDismissed = (map) => {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(map));
  } catch (e) {
    /* storage unavailable: the dismissal only lasts for this visit */
  }
};

// Notification sounds (paths are relative to client/app/index.html)
const SOUNDS = {
  regular: new Audio("../assets/sound/Notif_Sound.wav"),
  emergency: new Audio("../assets/sound/Emergency_Notif_Sound.wav"),
};
Object.values(SOUNDS).forEach((a) => (a.preload = "auto"));

// Several sources (bell, announcements, alerts) can report something new in the same poll.
// Requests are gathered for a moment and ONE sound plays (emergency wins), so nothing overlaps or restarts.
let pendingSound = null;
let soundTimer = null;
const playSound = (kind) => {
  if (kind === "emergency" || !pendingSound) pendingSound = kind;
  if (soundTimer) return;
  soundTimer = setTimeout(() => {
    const a = SOUNDS[pendingSound];
    pendingSound = soundTimer = null;
    if (!a.paused && !a.ended) return; // already playing: never restart it
    Object.values(SOUNDS).forEach((x) => { if (x !== a) x.pause(); });
    a.currentTime = 0;
    a.play().catch(() => {
      /* blocked until the user has clicked/tapped the page once */
    });
  }, 600);
};

// Browsers only allow sound after a user gesture. On the first click/key/tap,
// "prime" both sounds silently so later polled notifications can play.
const unlockSounds = () => {
  Object.values(SOUNDS).forEach((a) => {
    a.muted = true;
    a.play()
      .then(() => {
        a.pause();
        a.currentTime = 0;
        a.muted = false;
      })
      .catch(() => (a.muted = false));
  });
  ["pointerdown", "keydown"].forEach((ev) => document.removeEventListener(ev, unlockSounds));
};
["pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, unlockSounds));

const TIME_SLOTS = [
  { value: "08:00", label: "8:00 AM" },
  { value: "09:00", label: "9:00 AM" },
  { value: "10:00", label: "10:00 AM" },
  { value: "13:00", label: "1:00 PM" },
  { value: "14:00", label: "2:00 PM" },
  { value: "15:00", label: "3:00 PM" },
];

// Reaching one of these statuses is final: the item is moved to the archive automatically.
const FINAL_STATUS = {
  doc: ["Completed", "Rejected"],
  report: ["Resolved", "Rejected"],
};

// Account moderation + limits (the server enforces the same numbers)
const MAX_WARNINGS = 3;
const MAX_ACTIVE = 3;
const LIVE_STATUS = {
  doc: ["Pending", "Approved", "Ready for Pickup"],
  report: ["Submitted", "Received", "In Progress"],
};
// Documents allowed per submission: Barangay 1 to 8 allow 2, every other barangay allows 3.
//                                   The number is read from the barangay name, e.g. "Lantic (Barangay 13)".
const docLimitFor = (name) => {
  const n = Number(String(name || "").match(/barangay\s*(\d+)/i)?.[1]);
  return n >= 1 && n <= 8 ? 2 : 3;
};

// Admin side bar: collapsed or not, remembered in this browser
// "collapsed" = the side panel is NOT pinned: it rests as an icon rail and opens while you use it
// Sections a Super Admin can switch on/off for a staff account (keys match the server)
const SECTION_INFO = [
  { key: "residents", label: "Residents", desc: "Resident accounts: verify, warn, deactivate and view full details." },
  { key: "requests", label: "Document requests", desc: "Review, approve or reject document requests." },
  { key: "reports", label: "Concern reports", desc: "Review and update concern reports." },
  { key: "announcements", label: "Announcements", desc: "Announcements and emergency alerts." },
  { key: "settings", label: "Barangay settings", desc: "Open the Barangay settings page. Only the Owner can save changes." },
];
// which admin page needs which section
const PAGE_SECTION = { request: "requests", report: "reports", verifications: "residents", resident: "residents", review: "residents", documents: "requests", reports: "reports", posts: "announcements", settings: "settings", cache: "settings" };
const SIDEBAR_KEY = "kabrgy_sidebar_collapsed";
const SIDEBAR_UNPIN_MS = 2500; // after un-pinning, the panel stays open this long, then retracts
const SIDEBAR_LEAVE_MS = 700; // after the pointer/focus leaves an unpinned panel
const loadSidebar = () => {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch (e) {
    return false;
  }
};

const blankStanding = () => ({
  deactivated: false, deactivation_reason: "", deactivated_at: "", warnings: [], appeal: null,
});
const blankResident = () => ({
  first_name: "", middle_name: "", last_name: "",
  email: "", address: "", contact_number: "",
  birthdate: "", sex: "", civil_status: "", verified: false,
  ...blankStanding(),
});

// Online verification. Same lists as server/utils/verification.js
const ID_TYPES = [
  "Philippine National ID", "Driver's License", "Philippine Passport", "UMID / SSS / GSIS", "PRC ID", "Others",
];
const NO_BACK_TYPES = ["Philippine Passport", "Others"]; // only the front photo is asked
const VERIF_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const blankVerif = () => ({
  status: null, // from GET /api/verification/me (null = still loading)
  form: { id_type: "", other_id_name: "", proof_name: "", consent: false },
  files: { front: null, back: null, selfie: null, proof: null },
  previews: { front: "", back: "", selfie: "", proof: "" },
  step: 1, // Get verified page: 1 details, 2 valid ID, 3 selfie, 4 check everything
  returnToReview: false, // came back from the last step to change something
  uploaded: {}, // photos already on Cloudinary, kept so a failed send does not upload them again
  busy: false,
  progress: "",
  error: "",
});
const defaultSettings = () => ({
  name: "kaBRGY", display: "", logo: "", address: "", hours: "", contact: "", email: "", facebook: "", hotline: "", about: "",
});
// The public barangay profile from the server, in the shape the screens use
const settingsFromProfile = (p) => ({
  name: p.brgy_name || "", display: p.display_name || "", logo: p.logo_url || "", address: p.address || "",
  hours: p.office_hours || "", contact: p.contact_number || "", email: p.email || "", facebook: p.facebook_url || "",
  hotline: p.emergency_hotline || "", about: p.about || "",
});
const blankSignup = () => ({ first_name: "", last_name: "", email: "", brgy_id: "", password: "", confirm: "" });
const blankChange = () => ({ current: "", next: "", confirm: "" });
const blankPost = () => ({ title: "", type: "Announcement", body: "", date: todayString() });
const blankDocumentForm = () => ({
  province_id: "", municipality_id: "", brgy_id: "",
  service_type_ids: [], purpose: "", date: "", time: "",
});
const blankReportForm = () => ({
  province_id: "", municipality_id: "", brgy_id: "",
  category: "", location: "", description: "",
});

createApp({
  data() {
    return {
      booting: true,
      me: null,
      resident: blankResident(),
      verif: blankVerif(),
      contactEdit: { open: false, value: "", busy: false },
      // Account update request (verified resident): the latest status, and the form
      upd: { status: null, open: false, form: {}, reason: "", busy: false, error: "" },
      // Account update requests waiting for staff (and the one being rejected)
      updRequests: [],
      updReject: null,
      // Activity Log (Super Admin and Owner)
      activity: { logs: [], more: false, loading: false, error: "", category: "", search: "", categories: [], keepDays: 30 },
      // Barangay Cache page (Super Admin, testing only)
      cache: { tab: "images", images: [], imageTotal: 0, accounts: [], loading: false, imageError: "", accountError: "", selImages: [], selAccounts: [], focus: null, thumbs: {}, confirmOpen: false, confirm: "", busy: false, confirmError: "", mode: "selected" },
      smsBox: { loaded: false, enabled: false, ready: true, configured: true, max: 40, busy: false },
      settings: defaultSettings(),
      settingsDraft: defaultSettings(),
      logoDraft: { file: null, preview: "", remove: false },
      settingsTab: "bio",
      settingsBusy: false,
      settingsReady: true,

      // Data Lists: loaded from the API on boot or when the barangay changes
      locations: [],
      services: [],
      posts: [],
      alerts: [],
      requests: [],
      reports: [],
      profiles: [],
      notifications: [],
      knownNotifIds: null, // ids already seen, used to play a sound only for new notifications
      knownPostIds: null,
      knownAlertIds: null,
      archivedPosts: [], // staff only: archived announcements (hidden from residents)
      archivedAlerts: [], // staff only: archived emergency alerts

      authMode: "login",
      authError: "",
      showPw: { login: false, signup: false, confirm: false, cpCurrent: false, cpNew: false, cpConfirm: false },
      // Change Password (temporary password -> new password)
      changeForm: blankChange(),
      changeError: "",
      changeBusy: false,
      minPassword: MIN_PASSWORD,
      loginForm: { email: "", password: "" },
      signupForm: blankSignup(),
      page: "home",
      adminPage: "overview",
      sidebarCollapsed: loadSidebar(),
      sidebarPeek: false, // an unpinned panel is temporarily open (hover, focus, or just after un-pinning)
      sidebarTimer: null,
      announcementFilter: "All",
      requestFilter: "All",
      reportFilter: "All",
      documentForm: blankDocumentForm(),
      reportForm: blankReportForm(),
      reportPhotos: [], // photos picked for the concern report: { id, file, url }
      reportBusy: false,
      detailPhotoUrls: [], // picture links of the report open in Report Details
      detailPhotoError: false,
      postForm: blankPost(),

      // admin tables: search by email + Active / Archived views
      verifSearch: "",
      docSearch: "",
      reportSearch: "",
      docView: "active",
      reportView: "active",
      verifFilter: "all",
      annView: "active",
      annTypeFilter: "All",
      deletingId: "",
      docSelected: [],
      reportSelected: [],
      dismissedAlerts: loadDismissed(),

      // Track Status: one lookup for either a document request (-10-) or a concern report (-20-/-21-)
      trackId: "",
      trackSearched: false,
      trackLoading: false,
      trackSeq: 0,
      trackedItem: null,
      trackPhotoUrls: [], // the resident's own photos of the tracked concern report
      trackPhotoError: false,
      docStatusFilter: "All",
      reportStatusFilter: "All",
      docExpanded: false,
      reportExpanded: false,
      trackLimit: 3, // rows shown before "See all"

      // Reject dialog: staff must give a reason before rejecting a request or a report
      rejectDialog: null,
      rejectError: "",

      // Online verification: requests waiting for review, the open review page, the zoomed photo
      verifRequests: [],
      reviewView: null,
      zoomPhoto: null,

      // Account moderation: staff dialog (warn / deactivate / deny an appeal), resident appeal + warning pop-up
      accountDialog: null,
      markDialog: null,
      accountError: "",
      warnDialog: null,
      detailTab: "details",
      maxReportPhotos: 3,
      detailView: null, // Request Details / Report Details page: { kind: "doc"|"report", id, from }
      residentView: null, // the full details page of one resident
      residentTab: "details", // which tab of that page is open
      staffView: null, // the details page of one staff account (Super Admin)
      staffTab: "access",
      staffDraft: [], // the sections switched on in the Access tab, not saved yet
      staffSaving: false,
      staffSaved: false,
      sectionInfo: SECTION_INFO,
      appealText: "",
      warningAck: false,

      // Super Admin only: account modification (staff + residents), create staff account
      modTab: "staff",
      modSearch: "",
      modList: [],
      modTotal: 0,
      modLoading: false,
      modSeq: 0,
      modTimer: null,
      modDialog: null,
      modError: "",
      createDialog: null,
      createError: "",
      copied: false,
      copyTimer: null,

      // Document form location: locked to the resident's own barangay until they confirm a change
      docLocationUnlocked: false,
      reportLocationUnlocked: false,
      locationWarn: false,
      locationWarnTarget: "doc", // which form the warning is about: "doc" or "report"

      isPhone: false, // phone-sized screen (640px and below), kept in sync in mounted()
      expandedAnn: {}, // announcement cards opened on the Announcements page (phones show them collapsed)
      annChipsHidden: false, // the sticky filter chips tuck away while scrolling far down (phones)
      notifOpen: false,
      menuOpen: false, // the avatar dropdown (Profile / Track Status / Log out)
      modal: "",
      modalTitle: "",
      modalMessage: "",
      modalRef: "",
      modalNext: "home",
      toast: "",
      smsNote: null,
      showPostForm: false,
    };
  },
  computed: {
    today() {
      return todayString();
    },
    role() {
      if (!this.me) return null;
      return this.me.is_staff ? "admin" : "resident";
    },
    /* the name residents see: the display name if the barangay set one */
    brgyLabel() {
      return this.settings.display || this.settings.name || "Barangay Hall";
    },
    canEditSettings() {
      return this.can("settings");
    },
    /* the picture shown in the settings form (a new one that is not saved yet, or the saved one) */
    logoShown() {
      if (this.logoDraft.remove) return "";
      return this.logoDraft.preview || this.settings.logo || "";
    },
    settingsDirty() {
      const a = this.settingsDraft, b = this.settings;
      return ["name", "display", "address", "hours", "contact", "email", "facebook", "hotline", "about"].some((k) => (a[k] || "") !== (b[k] || ""))
        || Boolean(this.logoDraft.file) || this.logoDraft.remove;
    },
    /* super admin (the "Admin" role, the Owner too) */
    isSuper() {
      return Boolean(this.me && this.me.is_super);
    },
    /* nothing switched on for this staff account: the panel only shows a notice */
    noSections() {
      return this.role === "admin" && !this.isSuper && !SECTION_INFO.some((s) => this.can(s.key));
    },
    staffDirty() {
      const v = this.staffView;
      if (!v || !v.data) return false;
      const a = [...this.staffDraft].sort().join(",");
      const b = [...v.data.sections].sort().join(",");
      return a !== b;
    },
    /* owner: the only one who sees every barangay, a super admin stays in their own */
    isOwner() {
      return Boolean(this.me && this.me.is_owner);
    },
    /* still on a temporary password: the Change Password screen comes before anything else */
    mustChange() {
      return Boolean(this.me && this.me.must_change_password);
    },
    residentName() {
      const r = this.resident;
      return [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(" ");
    },
    residentInitial() {
      return (this.resident.first_name || "R").charAt(0).toUpperCase();
    },

    /* online verification (resident) */
    verifState() {
      const st = this.verif.status;
      if (!st) return "";
      // the waiting time is over: show the form again without waiting for the next refresh
      if (st.state === "locked" && st.locked_until && new Date(st.locked_until) <= new Date()) return "can_submit";
      return st.state;
    },
    // Name, address, birthdate, sex and civil status can't be changed while verified or waiting for review
    detailsLocked() {
      return this.resident.verified || this.verifState === "pending_review";
    },
    lockedNote() {
      if (this.resident.verified) {
        return "Your details are locked because your account is verified. You can still change your contact number. To change the others, send an account update request above.";
      }
      if (this.verifState === "pending_review") {
        return "Your details are locked while your verification is being reviewed. You can still change your contact number.";
      }
      return "You can't edit these here. Press Get verified above to add or change your details. You can still change your contact number.";
    },
    idTypes() {
      return ID_TYPES;
    },
    needsBack() {
      const t = this.verif.form.id_type;
      return Boolean(t) && !NO_BACK_TYPES.includes(t);
    },
    photoSlots() {
      const t = this.verif.form.id_type;
      if (!t) return [];
      const front =
        t === "Others"
          ? { key: "front", label: "Photo of your document", hint: "Make sure your name can be read." }
          : t === "Philippine Passport"
            ? { key: "front", label: "Passport photo page", hint: "The page with your picture and name." }
            : { key: "front", label: "ID front", hint: "All four corners must be inside the photo." };
      return [
        front,
        ...(this.needsBack ? [{ key: "back", label: "ID back", hint: "The back side of the same ID." }] : []),
        { key: "selfie", label: "Selfie with your ID", hint: "Hold your ID next to your face. Your face and the ID must both be clear." },
        {
          key: "proof", label: "Proof of residency", optional: true,
          hint: "Only if your ID has a different address. Example: a bill with your name and address.",
        },
      ];
    },
    canSubmitVerif() {
      const f = this.verif.form;
      if (!f.id_type || !f.consent) return false;
      if (f.id_type === "Others" && !f.other_id_name.trim()) return false;
      return this.photoSlots.filter((s) => !s.optional).every((s) => this.verif.files[s.key]);
    },
    wizardSteps() {
      return ["Your details", "Valid ID", "Selfie", "Review"];
    },
    // the photo boxes of the current step: ID front, back and proof on step 2, the selfie on step 3
    stepSlots() {
      const keys = this.verif.step === 3 ? ["selfie"] : ["front", "back", "proof"];
      return this.photoSlots.filter((s) => keys.includes(s.key));
    },
    canNext() {
      const v = this.verif;
      const f = v.form;
      if (v.step === 2) {
        if (!f.id_type) return false;
        if (f.id_type === "Others" && !f.other_id_name.trim()) return false;
        return this.photoSlots.filter((s) => ["front", "back"].includes(s.key)).every((s) => v.files[s.key]);
      }
      if (v.step === 3) return Boolean(v.files.selfie);
      return false;
    },
    lockedUntilText() {
      const st = this.verif.status;
      if (!st || !st.locked_until) return "";
      return new Date(st.locked_until).toLocaleString("en-PH", {
        timeZone: "Asia/Manila", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
      });
    },
    profileStatus() {
      if (this.resident.verified) return { label: "Verified resident", short: "Verified", cls: "status-done" };
      if (this.verifState === "pending_review") return { label: "Under review", short: "In review", cls: "status-submitted" };
      return { label: "Pending verification", short: "Pending", cls: "status-pending" };
    },
    verifyNote() {
      return this.verifState === "pending_review"
        ? {
            title: "Your verification is under review",
            text: "Barangay staff are checking your ID and selfie. You will get a notification. Until then you can't request documents or send concern reports.",
            button: "See my status",
          }
        : {
            title: "Your account is not verified yet",
            text: "Only verified accounts can request documents or send concern reports. Open your profile and press Get verified to send your details, a valid ID and a selfie. You can also visit the barangay hall.",
            button: "Go to my profile",
          };
    },
    timeSlots() {
      return TIME_SLOTS;
    },
    allBarangays() {
      const list = [];
      for (const p of this.locations)
        for (const m of p.municipalities)
          for (const b of m.barangays)
            list.push({
              brgy_id: b.brgy_id,
              label: `${b.brgy_name} — ${m.municipality_name}, ${p.province_name}`,
            });
      return list;
    },
// Table Separation: Announcements, Requests, Reports, Profiles
    announcements() {
      return [...this.posts, ...this.alerts].sort((a, b) => b.date.localeCompare(a.date));
    },
    latestAnnouncements() {
      return this.announcements.slice(0, 3);
    },
    archivedAnnouncements() {
      return [...this.archivedPosts, ...this.archivedAlerts].sort((a, b) => b.date.localeCompare(a.date));
    },
    adminAnnouncements() {
      const list = this.annView === "archived" ? this.archivedAnnouncements : this.announcements;
      return list.filter((a) => this.annTypeFilter === "All" || a.type === this.annTypeFilter);
    },
    cacheSelCount() {
      return this.cache.selImages.length + this.cache.selAccounts.length;
    },
    cacheTabAllSelected() {
      const c = this.cache;
      const list = c.tab === "images" ? c.images : c.accounts;
      const sel = c.tab === "images" ? c.selImages : c.selAccounts;
      return list.length > 0 && sel.length === list.length;
    },
    cacheSummary() {
      const c = this.cache;
      const parts = [];
      if (c.mode === "all") {
        if (c.imageTotal) parts.push(`all ${c.imageTotal} image${c.imageTotal === 1 ? "" : "s"}`);
        if (c.accounts.length) parts.push(`all ${c.accounts.length} deleted account${c.accounts.length === 1 ? "" : "s"}`);
      } else {
        if (c.selImages.length) parts.push(`${c.selImages.length} image${c.selImages.length === 1 ? "" : "s"}`);
        if (c.selAccounts.length) parts.push(`${c.selAccounts.length} deleted account${c.selAccounts.length === 1 ? "" : "s"}`);
      }
      return parts.join(" and ") || "nothing";
    },
    emergencyCount() {
      return this.announcements.filter((a) => a.type === "Emergency").length;
    },
    recentAdminAnnouncements() {
      return this.announcements.slice(0, 5);
    },
    // Sticky: an alert stays on screen for as long as the server still lists it. It never times out
    // on its own. It goes away when the resident dismisses it (X) or when it is archived/deleted,
    // which the 10-second refresh notices. If a refresh fails, the current banner simply stays.
    activeAlert() {
      return [...this.alerts].sort((x, y) => String(y.starts_at).localeCompare(String(x.starts_at)))[0] || null;
    },
    emergencyDismissed() {
      return Boolean(
        this.me && this.activeAlert && this.dismissedAlerts[this.me.id] === this.activeAlert.id,
      );
    },
    // Account moderation:
    maxWarnings() {
      return MAX_WARNINGS;
    },
    activeProfiles() {
      return this.profiles.filter((p) => !p.deactivated);
    },
    deactivatedProfiles() {
      return this.profiles.filter((p) => p.deactivated);
    },
    pendingAppeals() {
      return this.deactivatedProfiles.filter((p) => p.appeal && p.appeal.status === "Pending");
    },
    // the 5 newest accounts, newest first (the server sends them newest first)
    recentProfiles() {
      return this.activeProfiles.slice(0, 5);
    },
    // the 5 online verification requests that waited longest, the first one sent is on top
    recentVerifRequests() {
      return this.verifRequests.slice(0, 5);
    },
    // Per-resident limits: only in-progress items count; a final status frees a slot
    maxActiveRequests() {
      return MAX_ACTIVE;
    },
    activeDocCount() {
      return this.residentRequests.filter((r) => LIVE_STATUS.doc.includes(r.status)).length;
    },
    activeReportCount() {
      return this.residentReports.filter((r) => LIVE_STATUS.report.includes(r.status)).length;
    },
    docLimitReached() {
      return this.activeDocCount >= MAX_ACTIVE;
    },
    reportLimitReached() {
      return this.activeReportCount >= MAX_ACTIVE;
    },
    docLimit() {
      const b = this.brgys(this.documentForm).find((x) => x.brgy_id === this.documentForm.brgy_id);
      return b ? docLimitFor(b.brgy_name) : 0;
    },
    // The location pickers are read-only while they show the resident's registered barangay.
    // If we cannot work out that barangay, nothing is locked so the form stays usable.
    docLocationLocked() {
      return Boolean(this.me?.brgy_id && this.findLocation(this.me.brgy_id)) && !this.docLocationUnlocked;
    },
    reportLocationLocked() {
      return Boolean(this.me?.brgy_id && this.findLocation(this.me.brgy_id)) && !this.reportLocationUnlocked;
    },
    residentRequests() {
      return this.requests;
    },
    residentReports() {
      return this.reports;
    },
    residentNotifications() {
      return this.notifications;
    },
    unreadCount() {
      return this.notifications.filter((n) => !n.read).length;
    },
    filteredAnnouncements() {
      return this.announcements.filter(
        (a) => this.announcementFilter === "All" || a.type === this.announcementFilter,
      );
    },
    // not verified and has not sent an online request yet (fresh accounts)
    unverifiedResidents() {
      return this.activeProfiles.filter((p) => !p.verified && !this.requestByResident[p.id]);
    },
    // not verified and waiting for staff review
    pendingResidents() {
      return this.activeProfiles.filter((p) => !p.verified && this.requestByResident[p.id]);
    },
    // resident id -> the online request waiting for review
    requestByResident() {
      return Object.fromEntries(this.verifRequests.map((r) => [r.resident.id, r]));
    },
    verifiedResidents() {
      return this.activeProfiles.filter((p) => p.verified);
    },
    activeRequests() {
      return this.requests.filter((r) => !r.archived);
    },
    archivedRequests() {
      return this.requests.filter((r) => r.archived);
    },
    activeReports() {
      return this.reports.filter((r) => !r.archived);
    },
    archivedReports() {
      return this.reports.filter((r) => r.archived);
    },
    pendingRequests() {
      return this.activeRequests.filter((r) => r.status === "Pending");
    },
    openReports() {
      return this.activeReports.filter((r) => r.status !== "Resolved");
    },
    filteredProfiles() {
      const base =
        this.verifFilter === "deactivated"
          ? this.deactivatedProfiles
          : this.verifFilter === "unverified"
            ? this.unverifiedResidents
            : this.verifFilter === "verified"
            ? this.verifiedResidents
            : this.verifFilter === "pending"
              ? this.pendingResidents
              : this.activeProfiles;
      return base.filter((p) => this.matches(this.verifSearch, [p.email, p.name, p.address]));
    },
    filteredRequests() {
      const list = this.docView === "archived" ? this.archivedRequests : this.activeRequests;
      return list.filter(
        (r) =>
          (this.requestFilter === "All" || r.status === this.requestFilter) &&
          this.matches(this.docSearch, [r.email, r.name, r.ref]),
      );
    },
    filteredReports() {
      const list = this.reportView === "archived" ? this.archivedReports : this.activeReports;
      return list.filter(
        (r) =>
          (this.reportFilter === "All" ||
            (this.reportFilter === "Open" ? r.status !== "Resolved" : r.status === this.reportFilter)) &&
          this.matches(this.reportSearch, [r.email, r.name, r.ref]),
      );
    },
    documentStatuses() {
      return ["Pending", "Approved", "Ready for Pickup", "Completed"];
    },
    reportStatuses() {
      return ["Submitted", "Received", "In Progress", "Resolved"];
    },
    // Track Status lists: status dropdown, and "See all" / "See less"
    docFilterOptions() {
      return ["All", ...this.documentStatuses, "Rejected"];
    },
    reportFilterOptions() {
      return ["All", ...this.reportStatuses, "Rejected"];
    },
    filteredResidentRequests() {
      return this.residentRequests.filter(
        (r) => this.docStatusFilter === "All" || r.status === this.docStatusFilter,
      );
    },
    filteredResidentReports() {
      return this.residentReports.filter(
        (r) => this.reportStatusFilter === "All" || r.status === this.reportStatusFilter,
      );
    },
    visibleRequests() {
      return this.docExpanded
        ? this.filteredResidentRequests
        : this.filteredResidentRequests.slice(0, this.trackLimit);
    },
    visibleReports() {
      return this.reportExpanded
        ? this.filteredResidentReports
        : this.filteredResidentReports.slice(0, this.trackLimit);
    },
    // the request or report shown on its details page (taken from the live lists, so status changes show at once)
    detailItem() {
      const d = this.detailView;
      if (!d) return null;
      return (d.kind === "doc" ? this.requests : this.reports).find((x) => x.id === d.id) || null;
    },
    // the one button that moves the item to its next step
    detailNext() {
      const d = this.detailView, it = this.detailItem;
      return d && it ? this.nextStepOf(d.kind, it) : null;
    },
    // up to 3 picture links of a concern report (empty until residents can attach pictures)
    detailPhotos() {
      return this.detailPhotoUrls.filter(Boolean).slice(0, this.maxReportPhotos);
    },
    adminTitle() {
      return {
        overview: "Official Dashboard",
        verifications: "Resident Accounts",
        resident: "Resident Details",
        accounts: "Account Modification",
        staff: "Staff Details",
        request: "Request Details",
        report: "Report Details",
        documents: "Document Requests",
        reports: "Concern Reports",
        posts: "Announcements & Alerts",
        settings: "Barangay Settings",
        cache: "Barangay Cache",
        activity: "Activity Log",
      }[this.adminPage];
    },
  },
  watch: {
    "documentForm.brgy_id"() {
      const max = this.docLimit;
      const ids = this.documentForm.service_type_ids;
      if (max && ids.length > max) {
        this.documentForm.service_type_ids = ids.slice(0, max);
        this.notify(`This barangay allows up to ${max} documents per request. Your selection was trimmed.`);
      }
    },
    // always show the newest verification status when the resident opens My account
    page(p) {
      if (p === "account" || p === "verify") { this.loadVerification(true); this.loadUpdate(true); }
    },
    // a bulk selection never survives a change of what is on screen
    docStatusFilter() { this.docExpanded = false; },
    reportStatusFilter() { this.reportExpanded = false; },
    docView() { this.docSelected = []; },
    requestFilter() { this.docSelected = []; },
    docSearch() { this.docSelected = []; },
    reportView() { this.reportSelected = []; },
    reportFilter() { this.reportSelected = []; },
    reportSearch() { this.reportSelected = []; },
    adminPage() {
      // a page this account has no access to (restricted staff) never opens
      if (!this.pageAllowed(this.adminPage)) {
        this.adminPage = "overview";
        return;
      }
      this.docSelected = [];
      this.reportSelected = [];
      if (this.adminPage === "accounts") this.queueModLoad(0);
      if (this.adminPage === "settings") { this.settingsTab = "bio"; this.openSettingsForm(); this.loadSms(); }
      if (this.adminPage === "activity") this.loadActivity(true);
      if (this.adminPage === "cache") {
        Object.assign(this.cache, { tab: "images", selImages: [], selAccounts: [] }); // a fresh start every time the page opens
        this.loadCache();
      }
      else this.freeCache();
    },
    modTab() {
      this.modSearch = "";
      this.modList = [];
      this.modTotal = 0;
      this.queueModLoad(0);
    },
    modSearch() { this.queueModLoad(300); },
    "activity.category"() { if (this.adminPage === "activity") this.loadActivity(true); },
    "activity.search"() {
      if (this.adminPage !== "activity") return;
      clearTimeout(this.activityTimer);
      this.activityTimer = setTimeout(() => this.loadActivity(true), 300);
    },
    notifications(list) {
      // Only residents get the bell. Logged out: forget everything so the next login starts fresh.
      if (this.role !== "resident") {
        this.knownNotifIds = null;
        return;
      }
      const ids = new Set(list.map((n) => String(n.id)));
      if (this.knownNotifIds) {
        const fresh = list.filter((n) => !n.read && !this.knownNotifIds.has(String(n.id)));
        if (fresh.length) playSound(fresh.some((n) => n.kind === "alert") ? "emergency" : "regular");
      }
      this.knownNotifIds = ids; // first run after login just records what's already there
    },
    posts(list) { this.boardSound(list, "knownPostIds", "regular"); },
    alerts(list) { this.boardSound(list, "knownAlertIds", "emergency"); },
  },
  methods: {
    // The Session: On boot, check if the user is logged in and load their session data,
    //              including their profile and related records. If the access token is invalid, clear it and reset the user state.
    async boot() {
      api.onAuthLost = () => this.logout();
      try {
        this.locations = await api.get("/locations");
      } catch (e) {
        this.authError = e.message;
      }
      if (api.accessToken) {
        try {
          await this.loadSession();
        } catch (e) {
          api.clearTokens();
          this.me = null;
        }
      }
      this.booting = false;
    },
    async loadSession() {
      const me = await api.get("/auth/me");
      this.applyMe(me);
      if (me.must_change_password) return; // the server only answers /auth/me until the password is changed
      await this.loadAll();
      await this.loadBarangayProfile();
      if (this.role === "resident") { this.loadVerification(true); this.loadUpdate(true); }
    },
    // The barangay's picture, display name, address, hours and contact details (public, so it is its own call)
    async loadBarangayProfile() {
      const id = this.me && this.me.brgy_id;
      if (!id) return;
      try {
        const p = await api.get(`/barangays/${id}/profile`);
        Object.assign(this.settings, settingsFromProfile(p));
        this.settingsReady = p.ready !== false;
      } catch (e) {
        /* keep what we have, the next poll tries again */
      }
    },
    applyMe(me) {
      this.me = me;
      this.resident = {
        first_name: me.first_name,
        middle_name: me.middle_name,
        last_name: me.last_name,
        email: me.email,
        address: me.address,
        contact_number: me.contact_number,
        birthdate: me.birthdate || "",
        sex: me.sex || "",
        civil_status: me.civil_status || "",
        verified: me.verified,
        ...this.standingOf(me),
      };
      this.warningAck = !me.deactivated && me.warnings.some((w) => !w.seen);
      if (me.barangay) {
        Object.assign(this.settings, {
          name: me.barangay.brgy_name,
          address: me.barangay.address || "",
          hours: me.barangay.office_hours || "",
        });
      }
    },
    standingOf(me) {
      return {
        deactivated: Boolean(me.deactivated),
        deactivation_reason: me.deactivation_reason || "",
        deactivated_at: me.deactivated_at || "",
        warnings: me.warnings || [],
        appeal: me.appeal || null,
      };
    },
    // Poll for a new warning or a deactivation without touching the profile form the resident may be editing
    async refreshStanding() {
      if (this.role !== "resident") return;
      try {
        const me = await api.get("/auth/me");
        Object.assign(this.resident, this.standingOf(me));
        this.me = { ...this.me, ...this.standingOf(me) };
        // Approved (or revoked) by staff while the resident has the page open. Only the status changes here,
        // the details form is left alone because the resident may be typing in it.
        if (me.verified !== this.resident.verified) {
          this.resident.verified = me.verified;
          this.me = { ...this.me, verified: me.verified };
          await this.loadVerification(true);
          await this.loadUpdate(true); // can_request changes when the account becomes verified
        } else if (this.verif.status && ["pending_review", "locked"].includes(this.verif.status.state)) {
          await this.loadVerification(true);
        }
        if (me.verified && this.upd.status && this.upd.status.pending) await this.loadUpdate(true);
        if (me.barangay) {
          Object.assign(this.settings, {
            name: me.barangay.brgy_name,
            address: me.barangay.address || "",
            hours: me.barangay.office_hours || "",
          });
        }
        if (!me.deactivated && me.warnings.some((w) => !w.seen)) this.warningAck = true;
      } catch (e) {
        /* the next poll will try again */
      }
    },
    async loadAll() {
      const q = this.me.brgy_id ? `?brgy_id=${this.me.brgy_id}` : "";
      const staff = this.role === "admin";
      // restricted staff only fetch what they may see (the server answers 403 for the rest)
      const ok = (s) => !staff || this.can(s);
      const none = Promise.resolve([]);
      const [posts, alerts, notifications, requests, reports, profiles, archivedPosts, archivedAlerts] =
        await Promise.all([
          ok("announcements") ? api.get(`/announcements${q}`) : none,
          ok("announcements") ? api.get(`/alerts${q}`) : none,
          api.get("/notifications"),
          !ok("requests") ? none : api.get(staff ? "/requests" : "/requests/mine"),
          !ok("reports") ? none : api.get(staff ? "/reports" : "/reports/mine"),
          staff && this.can("residents") ? api.get("/accounts") : none,
          staff && this.can("announcements") ? api.get("/announcements/archived") : none,
          staff && this.can("announcements") ? api.get("/alerts/archived") : none,
        ]);
      Object.assign(this, {
        posts, alerts, notifications, requests, reports, profiles, archivedPosts, archivedAlerts,
      });
      if (staff) { await this.loadVerifRequests(); await this.loadUpdRequests(); }
    },
    // Online verification requests waiting for review (staff with the Residents section)
    async loadVerifRequests() {
      if (this.role !== "admin" || !this.can("residents")) return;
      try {
        this.verifRequests = await api.get("/verification");
      } catch (e) {
        /* keep the old list, the next refresh tries again */
      }
    },
    // Background refresh of the lists the signed-in user sees. Used by the polling timer.
    async refreshLive() {
      if (!this.me || this.mustChange || document.visibilityState === "hidden") return;
      try {
        if (this.role === "resident") {
          await Promise.all([this.loadNotifications(), this.refreshStanding(), this.refreshBoard()]);
        } else {
          await this.refreshStaffData();
        }
      } catch (e) {
        /* the next poll will try again */
      }
    },
    // Emergency banner: slides down from under the header, and back up behind it.
    // Driven from JS (Web Animations), so it does not depend on any CSS file.
    bannerEnter(el, done) { this.slideBanner(el, true, done); },
    bannerLeave(el, done) { this.slideBanner(el, false, done); },
    slideBanner(el, show, done) {
      const inner = el.firstElementChild;
      if (!inner || !el.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
      const h = `${el.scrollHeight}px`;
      const opts = {
        duration: show ? 500 : 150,
        easing: show ? "cubic-bezier(0.22, 1, 0.36, 1)" : "cubic-bezier(0.55, 0, 0.8, 0.3)",
        fill: "both",
      };
      el.style.overflow = "hidden";
      el.animate({ height: show ? ["0px", h] : [h, "0px"] }, opts);
      inner
        .animate({ transform: show ? ["translateY(-100%)", "translateY(0)"] : ["translateY(0)", "translateY(-100%)"] }, opts)
        .finished.then(() => {
          el.style.overflow = "";
          done();
        })
        .catch(done);
    },
    // Residents: quietly re-fetch announcements and emergency alerts so new ones appear without a reload
    async refreshBoard() {
      if (this.role !== "resident") return;
      const q = this.me.brgy_id ? `?brgy_id=${this.me.brgy_id}` : "";
      try {
        const [posts, alerts, requests, reports] = await Promise.all([
          api.get(`/announcements${q}`),
          api.get(`/alerts${q}`),
          api.get("/requests/mine"),
          api.get("/reports/mine"),
        ]);
        Object.assign(this, { posts, alerts, requests, reports });
        await this.refreshTracked();
        await this.refreshServices();
        await this.loadBarangayProfile();
      } catch (e) {
        /* the next poll will try again */
      }
    },
    // Residents: quietly refresh the list of documents the chosen barangay offers (price, fee, on/off)
    async refreshServices() {
      const id = (this.documentForm && this.documentForm.brgy_id) || (this.me && this.me.brgy_id);
      if (!id) return;
      try {
        const list = await api.get(`/services?brgy_id=${id}`);
        if (JSON.stringify(list) !== JSON.stringify(this.services)) {
          this.services = list;
          const keep = new Set(list.map((x) => x.service_type_id));
          const ids = this.documentForm.service_type_ids || [];
          if (ids.some((i) => !keep.has(i))) this.documentForm.service_type_ids = ids.filter((i) => keep.has(i));
        }
      } catch (e) {
        /* keep the old list, the next poll tries again */
      }
    },
    // Play a sound when a list gains an id we haven't seen. The first load after login only records ids.
    boardSound(list, key, kind) {
      if (this.role !== "resident") {
        this[key] = null;
        return;
      }
      const ids = new Set(list.map((x) => String(x.id)));
      if (this[key] && list.some((x) => !this[key].has(String(x.id)))) playSound(kind);
      this[key] = ids;
    },
    // Staff: reload the tables quietly (no error toasts) so new requests and reports show up on their own
    async refreshStaffData() {
      if (this.role !== "admin") return;
      // don't swap the rows out from under a dialog the staff member is filling in
      if (this.rejectDialog || this.accountDialog) return;
      const q = this.me.brgy_id ? `?brgy_id=${this.me.brgy_id}` : "";
      // a Super Admin may have changed this account's access: pick it up without a re-login
      if (!this.isSuper) {
        const me = await api.get("/auth/me");
        if ([...(me.sections || [])].join() !== [...(this.me.sections || [])].join()) {
          this.me = { ...this.me, sections: me.sections || [] };
        }
      }
      const none = Promise.resolve(null);
      const [requests, reports, profiles, posts, alerts] = await Promise.all([
        this.can("requests") ? api.get("/requests") : none,
        this.can("reports") ? api.get("/reports") : none,
        this.can("residents") ? api.get("/accounts") : none,
        this.can("announcements") ? api.get(`/announcements${q}`) : none,
        this.can("announcements") ? api.get(`/alerts${q}`) : none,
      ]);
      const fresh = { requests, reports, profiles, posts, alerts };
      for (const k of Object.keys(fresh)) if (fresh[k] === null) delete fresh[k];
      Object.assign(this, fresh);
      await this.loadVerifRequests();
      if (!this.updReject) await this.loadUpdRequests();
    },

    // The Helpers
    formatDate(d) {
      if (!d) return "Date not set";
      const x = new Date(`${d}T12:00:00`);
      return x.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
    },
    day(d) {
      return d ? new Date(`${d}T12:00:00`).getDate() : "—";
    },
    month(d) {
      return d
        ? new Date(`${d}T12:00:00`).toLocaleDateString("en-PH", { month: "short" }).toUpperCase()
        : "—";
    },
    statusClass(s) {
      return (
        {
          Pending: "status-pending",
          Submitted: "status-submitted",
          Received: "status-received",
          Approved: "status-approved",
          "Ready for Pickup": "status-ready",
          Completed: "status-done",
          Resolved: "status-done",
          "In Progress": "status-progress",
          Rejected: "status-rejected",
        }[s] || "status-pending"
      );
    },
    statusIndex(s) {
      return this.reportStatuses.indexOf(s);
    },
    docStatusIndex(s) {
      return this.documentStatuses.indexOf(s);
    },
    reasonOf(item) {
      return (item && (item.rejection_reason || item.rejectionReason)) || "";
    },
    countByStatus(list, s) {
      return s === "All" ? list.length : list.filter((r) => r.status === s).length;
    },
    matches(query, fields) {
      const q = (query || "").trim().toLowerCase();
      if (!q) return true;
      return fields.some((f) => (f || "").toLowerCase().includes(q));
    },
    timeAgo(iso) {
      const t = iso ? new Date(iso).getTime() : NaN;
      if (Number.isNaN(t)) return "";
      const m = Math.floor((Date.now() - t) / 60000);
      if (m < 1) return "Just now";
      if (m < 60) return `${m}m ago`;
      const h = Math.floor(m / 60);
      if (h < 24) return `${h}h ago`;
      return this.formatDate(new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }));
    },
    notify(msg) {
      this.toast = msg;
      clearTimeout(this.toastTimer); // an older toast must not clear a newer one
      this.toastTimer = setTimeout(() => {
        this.toast = "";
      }, msg.length > 40 ? 5000 : 2800); // longer notices (like the SMS result) stay a bit more
    },

    // Location Pickers:
    munis(form) {
      const p = this.locations.find((x) => x.province_id === form.province_id);
      return p ? p.municipalities : [];
    },
    brgys(form) {
      const m = this.munis(form).find((x) => x.municipality_id === form.municipality_id);
      return m ? m.barangays : [];
    },
    // Announcements page: open/close a card, and jump here from a Home card
    annKey(a) {
      return a.kind + a.id;
    },
    isAnnExpanded(a) {
      return !!this.expandedAnn[this.annKey(a)];
    },
    toggleAnnouncement(a) {
      const k = this.annKey(a);
      this.expandedAnn = { ...this.expandedAnn, [k]: !this.expandedAnn[k] };
    },
    // Phones: does this post have more to show than the collapsed card? (text length is a close-enough guess for 3 lines)
    annLongBody(a) {
      return (a.body || "").length > 105;
    },
    annHasMore(a) {
      return this.annLongBody(a) || (a.title || "").length > 70;
    },
    // Phones: "Today", "Yesterday", "3d ago", then the date. Announcement dates are plain dates (no time).
    relativeDate(d) {
      if (!d) return "";
      const day = (s) => new Date(`${String(s).slice(0, 10)}T12:00:00`);
      const days = Math.round((day(todayString()) - day(d)) / 86400000);
      if (days < 0) return this.formatDate(d);
      if (days === 0) return "Today";
      if (days === 1) return "Yesterday";
      if (days < 7) return `${days}d ago`;
      const sameYear = day(d).getFullYear() === day(todayString()).getFullYear();
      return day(d).toLocaleDateString("en-PH", sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
    },
    async openAnnouncement(item) {
      const k = this.annKey(item);
      this.announcementFilter = "All";
      this.expandedAnn = { ...this.expandedAnn, [k]: true };
      this.page = "announcements";
      await this.$nextTick();
      const el = [...document.querySelectorAll("[data-ann]")].find((e) => e.dataset.ann === k);
      if (!el) return;
      const header = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 64;
      const chips = this.isPhone ? 68 : 0; // the sticky filter chips on phones
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - header - chips - 12, behavior: "smooth" });
    },
    // Display only: the place names for a form's chosen location, e.g. "Lantic (Barangay 13), City Of Carmona, Cavite"
    locationSummary(form) {
      const prov = this.locations.find((p) => p.province_id === form.province_id);
      const muni = this.munis(form).find((m) => m.municipality_id === form.municipality_id);
      const brgy = this.brgys(form).find((b) => b.brgy_id === form.brgy_id);
      return [brgy && brgy.brgy_name, muni && muni.municipality_name, prov && prov.province_name]
        .filter(Boolean)
        .join(", ");
    },
    findLocation(brgyId) {
      for (const p of this.locations)
        for (const m of p.municipalities) {
          const b = m.barangays.find((x) => x.brgy_id === brgyId);
          if (b)
            return { province_id: p.province_id, municipality_id: m.municipality_id, brgy_id: b.brgy_id };
        }
      return null;
    },
    prepareForm(form) {
      if (!form.brgy_id) Object.assign(form, this.findLocation(this.me?.brgy_id) || {});
    },
    async loadServices(brgyId) {
      try {
        this.services = brgyId ? await api.get(`/services?brgy_id=${brgyId}`) : [];
      } catch (e) {
        this.services = [];
        this.notify(e.message);
      }
    },

    // Hold-to-reveal for password fields: shows while pressed, hides on release / leave / blur
    pwEvents(key) {
      const set = (on) => { this.showPw[key] = on; };
      // Phones: tap to show, tap again to hide (press-and-hold is awkward on a touch screen)
      if (this.isPhone) {
        return { click: () => { this.showPw[key] = !this.showPw[key]; } };
      }
      return {
        pointerdown: (e) => { e.preventDefault(); set(true); }, // preventDefault keeps focus in the input
        pointerup: () => set(false),
        pointerleave: () => set(false),
        pointercancel: () => set(false),
        blur: () => set(false),
        contextmenu: (e) => e.preventDefault(), // stops the long-press menu on phones
        keydown: (e) => {
          if (e.key === " " || e.key === "Enter") { e.preventDefault(); set(true); }
        },
        keyup: (e) => {
          if (e.key === " " || e.key === "Enter") set(false);
        },
      };
    },

    setAuthMode(m) {
      this.authMode = m;
      this.authError = "";
    },
    async afterLogin() {
      this.page = "home";
      this.adminPage = "overview";
      this.loginForm = { email: "", password: "" };
      this.signupForm = blankSignup();
      this.authError = "";
      window.scrollTo({ top: 0 });
      this.notify(`Welcome, ${this.resident.first_name || "back"}`);
    },
    // One "Account Log in" for everyone: the role that comes back from /auth/me decides
    // which view opens (resident or admin/staff), so there is no account type to pick anymore.
    async loginAccount() {
      this.authError = "";
      try {
        api.setTokens(
          await api.post("/auth/login", { email: this.loginForm.email.trim(), password: this.loginForm.password }),
        );
        await this.loadSession();
      } catch (e) {
        api.clearTokens();
        this.me = null;
        this.authError = e.message;
        return;
      }
      if (this.mustChange) {
        // temporary password: the Change Password screen opens instead of the home page
        this.loginForm = { email: "", password: "" };
        this.changeForm = blankChange();
        this.changeError = "";
        window.scrollTo({ top: 0 });
        return;
      }
      await this.afterLogin();
    },
    // Change Password: the temporary password first, then the new password twice (same rules as the sign up)
    async changePassword() {
      const f = this.changeForm;
      this.changeError = "";
      if (f.next.length < MIN_PASSWORD) {
        this.changeError = `Use a password with at least ${MIN_PASSWORD} characters.`;
        return;
      }
      if (f.next !== f.confirm) {
        this.changeError = "The two new passwords do not match.";
        return;
      }
      if (f.next === f.current) {
        this.changeError = "Your new password must be different from the temporary password.";
        return;
      }
      this.changeBusy = true;
      try {
        api.setTokens(await api.post("/auth/change-password", { current_password: f.current, new_password: f.next }));
        await this.loadSession();
      } catch (e) {
        this.changeError = e.message;
        return;
      } finally {
        this.changeBusy = false;
      }
      this.changeForm = blankChange();
      await this.afterLogin();
    },
    async signUpResident() {
      const f = this.signupForm;
      if (f.password.length < MIN_PASSWORD) {
        this.authError = `Use a password with at least ${MIN_PASSWORD} characters.`;
        return;
      }
      if (f.password !== f.confirm) {
        this.authError = "The two passwords do not match.";
        return;
      }
      try {
        api.setTokens(
          await api.post("/auth/signup", {
            first_name: f.first_name,
            last_name: f.last_name,
            email: f.email,
            password: f.password,
            brgy_id: f.brgy_id,
          }),
        );
        await this.loadSession();
      } catch (e) {
        api.clearTokens();
        this.me = null;
        this.authError = e.message;
        return;
      }
      await this.afterLogin();
    },
    logout() {
      api.clearTokens();
      this.me = null;
      this.resident = blankResident();
      this.resetVerifForm();
      this.verif = blankVerif();
      this.upd = { status: null, open: false, form: {}, reason: "", busy: false, error: "" };
      this.updRequests = [];
      this.updReject = null;
      this.settings = defaultSettings();
      Object.assign(this, {
        services: [], posts: [], alerts: [], requests: [], reports: [], profiles: [], verifRequests: [], updRequests: [], notifications: [],
        archivedPosts: [], archivedAlerts: [],
      });
      this.documentForm = blankDocumentForm();
      this.docLocationUnlocked = false;
      this.reportLocationUnlocked = false;
      this.locationWarn = false;
      this.reportForm = blankReportForm();
      this.clearReportPhotos();
      this.freeDetailPhotos();
      this.trackId = "";
      this.trackSearched = false;
      this.trackLoading = false;
      this.trackedItem = null;
      this.trackSeq++;
      this.freeTrackPhotos();
      this.notifOpen = false;
      this.menuOpen = false;
      this.verifSearch = this.docSearch = this.reportSearch = "";
      this.docView = this.reportView = "active";
      this.verifFilter = "all";
      this.annView = "active";
      this.reportFilter = "All";
      this.docStatusFilter = this.reportStatusFilter = "All";
      this.docExpanded = this.reportExpanded = false;
      this.rejectDialog = null;
      this.rejectError = "";
      this.accountDialog = null;
      this.warnDialog = null;
      this.residentView = null;
      this.accountError = "";
      this.appealText = "";
      this.changeForm = blankChange();
      this.changeError = "";
      clearTimeout(this.modTimer);
      this.modTab = "staff";
      this.modSearch = "";
      this.modList = [];
      this.modTotal = 0;
      this.modDialog = null;
      this.modError = "";
      this.createDialog = null;
      this.createError = "";
      this.copied = false;
      this.warningAck = false;
      this.annTypeFilter = "All";
      this.deletingId = "";
      this.docSelected = [];
      this.reportSelected = [];
      this.page = "home";
      this.adminPage = "overview";
      this.authMode = "login";
      this.authError = "";
      window.scrollTo({ top: 0 });
    },

    // Residents Document:
    // Putting the location back to the resident's own barangay and locking it again.
    // Used every time the page opens, and by "Use my barangay".
    async lockDocLocation() {
      this.docLocationUnlocked = false;
      this.locationWarn = false;
      const home = this.findLocation(this.me?.brgy_id);
      if (!home || !this.documentForm.brgy_id || this.documentForm.brgy_id === home.brgy_id) return;
      // documents differ per barangay, so a selection from another barangay cannot stay
      Object.assign(this.documentForm, home, { service_type_ids: [] });
      await this.loadServices(home.brgy_id);
    },
    // Changing the location is deliberate: a warning first, then the pickers unlock
    askChangeLocation(target = "doc") {
      this.locationWarnTarget = target;
      this.locationWarn = true;
      this.$nextTick(() => {
        if (this.$refs.keepLocation) this.$refs.keepLocation.focus();
      });
    },
    confirmChangeLocation() {
      this.locationWarn = false;
      if (this.locationWarnTarget === "report") this.reportLocationUnlocked = true;
      else this.docLocationUnlocked = true;
    },
    cancelChangeLocation() {
      this.locationWarn = false;
    },
    async openDocument() {
      this.page = "documents";
      await this.lockDocLocation();
      this.prepareForm(this.documentForm);
      if (this.documentForm.brgy_id && !this.services.length) {
        await this.loadServices(this.documentForm.brgy_id);
      }
    },
    // Checkbox rules for the document picker: never more than the barangay allows
    docPickDisabled(id) {
      const ids = this.documentForm.service_type_ids;
      return !this.docLimit || (ids.length >= this.docLimit && !ids.includes(id));
    },
    async submitDocument() {
      if (this.resident.deactivated) return;
      if (!this.resident.verified) {
        this.page = "account";
        this.notify("Please complete resident verification first.");
        return;
      }
      const f = this.documentForm;
      if (!f.service_type_ids.length) {
        this.notify("Please select at least one document.");
        return;
      }
      if (f.service_type_ids.length > this.docLimit) {
        this.notify(`This barangay allows up to ${this.docLimit} documents per request.`);
        return;
      }
      if (this.activeDocCount + f.service_type_ids.length > MAX_ACTIVE) {
        this.notify(
          `You can have at most ${MAX_ACTIVE} active document requests (you have ${this.activeDocCount}). Wait until one is completed or rejected.`,
        );
        return;
      }
      try {
        const created = await api.post("/requests", {
          service_type_ids: f.service_type_ids,
          brgy_id: f.brgy_id,
          purpose: f.purpose,
          appointment_date: f.date,
          appointment_time: f.time,
        });
        this.requests.unshift(...created);
        const refs = created.map((r) => r.ref);
        this.modalTitle = created.length > 1 ? "Requests submitted" : "Request submitted";
        this.modalMessage =
          created.length > 1
            ? `Your ${created.length} document requests have been sent to the barangay, one reference number each. Use Track Status to follow their progress.`
            : "Your document request has been sent to the barangay. Keep the reference number and use Track Status to follow its progress.";
        this.modalRef = refs.join(", ");
        this.modalNext = "track";
        this.trackId = refs[0];
        this.modal = "success";
        this.documentForm = blankDocumentForm();
        this.docLocationUnlocked = false;
        this.prepareForm(this.documentForm);
        await this.loadServices(this.documentForm.brgy_id);
      } catch (e) {
        this.notify(e.message);
      }
    },

    // Residents Reports:
    // Same idea as the document form: back to the resident's own barangay, locked
    lockReportLocation() {
      this.reportLocationUnlocked = false;
      this.locationWarn = false;
      const home = this.findLocation(this.me?.brgy_id);
      if (home && this.reportForm.brgy_id && this.reportForm.brgy_id !== home.brgy_id) {
        Object.assign(this.reportForm, home);
      }
    },
    openReport() {
      this.page = "report";
      this.lockReportLocation();
      this.prepareForm(this.reportForm);
    },
    async submitReport() {
      if (this.resident.deactivated) return;
      if (!this.resident.verified) {
        this.page = "account";
        this.notify("Please verify your account first.");
        return;
      }
      if (this.reportLimitReached) {
        this.notify(
          `You already have ${MAX_ACTIVE} active concern reports. Wait until one is resolved or rejected.`,
        );
        return;
      }
      if (!this.reportPhotos.length) {
        this.notify("Please add at least one photo of the concern.");
        return;
      }
      if (this.reportBusy) return;
      const f = this.reportForm;
      this.reportBusy = true;
      try {
        const images = [];
        for (const p of this.reportPhotos) images.push(await api.uploadReportPhoto(p.file));
        const r = await api.post("/reports", {
          category: f.category,
          location: f.location,
          description: f.description,
          brgy_id: f.brgy_id,
          images,
        });
        this.reports.unshift(r);
        this.modalTitle = "Report submitted";
        this.modalMessage =
          "Thank you for reporting this concern. Use the reference number to check the status as barangay staff reviews it.";
        this.modalRef = r.ref;
        this.modalNext = "track";
        this.trackId = r.ref;
        this.modal = "success";
        this.reportForm = blankReportForm();
        this.clearReportPhotos();
        this.reportLocationUnlocked = false;
        this.prepareForm(this.reportForm);
      } catch (e) {
        this.notify(e.message);
      } finally {
        this.reportBusy = false;
      }
    },

    // Track Status: the reference number says what it is. -10- is a document request, -20- a concern
    //               report, -21- an update to a concern report (it opens that report).
    async trackSearch() {
      const seq = ++this.trackSeq;
      this.trackSearched = true;
      this.trackedItem = null;
      this.freeTrackPhotos();
      // Phones: bring the result into view (the Track buttons in the lists are far below it)
      if (this.isPhone) {
        this.$nextTick(() => {
          const box = document.querySelector(".tracking-result");
          if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
      const ref = parseRef(this.trackId);
      const kind = ref?.type === "10" ? "document" : ref?.type === "20" || ref?.type === "21" ? "report" : "";
      if (!kind) return;

      this.trackLoading = true;
      try {
        const data = await api.get(`${kind === "report" ? "/reports" : "/requests"}/${ref.canonical}`);
        if (seq === this.trackSeq) {
          this.trackedItem = { kind, data };
          if (kind === "report") this.loadTrackPhotos(data.id, data.photo_count || 0, seq);
        }
      } catch (e) {
        if (e.status !== 404 && seq === this.trackSeq) this.notify(e.message);
      } finally {
        if (seq === this.trackSeq) this.trackLoading = false;
      }
    },

    // the photos are private: the server checks the report is yours, then sends each one as a blob
    async loadTrackPhotos(id, count, seq) {
      this.freeTrackPhotos();
      this.trackPhotoError = false;
      const urls = [];
      for (let n = 1; n <= Math.min(count, 3); n++) {
        try {
          urls.push(await api.blob(`/uploads/report/${id}/${n}`));
        } catch (e) {
          this.trackPhotoError = true;
          urls.push("");
        }
        if (seq !== this.trackSeq || !this.trackedItem) {
          urls.forEach((u) => u && URL.revokeObjectURL(u));
          return;
        }
        this.trackPhotoUrls = urls.slice();
      }
    },
    freeTrackPhotos() {
      this.trackPhotoUrls.forEach((u) => u && URL.revokeObjectURL(u));
      this.trackPhotoUrls = [];
    },

    async refreshTracked() {
      if (!this.trackedItem || this.trackLoading) return;
      const ref = parseRef(this.trackId);
      if (!ref) return;
      const seq = this.trackSeq;
      try {
        const { kind } = this.trackedItem;
        const data = await api.get(`${kind === "report" ? "/reports" : "/requests"}/${ref.canonical}`);
        if (seq === this.trackSeq && this.trackedItem) this.trackedItem = { kind, data };
      } catch (e) {
        /* the next poll will try again */
      }
    },

    closeTrack() {
      this.trackSeq++;
      this.freeTrackPhotos();
      this.zoomPhoto = null;
      this.trackSearched = false;
      this.trackLoading = false;
      this.trackedItem = null;
      this.trackId = "";
    },

    // Residents Profile:
    async saveProfile() {
      const r = this.resident;
      try {
        this.applyMe(
          await api.patch("/auth/me", {
            first_name: r.first_name,
            middle_name: r.middle_name,
            last_name: r.last_name,
            address: r.address,
            contact_number: r.contact_number,
            birthdate: r.birthdate,
            sex: r.sex,
            civil_status: r.civil_status,
          }),
        );
        this.notify("Resident profile saved");
        this.loadVerification(true); // the list of missing details changes after saving
      } catch (e) {
        this.notify(e.message);
      }
    },

    // Online verification (resident): details -> ID photos -> selfie -> staff review.
    async loadVerification(quiet) {
      if (this.role !== "resident") return;
      try {
        this.verif.status = await api.get("/verification/me");
        this.verif.error = "";
      } catch (e) {
        if (!quiet) this.verif.error = e.message;
      }
    },
    // Is this detail locked on the screen? A verified resident can still fill in a detail that is empty.
    locked(field) {
      if (!this.detailsLocked) return false;
      if (this.verifState === "pending_review") return true;
      if (["address", "birthdate", "sex", "civil_status"].includes(field)) return Boolean(this.me && this.me[field]);
      return true;
    },
    // ---- Get verified page (wizard) ----
    openVerify() {
      if (this.me) this.applyMe(this.me); // start from the saved details
      this.verif.error = "";
      this.verif.returnToReview = false;
      this.verif.step = 1;
      this.menuGo("verify");
    },
    leaveVerify() {
      this.verif.error = "";
      this.menuGo("account");
    },
    // Step 1: save the details, then go on
    async saveDetailsStep() {
      const v = this.verif;
      const r = this.resident;
      if (v.busy) return;
      v.busy = true;
      v.error = "";
      try {
        this.applyMe(
          await api.patch("/auth/me", {
            first_name: r.first_name,
            middle_name: r.middle_name,
            last_name: r.last_name,
            address: r.address,
            contact_number: r.contact_number,
            birthdate: r.birthdate,
            sex: r.sex,
            civil_status: r.civil_status,
          }),
        );
        await this.loadVerification(true);
        this.afterStep(2);
      } catch (e) {
        v.error = e.message;
      } finally {
        v.busy = false;
      }
    },
    // Went through a step: to the next one, or straight back to the last step if the person came to change something
    afterStep(next) {
      this.verif.error = "";
      this.verif.step = this.verif.returnToReview ? 4 : next;
      if (this.verif.step === 4) this.verif.returnToReview = false;
      window.scrollTo({ top: 0 });
    },
    nextStep() {
      if (this.canNext) this.afterStep(this.verif.step + 1);
    },
    prevStep() {
      this.verif.error = "";
      this.verif.returnToReview = false;
      this.verif.step = Math.max(1, this.verif.step - 1);
      window.scrollTo({ top: 0 });
    },
    editStep(n) {
      this.verif.error = "";
      this.verif.returnToReview = true;
      this.verif.step = n;
      window.scrollTo({ top: 0 });
    },
    // Contact number: the one detail anybody can still change on My account
    openContactEdit() {
      this.contactEdit = { open: true, value: (this.me && this.me.contact_number) || "", busy: false };
    },
    async saveContact() {
      const c = this.contactEdit;
      const m = this.me;
      if (c.busy || !m) return;
      c.busy = true;
      try {
        this.applyMe(
          await api.patch("/auth/me", {
            first_name: m.first_name, middle_name: m.middle_name, last_name: m.last_name,
            address: m.address, birthdate: m.birthdate, sex: m.sex, civil_status: m.civil_status,
            contact_number: c.value,
          }),
        );
        this.contactEdit = { open: false, value: "", busy: false };
        this.notify("Contact number saved");
        this.loadVerification(true);
      } catch (e) {
        c.busy = false;
        this.notify(e.message);
      }
    },
    pickPhoto(slot, event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = ""; // so the same photo can be picked again
      if (!file) return;
      if (!VERIF_PHOTO_TYPES.includes(file.type)) {
        this.verif.error = "Only JPG, PNG or WEBP photos are allowed.";
        return;
      }
      this.clearPhoto(slot);
      this.verif.files[slot] = file;
      this.verif.previews[slot] = URL.createObjectURL(file);
      this.verif.error = "";
    },
    clearPhoto(slot) {
      if (this.verif.previews[slot]) URL.revokeObjectURL(this.verif.previews[slot]);
      this.verif.files[slot] = null;
      this.verif.previews[slot] = "";
      delete this.verif.uploaded[slot];
    },
    resetVerifForm() {
      for (const slot of Object.keys(this.verif.files)) this.clearPhoto(slot);
      this.verif.form = blankVerif().form;
      this.verif.error = "";
      this.verif.step = 1;
      this.verif.returnToReview = false;
    },
    async submitVerification() {
      const v = this.verif;
      if (v.busy || !this.canSubmitVerif) return;
      v.busy = true;
      v.error = "";
      try {
        const slots = this.photoSlots.map((s) => s.key).filter((k) => v.files[k]);
        const images = {};
        let n = 0;
        for (const slot of slots) {
          n++;
          const file = v.files[slot];
          const kept = v.uploaded[slot];
          if (kept && kept.file === file) {
            images[slot] = { public_id: kept.public_id };
            continue;
          }
          v.progress = `Uploading photo ${n} of ${slots.length}...`;
          const public_id = await api.uploadVerificationPhoto(file, slot);
          v.uploaded[slot] = { file, public_id };
          images[slot] = { public_id };
        }
        v.progress = "Sending for review...";
        v.status = await api.post("/verification/submit", {
          id_type: v.form.id_type,
          other_id_name: v.form.other_id_name,
          proof_name: v.files.proof ? v.form.proof_name : "",
          consent: v.form.consent,
          images,
        });
        this.resetVerifForm();
        this.notify("Sent! Barangay staff will review your ID and selfie.");
        this.menuGo("account");
      } catch (e) {
        v.error = e.message;
        if (/photo/i.test(e.message)) v.uploaded = {}; // a photo was refused: upload them again next time
      } finally {
        v.busy = false;
        v.progress = "";
      }
    },

    // Residents Notifications (the bell):
    async loadNotifications() {
      if (this.role !== "resident") return;
      try {
        this.notifications = await api.get("/notifications");
      } catch (e) {
        this.notify(e.message);
      }
    },
    toggleNotifications() {
      this.notifOpen = !this.notifOpen;
      if (this.notifOpen) {
        this.menuOpen = false; // only one floating box open at a time
        this.loadNotifications();
      }
    },
    // Avatar dropdown
    toggleMenu() {
      this.menuOpen = !this.menuOpen;
      if (this.menuOpen) this.notifOpen = false;
    },
    menuGo(page) {
      this.menuOpen = false;
      this.page = page;
      window.scrollTo({ top: 0 });
    },
    menuLogout() {
      this.menuOpen = false;
      this.logout();
    },
    async markAllRead() {
      try {
        await api.post("/notifications/read-all");
        this.notifications.forEach((n) => (n.read = true));
      } catch (e) {
        this.notify(e.message);
      }
    },
    async openNotification(n) {
      this.notifOpen = false;
      const wasUnread = !n.read;
      n.read = true;
      if (n.ref) {
        this.trackId = n.ref;
        this.page = "track";
        this.trackSearch();
      } else if (n.kind === "alert") {
        this.page = "announcements";
      } else if (n.kind === "account") {
        this.page = "account";
      }
      window.scrollTo({ top: 0 });
      if (!wasUnread) return;
      try {
        await api.post(`/notifications/${n.id}/read`);
      } catch (e) {
        n.read = false;
        this.notify(e.message);
      }
    },
    async clearNotifications() {
      try {
        await api.del("/notifications");
        this.notifications = [];
        this.notifOpen = false;
      } catch (e) {
        this.notify(e.message);
      }
    },

    // For Admins:
    // Dashboard numbers: jump to a page with the matching filter preset
    /* what a staff account may open: Super Admin / Owner everything, staff only the sections switched on */
    can(section) {
      if (this.role !== "admin") return false;
      if (this.isSuper) return true;
      return Array.isArray(this.me.sections) && this.me.sections.includes(section);
    },
    pageAllowed(page) {
      if (this.role !== "admin") return true;
      if (page === "cache") return this.isSuper && this.can("settings");
      if (page === "activity") return this.isSuper;
      const need = PAGE_SECTION[page];
      if (need) return this.can(need);
      if (page === "accounts" || page === "staff") return this.isSuper;
      return true;
    },
    goAdmin(target) {
      const t = {
        profiles: ["verifications", () => { this.verifFilter = "all"; }],
        pendingVerif: ["verifications", () => { this.verifFilter = "pending"; }],
        onlineVerif: ["verifications", () => { this.verifFilter = "pending"; }],
        deactivated: ["verifications", () => { this.verifFilter = "deactivated"; }],
        requests: ["documents", () => { this.docView = "active"; this.requestFilter = "All"; }],
        awaiting: ["documents", () => { this.docView = "active"; this.requestFilter = "Pending"; }],
        reports: ["reports", () => { this.reportView = "active"; this.reportFilter = "All"; }],
        open: ["reports", () => { this.reportView = "active"; this.reportFilter = "Open"; }],
        posts: ["posts", () => { this.annView = "active"; this.annTypeFilter = "All"; }],
        emergency: ["posts", () => { this.annView = "active"; this.annTypeFilter = "Emergency"; }],
        archived: ["posts", () => { this.annView = "archived"; this.annTypeFilter = "All"; }],
      }[target];
      if (!t || !this.pageAllowed(t[0])) return;
      this.verifSearch = this.docSearch = this.reportSearch = "";
      t[1]();
      this.adminPage = t[0];
    },
    toggleSidebar() {
      // the pin: pinned = always open; un-pinned = rail that retracts by itself
      this.sidebarCollapsed = !this.sidebarCollapsed;
      clearTimeout(this.sidebarTimer);
      if (this.sidebarCollapsed) {
        this.sidebarPeek = true;
        this.sidebarTimer = setTimeout(() => (this.sidebarPeek = false), SIDEBAR_UNPIN_MS);
      } else {
        this.sidebarPeek = false;
      }
      try {
        localStorage.setItem(SIDEBAR_KEY, this.sidebarCollapsed ? "1" : "0");
      } catch (e) {
        /* storage unavailable: the choice only lasts for this visit */
      }
    },
    sidebarEnter() {
      clearTimeout(this.sidebarTimer);
      if (this.sidebarCollapsed) this.sidebarPeek = true;
    },
    sidebarLeave() {
      if (!this.sidebarCollapsed) return;
      clearTimeout(this.sidebarTimer);
      this.sidebarTimer = setTimeout(() => (this.sidebarPeek = false), SIDEBAR_LEAVE_MS);
    },
    sidebarFocusOut(e) {
      // keyboard: close only when focus leaves the panel altogether
      if (!e.currentTarget.contains(e.relatedTarget)) this.sidebarLeave();
    },
    /* account update request (verified resident) */
    async loadUpdate(quiet) {
      if (this.role !== "resident") return;
      try {
        const before = this.upd.status && this.upd.status.pending;
        const st = await api.get("/account-updates/me");
        this.upd.status = st;
        // approved while the page is open: show the new details
        if (before && !st.pending && st.last && st.last.status === "Approved" && !this.upd.open) {
          this.applyMe(await api.get("/auth/me"));
          this.notify("Your details were updated");
        }
      } catch (e) {
        if (!quiet) this.upd.error = e.message;
      }
    },
    openUpdate() {
      const r = this.resident;
      this.upd.form = {
        first_name: r.first_name, middle_name: r.middle_name || "", last_name: r.last_name,
        address: r.address, birthdate: r.birthdate, sex: r.sex, civil_status: r.civil_status,
      };
      this.upd.reason = "";
      this.upd.error = "";
      this.upd.open = true;
    },
    async sendUpdate() {
      if (this.upd.busy) return;
      this.upd.busy = true;
      this.upd.error = "";
      try {
        await api.post("/account-updates", { ...this.upd.form, reason: this.upd.reason });
        this.upd.open = false;
        this.notify("Request sent. Barangay staff will review it.");
        await this.loadUpdate(true);
      } catch (e) {
        this.upd.error = e.message;
      } finally {
        this.upd.busy = false;
      }
    },
    async cancelUpdate() {
      try {
        await api.del("/account-updates/mine");
        this.notify("Request cancelled");
        await this.loadUpdate(true);
      } catch (e) {
        this.notify(e.message);
      }
    },
    // "first_name" -> "First name", and the values as shown to people
    updLabel(k) {
      return { first_name: "First name", middle_name: "Middle name", last_name: "Last name", address: "Address", birthdate: "Birthdate", sex: "Sex", civil_status: "Civil status" }[k] || k;
    },
    updValue(k, v) {
      return k === "birthdate" && v ? this.formatDate(v) : v || "—";
    },
    /* staff: account update requests */
    async loadUpdRequests() {
      if (this.role !== "admin" || !this.can("residents")) return;
      try {
        this.updRequests = await api.get("/account-updates");
      } catch (e) {
        /* the next refresh tries again */
      }
    },
    async approveUpdate(item) {
      try {
        await api.post(`/account-updates/${item.id}/approve`);
        this.notify("Details updated");
      } catch (e) {
        this.notify(e.message);
      }
      await this.loadUpdRequests();
    },
    startRejectUpdate(item) {
      this.updReject = { item, reason: "", error: "", busy: false };
    },
    async rejectUpdate() {
      const d = this.updReject;
      if (!d || d.busy) return;
      if (d.reason.trim().length < 5) { d.error = "Please write a reason (at least 5 characters)."; return; }
      d.busy = true;
      try {
        await api.post(`/account-updates/${d.item.id}/reject`, { reason: d.reason.trim() });
        this.updReject = null;
        this.notify("Request rejected");
        await this.loadUpdRequests();
      } catch (e) {
        d.error = e.message;
        d.busy = false;
        if (e.status === 409) await this.loadUpdRequests();
      }
    },
    /* online verification review (staff) */
    // the 3 resident tags: Unverified, Pending, Verified
    verifTag(p) {
      if (p.verified) return { label: "Verified", cls: "status-done" };
      if (this.requestByResident[p.id]) return { label: "Pending", cls: "status-pending" };
      return { label: "Unverified", cls: "status-submitted" };
    },
    async openReview(id, from) {
      if (this.role !== "admin") return;
      this.closeReview(true);
      const v = { id, from: from || "verifications", loading: true, error: "", data: null, photos: {}, photoErrors: {}, rejecting: false, reason: "", busy: false, actionError: "", done: "" };
      this.reviewView = v;
      this.adminPage = "review";
      const view = this.reviewView; // the reactive copy
      try {
        const data = await api.get(`/verification/${id}`);
        if (this.reviewView !== view) return;
        view.data = data;
        await Promise.all(
          ["front", "back", "selfie", "proof"].filter((s) => data.photos[s]).map(async (slot) => {
            try {
              const url = await api.blob(`/uploads/verification/${id}/${slot}`);
              if (this.reviewView === view) view.photos[slot] = url;
              else URL.revokeObjectURL(url);
            } catch (e) {
              if (this.reviewView === view) view.photoErrors[slot] = e.message;
            }
          }),
        );
      } catch (e) {
        if (this.reviewView === view) view.error = e.message;
      } finally {
        if (this.reviewView === view) view.loading = false;
      }
    },
    closeReview(stay) {
      const v = this.reviewView;
      if (v) Object.values(v.photos || {}).forEach((u) => URL.revokeObjectURL(u));
      this.reviewView = null;
      this.zoomPhoto = null;
      if (stay === true) return;
      this.adminPage = v ? v.from : "verifications";
      Promise.resolve(this.refreshStaffData()).catch(() => {});
    },
    async approveReview() {
      const v = this.reviewView;
      if (!v || v.busy) return;
      v.busy = true;
      v.actionError = "";
      try {
        await api.post(`/verification/${v.id}/approve`);
        this.notify("Resident verified");
        this.closeReview();
      } catch (e) {
        v.actionError = e.message;
        if (e.status === 409) await this.loadVerifRequests();
      } finally {
        v.busy = false;
      }
    },
    async rejectReview() {
      const v = this.reviewView;
      if (!v || v.busy) return;
      if (v.reason.trim().length < 5) {
        v.actionError = "Please write a reason (at least 5 characters).";
        return;
      }
      v.busy = true;
      v.actionError = "";
      try {
        await api.post(`/verification/${v.id}/reject`, { reason: v.reason.trim() });
        this.notify("Request rejected");
        this.closeReview();
      } catch (e) {
        v.actionError = e.message;
        if (e.status === 409) await this.loadVerifRequests();
      } finally {
        v.busy = false;
      }
    },
    openMarkDialog(p) {
      this.markDialog = { profile: p, checked: false };
    },
    async confirmMark() {
      if (!this.markDialog || !this.markDialog.checked) return;
      const p = this.markDialog.profile;
      this.markDialog = null;
      await this.toggleVerified(p);
    },
    async toggleVerified(p) {
      const next = !p.verified;
      try {
        await api.patch(`/accounts/${p.id}/verification`, { verified: next });
        p.verified = next;
        this.notify(next ? "Resident marked verified" : "Verification revoked");
      } catch (e) {
        this.notify(e.message);
      }
    },
    /* account modification (super admin lng) */
    queueModLoad(delay) {
      clearTimeout(this.modTimer);
      this.modTimer = setTimeout(() => this.loadModAccounts(), delay);
    },
    async loadModAccounts() {
      if (!this.isSuper) return;
      const seq = ++this.modSeq; // a newer search always wins over an older, slower one
      this.modLoading = true;
      try {
        const q = new URLSearchParams({ kind: this.modTab === "residents" ? "resident" : "staff" });
        if (this.modSearch.trim()) q.set("search", this.modSearch.trim());
        const res = await api.get(`/super/accounts?${q}`);
        if (seq !== this.modSeq) return;
        this.modList = res.accounts;
        this.modTotal = res.total;
      } catch (e) {
        if (seq === this.modSeq) this.notify(e.message);
      } finally {
        if (seq === this.modSeq) this.modLoading = false;
      }
    },
    openModDialog(mode, account, kind) {
      if (!this.isSuper) return;
      this.modDialog = {
        mode,
        // the resident details page passes "resident"; the Account modification list goes by its tab
        kind: kind || (this.modTab === "staff" ? "staff" : "resident"),
        account,
        ack: false,
        busy: false,
        done: false,
        temp: "",
      };
      this.modError = "";
    },
    closeModDialog() {
      this.modDialog = null;
      this.copied = false;
      this.modError = "";
    },
    async confirmModDialog() {
      const d = this.modDialog;
      if (!d || !this.isSuper || d.done || d.busy) return;
      if (!d.ack) {
        this.modError = "Please tick the box to confirm you understand.";
        return;
      }
      d.busy = true;
      try {
        if (d.mode === "reset") {
          const res = await api.post(`/super/accounts/${d.account.id}/reset-password`);
          d.temp = res.temp_password;
          d.done = true;
          this.modError = "";
          this.notify("Password reset");
        } else {
          await api.del(`/super/accounts/${d.account.id}`);
          this.modList = this.modList.filter((a) => a.id !== d.account.id);
          this.modTotal = Math.max(0, this.modTotal - 1);
          this.profiles = this.profiles.filter((p) => p.id !== d.account.id);
          this.closeModDialog();
          // deleted from its own details page: that page has nothing left to show, go back to the list
          if (this.residentView && this.residentView.id === d.account.id) this.closeResident();
          if (this.staffView && this.staffView.id === d.account.id) this.closeStaff();
          this.notify("Account deleted");
        }
      } catch (e) {
        this.modError = e.message;
      } finally {
        d.busy = false;
      }
    },
    /* copy da default password after ma factory reset */
    copyText(text) {
      if (!text) return;
      const done = () => {
        this.copied = true;
        clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => (this.copied = false), 2000);
      };
      const fallback = () => {
        const t = document.createElement("textarea");
        t.value = text;
        t.setAttribute("readonly", "");
        t.style.position = "fixed";
        t.style.opacity = "0";
        document.body.appendChild(t);
        t.select();
        let ok = false;
        try { ok = document.execCommand("copy"); } catch (e) {}
        document.body.removeChild(t);
        if (ok) done();
        else this.notify("Couldn't copy. Select the text and copy it manually.");
      };
      if (navigator.clipboard && window.isSecureContext)
        navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    },
    /* create admin/staff account (super admin lng) */
    openCreateDialog() {
      if (!this.isSuper) return;
      this.createDialog = {
        first_name: "",
        last_name: "",
        email: "",
        brgy_id: this.me.brgy_id || "",
        ack: false,
        busy: false,
        done: false,
        name: "",
        temp: "",
      };
      this.createError = "";
    },
    closeCreateDialog() {
      this.createDialog = null;
      this.createError = "";
      this.copied = false;
    },
    async submitCreateAccount() {
      const d = this.createDialog;
      if (!d || !this.isSuper || d.done || d.busy) return;
      if (!d.ack) {
        this.createError = "Please tick the box to confirm you understand.";
        return;
      }
      d.busy = true;
      try {
        const res = await api.post("/super/staff", {
          first_name: d.first_name,
          last_name: d.last_name,
          email: d.email,
          brgy_id: d.brgy_id,
        });
        d.name = res.account.name;
        d.temp = res.temp_password;
        d.done = true;
        this.createError = "";
        this.queueModLoad(0);
        this.notify("Staff account created");
      } catch (e) {
        this.createError = e.message;
      } finally {
        d.busy = false;
      }
    },
    /* short, readable summary of what a staff account can open (used in the Account modification list) */
    accessSummary(sections) {
      const keys = Array.isArray(sections) ? sections : [];
      const total = this.sectionInfo.length;
      if (!keys.length) {
        return { level: "none", pill: "No access", text: "Can sign in but sees nothing in the panel." };
      }
      if (keys.length === total) {
        return { level: "full", pill: "Full access", text: "Everything: " + this.sectionInfo.map((s) => s.label).join(", ") + "." };
      }
      const names = this.sectionInfo.filter((s) => keys.includes(s.key)).map((s) => s.label);
      return { level: "limited", pill: "Limited access", text: "Can open: " + names.join(", ") + "." };
    },
    /* staff details (Super Admin): the ">" at the far right of a staff row opens this page */
    async openStaff(id) {
      if (!this.isSuper) return;
      this.staffTab = "access";
      this.staffSaved = false;
      this.staffDraft = [];
      this.staffView = { id, loading: true, error: "", data: null };
      const v = this.staffView;
      this.adminPage = "staff";
      try {
        const data = await api.get(`/super/staff/${id}`);
        if (this.staffView === v) {
          v.data = data;
          this.staffDraft = [...data.sections];
        }
      } catch (e) {
        if (this.staffView === v) v.error = e.message;
      } finally {
        if (this.staffView === v) v.loading = false;
      }
    },
    closeStaff() {
      this.staffView = null;
      this.adminPage = "accounts";
    },
    toggleSection(key) {
      this.staffSaved = false;
      this.staffDraft = this.staffDraft.includes(key)
        ? this.staffDraft.filter((k) => k !== key)
        : [...this.staffDraft, key];
    },
    setAllSections(on) {
      this.staffSaved = false;
      this.staffDraft = on ? SECTION_INFO.map((s) => s.key) : [];
    },
    async saveAccess() {
      const v = this.staffView;
      if (!v || !v.data || this.staffSaving || !this.staffDirty) return;
      this.staffSaving = true;
      try {
        const res = await api.put(`/super/staff/${v.id}/permissions`, { sections: SECTION_INFO.map((s) => s.key).filter((k) => this.staffDraft.includes(k)) });
        const data = res && res.sections ? res : await api.get(`/super/staff/${v.id}`);
        if (this.staffView === v) {
          v.data = data;
          this.staffDraft = [...data.sections];
          this.staffSaved = true;
        }
        this.notify("Access saved. It applies to this account right away.");
        this.queueModLoad(0);
      } catch (e) {
        this.notify(e.message);
      } finally {
        this.staffSaving = false;
      }
    },
    /* full resident details (staff): the ">" at the far right of a resident row opens this page */
    async openResident(id, from) {
      if (this.role !== "admin") return;
      this.residentTab = "details";
      this.residentView = { id, from, loading: true, error: "", data: null };
      const v = this.residentView; // the reactive copy
      this.adminPage = "resident";
      try {
        const data = await api.get(`/accounts/${id}`);
        if (this.residentView === v) v.data = data;
      } catch (e) {
        if (this.residentView === v) v.error = e.message;
      } finally {
        if (this.residentView === v) v.loading = false;
      }
    },
    // the next step of a request ("doc") or report: { status, label } or null when it is finished
    nextStepOf(kind, item) {
      const steps = kind === "doc"
        ? { Pending: ["Approved", "Approve"], Approved: ["Ready for Pickup", "Mark ready for pickup"], "Ready for Pickup": ["Completed", "Mark completed"] }
        : { Submitted: ["Received", "Mark received"], Received: ["In Progress", "Start work"], "In Progress": ["Resolved", "Mark resolved"] };
      const s = steps[item.status];
      return s ? { status: s[0], label: s[1] } : null;
    },
    openRequestDetail(id, from) {
      this.detailView = { kind: "doc", id, from };
      this.detailTab = "details";
      this.zoomPhoto = null;
      this.adminPage = "request";
    },
    openReportDetail(id, from) {
      this.detailView = { kind: "report", id, from };
      this.detailTab = "details";
      this.zoomPhoto = null;
      this.loadDetailPhotos(id);
      this.adminPage = "report";
    },
    // the photos of a report are private: the server checks who asks and sends each one as a blob
    async loadDetailPhotos(id) {
      this.freeDetailPhotos();
      this.detailPhotoError = false;
      const item = this.reports.find((r) => r.id === id);
      const count = item ? Math.min(item.photo_count || 0, this.maxReportPhotos) : 0;
      if (!count) return;
      const urls = [];
      for (let n = 1; n <= count; n++) {
        try {
          urls.push(await api.blob(`/uploads/report/${id}/${n}`));
        } catch (e) {
          this.detailPhotoError = true;
          urls.push("");
        }
        if (!this.detailView || this.detailView.id !== id) {
          urls.forEach((u) => u && URL.revokeObjectURL(u));
          return;
        }
        this.detailPhotoUrls = urls.slice();
      }
    },
    freeDetailPhotos() {
      this.detailPhotoUrls.forEach((u) => u && URL.revokeObjectURL(u));
      this.detailPhotoUrls = [];
    },
    // resident: pick up to 3 photos for a concern report
    addReportPhotos(evt) {
      const files = Array.from(evt.target.files || []);
      evt.target.value = "";
      for (const file of files) {
        if (this.reportPhotos.length >= this.maxReportPhotos) {
          this.notify(`You can add up to ${this.maxReportPhotos} photos.`);
          break;
        }
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          this.notify("Only JPG, PNG or WEBP photos are allowed.");
          continue;
        }
        if (file.size > 25 * 1024 * 1024) {
          this.notify("That photo is too large.");
          continue;
        }
        this.reportPhotos.push({ id: `${Date.now()}-${Math.random()}`, file, url: URL.createObjectURL(file) });
      }
    },
    removeReportPhoto(i) {
      const [gone] = this.reportPhotos.splice(i, 1);
      if (gone) URL.revokeObjectURL(gone.url);
    },
    clearReportPhotos() {
      this.reportPhotos.forEach((p) => URL.revokeObjectURL(p.url));
      this.reportPhotos = [];
    },
    closeDetail() {
      this.freeDetailPhotos();
      const d = this.detailView;
      this.detailView = null;
      this.adminPage = d ? (d.from === "overview" ? "overview" : d.kind === "doc" ? "documents" : "reports") : "overview";
    },
    closeResident() {
      const from = this.residentView ? this.residentView.from : "verifications";
      this.residentView = null;
      this.warnDialog = null;
      this.adminPage = from;
      // warnings may have been lifted on the details page: refresh the list behind it
      if (from === "verifications") Promise.resolve(this.refreshStaffData()).catch(() => {});
    },
    /* warnings of a resident (staff). "current" = only the active ones (the pill), "history" = every warning ever sent */
    async openWarnDialog(p, mode = "history") {
      this.warnDialog = { profile: p, mode, items: [], loading: true, error: "", confirm: null, busy: false, actionError: "" };
      const d = this.warnDialog; // the reactive copy, so the screen follows the changes below
      try {
        const items = await api.get(`/accounts/${p.id}/warnings`);
        if (this.warnDialog === d) d.items = this.numberWarnings(items);
      } catch (e) {
        if (this.warnDialog === d) d.error = e.message;
      } finally {
        if (this.warnDialog === d) d.loading = false;
      }
    },
    closeWarnDialog() {
      this.warnDialog = null;
    },
    // "Warning 3" stays Warning 3 in both views
    numberWarnings(items) {
      return items.map((w, i) => ({ ...w, no: i + 1 }));
    },
    warnItems() {
      const d = this.warnDialog;
      if (!d) return [];
      return d.mode === "current" ? d.items.filter((w) => w.status === "Active") : d.items;
    },
    // Lift = an active warning stops counting but stays in the history. Delete = a lifted or cleared warning is removed for good.
    askWarningAction(w, kind) {
      const d = this.warnDialog;
      if (!d || d.busy) return;
      d.confirm = { id: w.id, kind };
      d.actionError = "";
    },
    cancelWarningAction() {
      if (this.warnDialog) this.warnDialog.confirm = null;
    },
    async confirmWarningAction() {
      const d = this.warnDialog;
      if (!d || !d.confirm || d.busy || this.role !== "admin") return;
      const { id, kind } = d.confirm;
      d.busy = true;
      d.actionError = "";
      try {
        if (kind === "lift") this.updateProfile(d.profile, await api.post(`/accounts/${d.profile.id}/warnings/${id}/lift`));
        else await api.del(`/accounts/${d.profile.id}/warnings/${id}`);
        const items = await api.get(`/accounts/${d.profile.id}/warnings`);
        if (this.warnDialog === d) {
          d.items = this.numberWarnings(items);
          d.confirm = null;
        }
        this.notify(kind === "lift" ? "Warning lifted" : "Warning deleted");
      } catch (e) {
        if (this.warnDialog === d) d.actionError = e.message;
      } finally {
        if (this.warnDialog === d) d.busy = false;
      }
    },
    openAccountDialog(mode, profile) {
      this.accountDialog = { mode, profile, reason: "" };
      this.accountError = "";
    },
    closeAccountDialog() {
      this.accountDialog = null;
      this.accountError = "";
    },
    updateProfile(p, fresh) {
      Object.assign(p, fresh);
    },
    async confirmAccountDialog() {
      const d = this.accountDialog;
      if (!d) return;
      const reason = d.reason.trim();
      if (reason.length < 5) {
        this.accountError = "Please write a reason (at least 5 characters).";
        return;
      }
      const path = { warn: "warnings", deactivate: "deactivate", denyAppeal: "appeal/deny" }[d.mode];
      try {
        const fresh = await api.post(`/accounts/${d.profile.id}/${path}`, { reason });
        const wasActive = !d.profile.deactivated;
        this.updateProfile(d.profile, fresh);
        this.closeAccountDialog();
        if (d.mode === "warn") {
          this.notify(
            fresh.deactivated && wasActive
              ? `Warning ${MAX_WARNINGS} of ${MAX_WARNINGS} reached. Account deactivated`
              : `Warning ${fresh.warnings.length} of ${MAX_WARNINGS} sent`,
          );
        } else {
          this.notify(d.mode === "deactivate" ? "Account deactivated" : "Appeal denied");
        }
      } catch (e) {
        this.accountError = e.message;
      }
    },
    async reactivateAccount(p) {
      try {
        this.updateProfile(p, await api.post(`/accounts/${p.id}/reactivate`));
        this.notify("Account reactivated");
      } catch (e) {
        this.notify(e.message);
      }
    },
    // Resident side: appeal a deactivation, and acknowledge a warning
    async submitAppeal() {
      const message = this.appealText.trim();
      if (message.length < 10) {
        this.notify("Please explain your appeal (at least 10 characters).");
        return;
      }
      try {
        const res = await api.post("/accounts/me/appeal", { message });
        this.resident.appeal = res.appeal;
        this.appealText = "";
        this.notify("Appeal sent to the barangay");
      } catch (e) {
        this.notify(e.message);
      }
    },
    async acknowledgeWarnings() {
      this.warningAck = false;
      this.resident.warnings = this.resident.warnings.map((w) => ({ ...w, seen: true }));
      try {
        await api.post("/accounts/me/warnings/seen");
      } catch (e) {
        this.notify(e.message);
      }
    },

    // Status changes: Rejecting needs a reason (asked in a dialog first). An archived item must be restored
    //                 before its status can change. Reaching a final status archives the item automatically.
    onStatusChange(kind, item, evt) {
      const status = evt.target.value;
      if (item.archived) {
        evt.target.value = item.status;
        this.notify(`Restore this ${kind === "doc" ? "request" : "report"} first to change its status`);
        return;
      }
      if (status === "Rejected") {
        evt.target.value = item.status;
        this.openReject(kind, item);
        return;
      }
      return this.applyStatus(kind, item, status, "", evt);
    },
    openReject(kind, item) {
      this.rejectDialog = { kind, item, reason: "" };
      this.rejectError = "";
      this.$nextTick(() => {
        if (this.$refs.rejectReason) this.$refs.rejectReason.focus();
      });
    },
    closeReject() {
      this.rejectDialog = null;
      this.rejectError = "";
    },
    async confirmReject() {
      const d = this.rejectDialog;
      if (!d) return;
      const reason = d.reason.trim();
      if (reason.length < 5) {
        this.rejectError = "Please enter a reason for the rejection (at least 5 characters).";
        return;
      }
      this.closeReject();
      await this.applyStatus(d.kind, d.item, "Rejected", reason);
    },
    async applyStatus(kind, item, status, reason = "", evt = null) {
      if (item.status === status) return;
      const isDoc = kind === "doc";
      const path = isDoc ? "requests" : "reports";
      const label = isDoc ? "Document request" : "Concern report";
      try {
        const body = status === "Rejected" ? { status, reason } : { status };
        Object.assign(item, await api.patch(`/${path}/${item.id}/status`, body));
      } catch (e) {
        if (evt) evt.target.value = item.status;
        this.notify(e.message);
        return;
      }
      if (!FINAL_STATUS[kind].includes(status) || item.archived) {
        this.notify(isDoc ? "Document request updated" : "Concern report status updated");
        return;
      }
      try {
        Object.assign(item, await api.patch(`/${path}/${item.id}/archive`, { archived: true }));
        if (isDoc) this.docSelected = this.docSelected.filter((id) => id !== item.id);
        else this.reportSelected = this.reportSelected.filter((id) => id !== item.id);
        this.notify(`${label} ${status.toLowerCase()} and moved to Archive`);
      } catch (e) {
        this.notify(`${label} ${status.toLowerCase()}, but it could not be archived: ${e.message}`);
      }
    },
    async toggleArchive(item, kind) {
      const isDoc = kind === "document";
      const label = isDoc ? "Document request" : "Concern report";
      try {
        Object.assign(
          item,
          await api.patch(`/${isDoc ? "requests" : "reports"}/${item.id}/archive`, { archived: !item.archived }),
        );
        this.notify(item.archived ? `${label} archived` : `${label} restored from archive`);
      } catch (e) {
        this.notify(e.message);
      }
    },
    // Bulk selection: tick rows, then archive (or restore) them in one go
    visibleFor(kind) {
      return kind === "doc" ? this.filteredRequests : this.filteredReports;
    },
    selectedFor(kind) {
      return kind === "doc" ? this.docSelected : this.reportSelected;
    },
    allSelected(kind) {
      const rows = this.visibleFor(kind);
      const selected = this.selectedFor(kind);
      return rows.length > 0 && rows.every((r) => selected.includes(r.id));
    },
    toggleAll(kind) {
      const ids = this.allSelected(kind) ? [] : this.visibleFor(kind).map((r) => r.id);
      if (kind === "doc") this.docSelected = ids;
      else this.reportSelected = ids;
    },
    clearSelection(kind) {
      if (kind === "doc") this.docSelected = [];
      else this.reportSelected = [];
    },
    async bulkArchive(kind) {
      const isDoc = kind === "doc";
      const ids = this.selectedFor(kind);
      if (!ids.length) return;
      const archiving = (isDoc ? this.docView : this.reportView) === "active";
      const targets = (isDoc ? this.requests : this.reports).filter((r) => ids.includes(r.id));
      const results = await Promise.allSettled(
        targets.map((r) => api.patch(`/${isDoc ? "requests" : "reports"}/${r.id}/archive`, { archived: archiving })),
      );
      let done = 0;
      results.forEach((res, i) => {
        if (res.status === "fulfilled") {
          Object.assign(targets[i], res.value);
          done++;
        }
      });
      this.clearSelection(kind);
      const noun = isDoc ? "document request" : "concern report";
      const failed = results.length - done;
      this.notify(
        failed
          ? `${done} ${noun}${done === 1 ? "" : "s"} updated, ${failed} failed. Please try again.`
          : `${done} ${noun}${done === 1 ? "" : "s"} ${archiving ? "archived" : "restored"}`,
      );
    },

    // Announcements & alerts: archive / restore, and inline delete confirmation
    annKey(a) {
      return `${a.kind}-${a.id}`;
    },
    async archiveAnnouncement(a) {
      const isAlert = a.kind === "alert";
      const archiving = !a.archived;
      try {
        const updated = await api.patch(`/${isAlert ? "alerts" : "announcements"}/${a.id}/archive`, {
          archived: archiving,
        });
        const [live, archived] = isAlert ? ["alerts", "archivedAlerts"] : ["posts", "archivedPosts"];
        const [from, to] = archiving ? [live, archived] : [archived, live];
        this[from] = this[from].filter((x) => x.id !== a.id);
        this[to] = [updated, ...this[to]];
        this.notify(archiving ? "Announcement archived" : "Announcement restored");
      } catch (e) {
        this.notify(e.message);
      }
    },
    dismissEmergency() {
      if (!this.me || !this.activeAlert) return;
      this.dismissedAlerts = { ...this.dismissedAlerts, [this.me.id]: this.activeAlert.id };
      saveDismissed(this.dismissedAlerts);
    },
    async publishAnnouncement() {
      const f = this.postForm;
      try {
        if (f.type === "Emergency") {
          const { sms, ...alert } = await api.post("/alerts", { title: f.title, body: f.body });
          this.alerts.unshift(alert);
          this.smsNote = sms || null;
        } else {
          this.posts.unshift(
            await api.post("/announcements", { title: f.title, type: f.type, body: f.body, date: f.date }),
          );
        }
        this.postForm = blankPost();
        this.showPostForm = false;
        this.notify("Announcement published" + this.smsSummary());
      } catch (e) {
        this.notify(e.message);
      }
    },
    async deleteAnnouncement(a) {
      try {
        if (a.kind === "alert") {
          await api.del(`/alerts/${a.id}`);
          this.alerts = this.alerts.filter((x) => x.id !== a.id);
          this.archivedAlerts = this.archivedAlerts.filter((x) => x.id !== a.id);
        } else {
          await api.del(`/announcements/${a.id}`);
          this.posts = this.posts.filter((x) => x.id !== a.id);
          this.archivedPosts = this.archivedPosts.filter((x) => x.id !== a.id);
        }
        this.notify("Announcement deleted");
      } catch (e) {
        this.notify(e.message);
      } finally {
        this.deletingId = "";
      }
    },
    // Activity Log: 50 lines at a time, newest first
    async loadActivity(reset) {
      if (!this.isSuper) return;
      const act = this.activity;
      const seq = (this.activitySeq = (this.activitySeq || 0) + 1); // a newer search always wins over an older, slower one
      act.loading = true;
      act.error = "";
      try {
        const q = new URLSearchParams();
        if (act.category) q.set("category", act.category);
        if (act.search.trim()) q.set("search", act.search.trim());
        if (!reset && act.logs.length) q.set("before", act.logs[act.logs.length - 1].id);
        const r = await api.get(`/activity${q.toString() ? "?" + q : ""}`);
        if (seq !== this.activitySeq) return;
        act.logs = reset ? r.logs : act.logs.concat(r.logs);
        act.more = r.more;
        act.categories = r.categories || act.categories;
        act.keepDays = r.keep_days || act.keepDays;
      } catch (e) {
        if (seq !== this.activitySeq) return;
        act.error = e.message;
        if (reset) act.logs = [];
      }
      act.loading = false;
    },
    activityDay(at) {
      return this.formatDate(new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }));
    },
    activityTime(at) {
      return new Date(at).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
    },
    // Barangay Cache page: pick images and deleted accounts of THIS barangay, then delete them for good
    async loadCache() {
      if (!this.isSuper || !this.me?.brgy_id) return;
      const c = this.cache;
      const base = `/barangays/${this.me.brgy_id}`;
      c.loading = true;
      c.imageError = "";
      c.accountError = "";
      this.freeCache();
      const token = (this.cacheToken = (this.cacheToken || 0) + 1);
      const [imgs, accs] = await Promise.allSettled([api.get(`${base}/cache/images`), api.get(`${base}/deleted-accounts`)]);
      if (token !== this.cacheToken) return;
      if (imgs.status === "fulfilled") {
        c.images = imgs.value.images || [];
        c.imageTotal = imgs.value.total || c.images.length;
      } else {
        c.images = [];
        c.imageTotal = 0;
        c.imageError = imgs.reason?.message || "Couldn't load the images.";
      }
      if (accs.status === "fulfilled") c.accounts = accs.value || [];
      else {
        c.accounts = [];
        c.accountError = accs.reason?.message || "Couldn't load the deleted accounts.";
      }
      c.selImages = c.selImages.filter((p) => c.images.some((i) => i.pid === p));
      c.selAccounts = c.selAccounts.filter((id) => c.accounts.some((x) => x.id === id));
      c.loading = false;
      this.loadCacheThumbs(token);
    },
    // thumbnails: 4 at a time, stops when the page is left
    async loadCacheThumbs(token) {
      const c = this.cache;
      const todo = c.images.map((i) => i.pid).filter((p) => !c.thumbs[p]);
      const worker = async () => {
        while (todo.length && token === this.cacheToken) {
          const pid = todo.shift();
          try {
            const url = await api.blob(`/barangays/${this.me.brgy_id}/cache/image?pid=${encodeURIComponent(pid)}`);
            if (token !== this.cacheToken) return URL.revokeObjectURL(url);
            c.thumbs[pid] = url;
          } catch (e) {
            c.thumbs[pid] = "error";
          }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    },
    freeCache() {
      const c = this.cache;
      this.cacheToken = (this.cacheToken || 0) + 1;
      Object.values(c.thumbs).forEach((u) => u && u !== "error" && URL.revokeObjectURL(u));
      c.thumbs = {};
      c.focus = null;
      c.confirmOpen = false;
      c.confirm = "";
      c.confirmError = "";
    },
    cacheTab(tab) {
      this.cache.tab = tab;
      this.cache.focus = null;
    },
    cacheToggle(kind, id) {
      const list = kind === "image" ? this.cache.selImages : this.cache.selAccounts;
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      else list.push(id);
    },
    cacheToggleAll() {
      const c = this.cache;
      if (c.tab === "images") c.selImages = this.cacheTabAllSelected ? [] : c.images.map((i) => i.pid);
      else c.selAccounts = this.cacheTabAllSelected ? [] : c.accounts.map((x) => x.id);
    },
    cacheFocus(kind, item) {
      this.cache.focus = { kind, id: kind === "image" ? item.pid : item.id };
      if (kind === "image" && window.innerWidth < 1100 && this.cache.thumbs[item.pid] && this.cache.thumbs[item.pid] !== "error") {
        this.zoomPhoto = this.cache.thumbs[item.pid]; // phones: no side panel, show the photo big
      }
    },
    cacheOpenConfirm(mode) {
      const c = this.cache;
      c.mode = mode;
      c.confirm = "";
      c.confirmError = "";
      c.confirmOpen = true;
    },
    cacheCancelConfirm() {
      const c = this.cache;
      c.confirmOpen = false;
      c.confirm = "";
      c.confirmError = "";
    },
    async cacheDelete() {
      const c = this.cache;
      if (c.busy) return;
      c.busy = true;
      c.confirmError = "";
      const base = `/barangays/${this.me.brgy_id}`;
      const parts = [];
      try {
        const all = c.mode === "all";
        if (all ? c.imageTotal : c.selImages.length) {
          const r = await api.post(`${base}/cache/delete-images`, all ? { all: true, confirm: c.confirm } : { pids: c.selImages, confirm: c.confirm });
          parts.push(`Deleted ${r.images_removed} image${r.images_removed === 1 ? "" : "s"}${r.requests_reset ? `. ${r.requests_reset} waiting request${r.requests_reset === 1 ? "" : "s"} must be sent again` : ""}`);
        }
        if (all ? c.accounts.length : c.selAccounts.length) {
          const r = await api.post(`${base}/purge-deleted`, all ? { confirm: c.confirm } : { ids: c.selAccounts, confirm: c.confirm });
          parts.push(`Removed ${r.removed} deleted account${r.removed === 1 ? "" : "s"} for good${r.kept ? `, ${r.kept} could not be removed yet` : ""}${r.more ? ", run it again for the rest" : ""}`);
        }
        c.selImages = [];
        c.selAccounts = [];
        c.confirmOpen = false;
        c.confirm = "";
        c.busy = false;
        this.notify(parts.join(". ") || "Nothing to delete");
        await this.loadCache();
        await this.loadVerifRequests();
      } catch (e) {
        c.confirmError = parts.length ? `${parts.join(". ")}. Then: ${e.message}` : e.message;
        c.busy = false;
        if (parts.length) await this.loadCache();
      }
    },
    cacheSlot(slot) {
      return { front: "Front of ID", back: "Back of ID", selfie: "Selfie with ID", proof: "Proof of residency" }[slot] || "Unlinked photo";
    },
    cacheStatusClass(s) {
      return s === "Pending Review" ? "status-pending" : s === "Approved" ? "status-done" : s === "Rejected" ? "status-rejected" : "status-submitted";
    },
    // Emergency SMS (Barangay Settings, Super Admin)
    async loadSms() {
      if (!this.can("settings") || !this.me?.brgy_id) return;
      try {
        const r = await api.get(`/barangays/${this.me.brgy_id}/sms`);
        this.smsBox = { ...this.smsBox, ...r, loaded: true, busy: false };
      } catch (e) {
        this.smsBox = { ...this.smsBox, loaded: true, busy: false };
      }
    },
    async toggleSms() {
      const box = this.smsBox;
      if (box.busy || !this.can("settings")) return;
      box.busy = true;
      try {
        const r = await api.patch(`/barangays/${this.me.brgy_id}/sms`, { enabled: !box.enabled });
        this.smsBox = { ...box, ...r, busy: false };
        this.notify(r.enabled ? "Emergency SMS is on" : "Emergency SMS is off");
      } catch (e) {
        box.busy = false;
        this.notify(e.message);
      }
    },
    // Short line added to the "published" toast after an Emergency post
    smsSummary() {
      const s = this.smsNote;
      this.smsNote = null;
      if (!s || s.status === "off") return "";
      if (s.status === "sent") return `. SMS sent to ${s.sent} resident${s.sent === 1 ? "" : "s"}${s.total > s.sent ? " of " + s.total : ""}`;
      if (s.status === "none") return ". No SMS sent, no resident has a valid mobile number";
      return ". SMS could not be sent, the alert is still posted in the app";
    },
    // Fill the form from what is saved (also forgets a picture that was picked but not saved)
    openSettingsForm() {
      if (this.logoDraft.preview) URL.revokeObjectURL(this.logoDraft.preview);
      this.logoDraft = { file: null, preview: "", remove: false };
      this.settingsDraft = { ...this.settings };
      this.loadBarangayProfile().then(() => { if (!this.settingsDirty) this.settingsDraft = { ...this.settings }; });
    },
    // Pick a picture: checked and shown right away, uploaded only when Save is pressed
    pickLogo(e) {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return this.notify("Only JPG, PNG or WEBP logos are allowed.");
      if (f.size > 8 * 1024 * 1024) return this.notify("That logo is too large (8 MB at most).");
      if (this.logoDraft.preview) URL.revokeObjectURL(this.logoDraft.preview);
      this.logoDraft = { file: f, preview: URL.createObjectURL(f), remove: false };
    },
    removeLogo() {
      if (this.logoDraft.preview) URL.revokeObjectURL(this.logoDraft.preview);
      this.logoDraft = { file: null, preview: "", remove: Boolean(this.settings.logo) };
    },
    async saveSettings() {
      if (!this.canEditSettings || this.settingsBusy) return;
      this.settingsBusy = true;
      try {
        const d = this.settingsDraft;
        const body = {
          brgy_name: d.name,
          display_name: d.display,
          address: d.address,
          office_hours: d.hours,
          contact_number: d.contact,
          email: d.email,
          facebook_url: d.facebook,
          emergency_hotline: d.hotline,
          about: d.about,
        };
        if (this.logoDraft.file) body.logo_url = await api.uploadBarangayLogo(this.me.brgy_id, this.logoDraft.file);
        else if (this.logoDraft.remove) body.logo_url = "";
        const p = await api.patch(`/barangays/${this.me.brgy_id}`, body);
        Object.assign(this.settings, settingsFromProfile(p));
        this.settingsReady = p.ready !== false;
        this.openSettingsForm();
        this.notify(p.note || "Barangay settings saved");
      } catch (e) {
        this.notify(e.message);
      } finally {
        this.settingsBusy = false;
      }
    },

    // Modal:
    copyRef() {
      if (navigator.clipboard)
        navigator.clipboard
          .writeText(this.modalRef)
          .then(() => this.notify("Reference copied"))
          .catch(() => this.notify("Reference: " + this.modalRef));
      else this.notify("Reference: " + this.modalRef);
    },
    finishModal() {
      this.modal = "";
      this.page = this.modalNext;
      if (this.page === "track") this.trackSearch();
    },
  },
  mounted() {
    // Landing page "Sign Up" button opens this page with ?mode=signup
    if (new URLSearchParams(location.search).get("mode") === "signup") this.authMode = "signup";
    const phoneQuery = window.matchMedia("(max-width: 640px)");
    this.isPhone = phoneQuery.matches;
    phoneQuery.addEventListener("change", (e) => (this.isPhone = e.matches));
    // Announcements page on phones: the sticky filter chips hide when scrolling down far, and come back on the way up
    let lastScrollY = window.scrollY;
    window.addEventListener(
      "scroll",
      () => {
        const y = window.scrollY;
        if (this.page !== "announcements" || !this.isPhone) {
          if (this.annChipsHidden) this.annChipsHidden = false;
        } else if (y > lastScrollY + 6 && y > 400) {
          this.annChipsHidden = true;
        } else if (y < lastScrollY - 6 || y < 200) {
          this.annChipsHidden = false;
        }
        lastScrollY = y;
      },
      { passive: true },
    );
    document.addEventListener("click", (e) => {
      if (this.notifOpen && !e.target.closest(".notif-wrap")) this.notifOpen = false;
      if (this.menuOpen && !e.target.closest(".user-wrap")) this.menuOpen = false;
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      // Escape first closes the account menu, and does nothing else on that press
      if (this.menuOpen) {
        this.menuOpen = false;
        return;
      }
      this.notifOpen = false;
      if (this.locationWarn) this.cancelChangeLocation();
      else if (this.warnDialog) this.closeWarnDialog();
      else if (this.accountDialog) this.closeAccountDialog();
      else if (this.rejectDialog) this.closeReject();
      else if (this.role === "resident" && this.page === "track" && this.trackSearched) this.closeTrack();
    });
    const bar = document.querySelector(".topbar");
    if (bar) {
      const setHeaderHeight = () =>
        document.documentElement.style.setProperty("--header-h", `${bar.offsetHeight}px`);
      setHeaderHeight();
      if (window.ResizeObserver) new ResizeObserver(setHeaderHeight).observe(bar);
      window.addEventListener("resize", setHeaderHeight);
    }
    // Poll every 5 seconds (residents: notifications + account standing, staff: the tables).
    // Skipped while the tab is hidden, and refreshed right away when the user comes back.
    setInterval(() => this.refreshLive(), 5000);
    window.addEventListener("online", () => this.refreshLive());
    window.addEventListener("focus", () => this.refreshLive());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.refreshLive();
    });
    this.boot();
  },
}).mount("#app");