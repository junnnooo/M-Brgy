// Landing page: one site, no URL changes. Home (+ Barangay), Contact Us and About are shown and hidden
//               with `page`, the same idea as the portal's app.js. Vue comes from the CDN tag in index.html.
const { createApp, nextTick } = Vue;

const API_URL = location.port === "5173" ? "http://localhost:3000/api" : "/api";
const COLLAPSED_ROWS = 2; // rows of barangay cards shown before "See All"
const LOGO_PLACEHOLDER = "assets/logos/graphic.png"; // for barangays without a picture yet

const POSTS_SHOWN = 3;    // posts a guest sees on a barangay's Bulletin Board (the rest needs an account)
const POST_PREVIEW = 240; // characters of a post shown before "See more"

// Line icons for the Information panel (24 x 24, drawn with strokes)
const ICONS = {
  pin: ["M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z", "M12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
  clock: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 7v5l3.5 2"],
  phone: ["M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"],
  mail: ["M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "m3 7 9 6 9-6"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  alert: ["M12 3.5 2.8 19.5h18.4L12 3.5z", "M12 10v4.5", "M12 17.2h.01"],
};

// Cards per row on each screen size. Keep these widths in step with .brgy-grid in landing.css.
const GRID_PHONE = window.matchMedia("(max-width: 520px)");
const GRID_TABLET = window.matchMedia("(max-width: 760px)");
const gridColumns = () => (GRID_PHONE.matches ? 2 : GRID_TABLET.matches ? 3 : 4);
const SPY_OFFSET = 80; // px below the header where "Barangay" becomes the highlighted tab

// Hero slogans: edit the words and how long each one stays (in seconds). They play in this
// order, then start again from the first. Each slogan has its own hero photo (`image`): when
// the slogan changes, that photo grows in the photo strip while the others shrink. To swap a
// photo, just change the file name here.
const SLOGANS = [
  { text: "Need a document? Request it from home.", seconds: 5, image: "assets/image/image_1.jpg" },          // Document
  { text: "See a problem? Tell your barangay today.", seconds: 5, image: "assets/image/image_2.jpg" },        // Report Concern
  { text: "Never miss news from your barangay hall.", seconds: 5, image: "assets/image/image_3.jpg" },        // Announcement
  { text: "A better barangay starts with all of us.", seconds: 5, image: "assets/image/image_4.jpg" },        // Community
  { text: "kaBRGY, where your barangay is one click away!", seconds: 10, image: "assets/image/image_5.jpg" }, // kaBarangay
];

// Loads and decodes an image. Never rejects, so a missing photo can't keep the loading screen up.
function decodeImage(url) {
  const img = new Image();
  img.src = url;
  return img.decode().catch(() => {});
}

// Announcements (Schedules are announcements tagged "Schedule") and Emergency alerts become one list of posts, newest first
function buildPosts(announcements, alerts) {
  const now = Date.now();
  const when = (d) => { const t = Date.parse(d); return Number.isNaN(t) ? 0 : t; };
  const notes = announcements.map((a) => ({
    ...a,
    key: `a-${a.id}`,
    group: /schedule/i.test(a.type || "") ? "schedule" : "announcement",
    label: a.type || "Announcement",
    ts: when(a.date),
  }));
  const emergencies = alerts.map((a) => ({
    ...a,
    key: `e-${a.id}`,
    group: "emergency",
    label: "Emergency",
    ts: when(a.starts_at || a.date),
    active: when(a.starts_at) <= now && (!a.expires_at || when(a.expires_at) > now),
  }));
  return [...notes, ...emergencies].sort((x, y) => y.ts - x.ts);
}

createApp({
  data() {
    return {
      page: "home",
      heroInView: true, // the hero is still on screen (watched by watchHero)
      atBottom: false,  // the page is scrolled to the very end (watched by watchFooter)
      columns: gridColumns(), // barangay cards per row (follows the screen size)

      // Hero slogan carousel
      slogans: SLOGANS,
      slogan: 0,
      sloganHold: false, // mouse is over it
      sloganTimer: null,
      sloganLeft: SLOGANS[0].seconds * 1000, // time left on the current slogan
      sloganStarted: 0,
      tabHidden: false,
      loaderDone: !document.documentElement.classList.contains("kb-loading"),

      // Barangay picker
      locations: [],
      loadingLocations: true,
      loadFailed: false,
      provinceId: "",
      municipalityId: "",
      expanded: false,

      // Barangay page (opens from a barangay card)
      selected: null,
      posts: [],
      postsLoading: false,
      postsFailed: false,
      postTab: "all",
      openPosts: {}, // posts whose "See more" is open
      profile: null, // the barangay's public details (address, hours, contact...)
      profileLoading: false,
      profileFailed: false,
      postTabs: [
        { id: "all", label: "All" },
        { id: "announcement", label: "Announcements" },
        { id: "schedule", label: "Schedules" },
        { id: "emergency", label: "Emergencies" },
      ],

      // Contact form
      form: { name: "", email: "", message: "" },
      errors: { name: "", email: "", message: "" },
      sending: false,
      result: null,
    };
  },

  computed: {
    sloganWords() {
      return this.slogans.map((s) => s.text.split(" "));
    },
    // Runs only while the hero is on screen (this also covers Contact and About, where Home is
    // hidden), the tab is visible, the loading screen is gone and the mouse is not over the slogan
    sloganRunning() {
      return !this.sloganHold && this.heroInView && !this.tabHidden && this.loaderDone;
    },
    // Which Home tab is lit while scrolling: Barangay once the hero has scrolled past the header
    spy() {
      return this.heroInView && !this.atBottom ? "home" : "barangay";
    },
    // The Highlighted Tab: follows the scroll on Home, otherwise the page itself
    // (a barangay's own page counts as part of the Barangay tab)
    activeTab() {
      if (this.page === "brgy") return "barangay";
      return this.page === "home" ? this.spy : this.page;
    },
    // Rows of the Information panel. Empty details are left out. The emergency hotline comes first.
    facts() {
      const p = this.profile;
      if (!p) return [];
      const tel = (v) => `tel:${String(v).replace(/[^\d+]/g, "")}`;
      const fb = /^https?:\/\//i.test(p.facebook_url || "") ? p.facebook_url : "";
      return [
        { key: "hotline", label: "Emergency hotline", value: p.emergency_hotline, href: p.emergency_hotline && tel(p.emergency_hotline), icon: ICONS.alert, urgent: true },
        { key: "address", label: "Address", value: p.address, icon: ICONS.pin },
        { key: "hours", label: "Office hours", value: p.office_hours, icon: ICONS.clock },
        { key: "phone", label: "Contact number", value: p.contact_number, href: p.contact_number && tel(p.contact_number), icon: ICONS.phone },
        { key: "email", label: "Email", value: p.email, href: p.email && `mailto:${p.email}`, icon: ICONS.mail },
        { key: "fb", label: "Facebook page", value: fb.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, ""), href: fb, external: true, icon: ICONS.link },
      ].filter((f) => f.value);
    },
    hasInfo() {
      return Boolean(this.profile && this.profile.about) || this.facts.length > 0;
    },
    filteredPosts() {
      return this.postTab === "all" ? this.posts : this.posts.filter((p) => p.group === this.postTab);
    },
    shownPosts() {
      return this.filteredPosts.slice(0, POSTS_SHOWN);
    },
    hiddenPosts() {
      return Math.max(0, this.filteredPosts.length - POSTS_SHOWN);
    },
    emptyText() {
      return {
        all: "This barangay hasn't posted anything yet.",
        announcement: "No announcements posted yet.",
        schedule: "No schedules posted yet.",
        emergency: "No emergency notices posted.",
      }[this.postTab];
    },
    province() {
      return this.locations.find((p) => String(p.province_id) === String(this.provinceId));
    },
    municipalities() {
      return this.province ? this.province.municipalities : [];
    },
    municipality() {
      return this.municipalities.find((m) => String(m.municipality_id) === String(this.municipalityId));
    },
    barangays() {
      return this.municipality ? this.municipality.barangays || [] : [];
    },
    collapsedCount() {
      return this.columns * COLLAPSED_ROWS;
    },
    visibleBarangays() {
      return this.expanded ? this.barangays : this.barangays.slice(0, this.collapsedCount);
    },
    statusText() {
      if (this.loadFailed) return "Can't load locations right now. Is the server running on port 3000?";
      if (this.loadingLocations) return "Loading locations…";
      if (this.municipality && !this.barangays.length) return "No barangays are listed for this municipality yet.";
      return "";
    },
  },

  created() {
    // Browser objects, not display data, so they stay out of `data` (no reactivity needed)
    this.headerObserver = null;
    this.heroObserver = null;
    this.footerObserver = null;
    this.headerHeight = 0;
    this.onVisibilityChange = () => { this.tabHidden = document.hidden; };
    this.onGridChange = () => { this.columns = gridColumns(); };
    // The browser's Back button (and the phone's back gesture) closes the barangay page
    this.onPopState = () => { if (this.page === "brgy") this.go("barangay"); };
  },

  watch: {
    sloganRunning: {
      immediate: true,
      handler(on) {
        on ? this.startSlogans() : this.pauseSlogans();
      },
    },
  },

  methods: {
    /* ---------- Hero slogan carousel ---------- */
    startSlogans() {
      clearTimeout(this.sloganTimer);
      this.sloganStarted = Date.now();
      this.sloganTimer = setTimeout(this.nextSlogan, this.sloganLeft);
    },
    // Remembers the time left, so a pause does not restart the slogan's countdown
    pauseSlogans() {
      if (!this.sloganTimer) return;
      clearTimeout(this.sloganTimer);
      this.sloganTimer = null;
      this.sloganLeft = Math.max(0, this.sloganLeft - (Date.now() - this.sloganStarted));
    },
    nextSlogan() {
      this.slogan = (this.slogan + 1) % this.slogans.length;
      this.sloganLeft = this.slogans[this.slogan].seconds * 1000;
      this.startSlogans();
    },
    onSloganPointer(e, inside) {
      if (e.pointerType === "mouse") this.sloganHold = inside; // touch has no "hover", so ignore it
    },

    /* ---------- Barangay page ---------- */
    async openBarangay(b) {
      this.selected = b;
      this.page = "brgy";
      this.postTab = "all";
      this.openPosts = {};
      this.loadPosts(b.brgy_id);
      this.loadProfile(b.brgy_id);
      history.pushState({ kbBrgy: true }, "", `#barangay/${b.brgy_id}`);
      window.scrollTo({ top: 0 });
      await nextTick();
      if (this.$refs.bpTitle) this.$refs.bpTitle.focus({ preventScroll: true });
    },
    closeBarangay() {
      // Went through openBarangay: step back in history (popstate then shows the list again)
      if (history.state && history.state.kbBrgy) history.back();
      else this.go("barangay");
    },

    /* ---------- Information panel ---------- */
    // Public details of the barangay: GET /api/barangays/:id/profile needs no sign-in
    async loadProfile(id) {
      const run = (this.profileRun = (this.profileRun || 0) + 1);
      this.profileLoading = true;
      this.profileFailed = false;
      this.profile = null;
      let data = null;
      try {
        const res = await fetch(`${API_URL}/barangays/${encodeURIComponent(id)}/profile`);
        if (!res.ok) throw new Error();
        data = await res.json();
      } catch (err) { /* the panel shows "Try again" */ }
      if (run !== this.profileRun) return; // another barangay was opened in the meantime
      this.profile = data;
      this.profileFailed = !data;
      this.profileLoading = false;
    },

    /* ---------- Bulletin Board posts ---------- */
    async loadPosts(id) {
      const run = (this.postsRun = (this.postsRun || 0) + 1);
      this.postsLoading = true;
      this.postsFailed = false;
      this.posts = [];
      const q = encodeURIComponent(id);
      let posts = null;
      try {
        const [a, e] = await Promise.all([
          fetch(`${API_URL}/announcements?brgy_id=${q}`),
          fetch(`${API_URL}/alerts?brgy_id=${q}`),
        ]);
        if (!a.ok || !e.ok) throw new Error();
        posts = buildPosts(await a.json(), await e.json());
      } catch (err) { /* the board shows "Try again" */ }
      if (run !== this.postsRun) return; // another barangay was opened in the meantime
      this.posts = posts || [];
      this.postsFailed = !posts;
      this.postsLoading = false;
    },
    postDate(p) {
      const d = String(p.date || "");
      if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return d;
      return new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    },
    isLong(p) {
      return String(p.body || "").trim().length > POST_PREVIEW;
    },
    postText(p) {
      const body = String(p.body || "").trim();
      if (this.openPosts[p.key] || body.length <= POST_PREVIEW) return body;
      const cut = body.slice(0, POST_PREVIEW);
      const space = cut.lastIndexOf(" ");
      return (space > POST_PREVIEW * 0.6 ? cut.slice(0, space) : cut).trimEnd() + "…";
    },

    /* ---------- Navigation: show and hide ---------- */
    async go(target) {
      if (target === "contact" || target === "about") {
        this.page = target;
        window.scrollTo({ top: 0 });
        return;
      }

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const comingBack = this.page !== "home";
      this.page = "home";
      await nextTick();
      const behavior = comingBack || reduced ? "auto" : "smooth";
      if (target === "home") window.scrollTo({ top: 0, behavior });
      else document.getElementById("barangay").scrollIntoView({ behavior, block: "start" });
    },

    /* ---------- Scroll tracking (observers, so no scroll listener runs on every frame) ---------- */
    // Keeps --header-h equal to the header's real height (it wraps to two rows on phones, so a
    // fixed number made "Barangay" scroll underneath it) and re-aims the hero observer with it.
    watchHeader() {
      const header = this.$refs.header;
      this.headerObserver = new ResizeObserver(() => {
        const height = header.offsetHeight;
        if (!height || height === this.headerHeight) return;
        this.headerHeight = height;
        document.documentElement.style.setProperty("--header-h", height + "px");
        this.watchHero(height);
      });
      this.headerObserver.observe(header);
    },

    // The hero counts as "in view" until its bottom edge scrolls above the header (+ SPY_OFFSET)
    watchHero(headerHeight) {
      if (this.heroObserver) this.heroObserver.disconnect();
      this.heroObserver = new IntersectionObserver(
        (entries) => { this.heroInView = entries[entries.length - 1].isIntersecting; },
        { rootMargin: `-${headerHeight + SPY_OFFSET + 1}px 0px 0px 0px` } // +1: an edge that only touches the line is not "in view"
      );
      this.heroObserver.observe(document.getElementById("home"));
    },

    // The footer is fully visible only when the page is scrolled to the very end
    watchFooter() {
      this.footerObserver = new IntersectionObserver(
        (entries) => { this.atBottom = entries[entries.length - 1].isIntersecting; },
        { threshold: 1 }
      );
      this.footerObserver.observe(document.querySelector(".site-footer"));
    },

    // The loading screen announces when it lifts, so slogan 1 starts only once visitors can see it
    waitForLoader() {
      if (this.loaderDone) return;
      document.addEventListener("kb-loader-lift", () => { this.loaderDone = true; }, { once: true });
    },

    /* ---------- Barangay picker ---------- */
    onProvinceChange() {
      this.municipalityId = "";
      this.expanded = false;
    },

    // The barangay's own picture, resized by Cloudinary so a card never downloads the full upload
    logoSrc(b) {
      if (!b.logo_url) return LOGO_PLACEHOLDER;
      return b.logo_url.replace("/image/upload/", "/image/upload/c_limit,w_240,h_240,f_auto,q_auto/");
    },
    // A picture that fails to load is swapped for the placeholder (once, so it can't loop)
    onLogoError(e) {
      const img = e.target;
      if (img.getAttribute("src") === LOGO_PLACEHOLDER) return;
      img.src = LOGO_PLACEHOLDER;
      img.parentElement.classList.add("is-placeholder");
    },

    async loadLocations() {
      try {
        const res = await fetch(`${API_URL}/locations`);
        if (!res.ok) throw new Error();
        this.locations = await res.json();
      } catch (e) {
        this.loadFailed = true;
      }
      this.loadingLocations = false;
    },

    /* ---------- Contact form ---------- */
    validate() {
      const { name, email, message } = this.form;
      this.errors.name = name.trim() ? "" : "Please type your name.";
      if (!email.trim()) this.errors.email = "Please type your email address.";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) this.errors.email = "This does not look like an email address. It should look like name@example.com.";
      else this.errors.email = "";
      this.errors.message = message.trim().length >= 10 ? "" : "Please write your message. A few words is enough.";
      return ["name", "email", "message"].find((field) => this.errors[field]);
    },

    async sendMessage() {
      this.result = null;
      const firstBad = this.validate();
      if (firstBad) {
        this.$refs[firstBad].focus();
        return;
      }

      this.sending = true;
      try {
        const res = await fetch(`${API_URL}/contact`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: this.form.name.trim(),
            email: this.form.email.trim(),
            message: this.form.message.trim(),
          }),
        });
        if (!res.ok) throw new Error();
        this.form = { name: "", email: "", message: "" };
        this.result = { kind: "success", text: "Thank you! Your message was sent. We will reply to your email soon." };
      } catch (e) {
        this.result = { kind: "error", text: "Sorry, we could not send your message right now. Please try again later, or call or email us using the details above." };
      }
      this.sending = false;
      await nextTick();
      if (this.$refs.result) this.$refs.result.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
  },

  mounted() {
    this.watchHeader();
    this.watchFooter();
    this.waitForLoader();
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    GRID_PHONE.addEventListener("change", this.onGridChange);
    GRID_TABLET.addEventListener("change", this.onGridChange);
    window.addEventListener("popstate", this.onPopState);

    // Everything starts loading right here. The loading screen waits for the locations and for
    // slogan 1's photo to be ready to draw (it also waits for every <img>, see index.html).
    const locations = this.loadLocations();
    if (window.kbLoader) {
      window.kbLoader.hold(locations);
      window.kbLoader.hold(decodeImage(SLOGANS[0].image));
    }
    // Tells the loading screen the app is drawn, so it can start checking the images
    document.dispatchEvent(new Event("kb-app-mounted"));
  },

  beforeUnmount() {
    clearTimeout(this.sloganTimer);
    [this.headerObserver, this.heroObserver, this.footerObserver].forEach((o) => o && o.disconnect());
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    GRID_PHONE.removeEventListener("change", this.onGridChange);
    GRID_TABLET.removeEventListener("change", this.onGridChange);
    window.removeEventListener("popstate", this.onPopState);
  },
}).mount("#app");
