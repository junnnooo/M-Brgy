// Landing page: one site, no URL changes. Home (+ Barangay), Contact Us and About are shown and hidden
//               with `page`, the same idea as the portal's app.js. Vue comes from the CDN tag in index.html.
const { createApp, nextTick } = Vue;

const API_URL = location.port === "5173" ? "http://localhost:3000/api" : "/api";
const COLLAPSED_COUNT = 5;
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

createApp({
  data() {
    return {
      page: "home",
      heroInView: true, // the hero is still on screen (watched by watchHero)
      atBottom: false,  // the page is scrolled to the very end (watched by watchFooter)
      collapsedCount: COLLAPSED_COUNT,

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
    activeTab() {
      return this.page === "home" ? this.spy : this.page;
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
    visibleBarangays() {
      return this.expanded ? this.barangays : this.barangays.slice(0, COLLAPSED_COUNT);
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
  },
}).mount("#app");
