// Thin wrapper around the kaBRGY Express API. Keeps the login tokens in localStorage.
const API_URL = location.port === "5173" ? "http://localhost:3000/api" : "/api";
const ACCESS_KEY = "kabrgy_access_token";
const REFRESH_KEY = "kabrgy_refresh_token";

// Image upload limits (also enforce these in your Cloudinary upload preset / server)
const MAX_IMAGE_MB = 5;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const api = {
  accessToken: localStorage.getItem(ACCESS_KEY),
  refreshToken: localStorage.getItem(REFRESH_KEY),
  onAuthLost: null, // set by the app: called when the session can't be renewed

  setTokens({ access_token, refresh_token }) {
    this.accessToken = access_token;
    this.refreshToken = refresh_token;
    localStorage.setItem(ACCESS_KEY, access_token);
    localStorage.setItem(REFRESH_KEY, refresh_token);
  },

  clearTokens() {
    this.accessToken = this.refreshToken = null;
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },

  // Several requests can hit an expired token at the same moment. They all share ONE refresh call,
  // so a rotating refresh token is never spent twice. The session is only dropped when the server
  // actually rejects the token, not when the network blips or the server has a bad moment.
  refresh() {
    if (!this.refreshToken) return Promise.resolve(false);
    if (!this._refreshing) {
      this._refreshing = this._doRefresh().finally(() => {
        this._refreshing = null;
      });
    }
    return this._refreshing;
  },

  async _doRefresh() {
    let res;
    try {
      res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: this.refreshToken }),
      });
    } catch (e) {
      return false; // network problem: keep the session, the next request will try again
    }

    if (res.status === 401 || res.status === 403) {
      this.clearTokens(); // the server rejected the token: the session is really over
      if (this.onAuthLost) this.onAuthLost();
      return false;
    }
    if (!res.ok) return false; // temporary server problem: keep the session

    try {
      this.setTokens(await res.json());
      return true;
    } catch (e) {
      return false;
    }
  },

  async request(path, { method = "GET", body, retry = true } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;

    let res;
    try {
      res = await fetch(`${API_URL}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new Error("Can't reach the server. Is it running on port 3000?");
    }

    // Expired access token: renew once and retry
    if (res.status === 401 && retry && !path.startsWith("/auth/") && (await this.refresh())) {
      return this.request(path, { method, body, retry: false });
    }

    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  },

  get(path) { return this.request(path); },
  post(path, body = {}) { return this.request(path, { method: "POST", body }); },
  patch(path, body = {}) { return this.request(path, { method: "PATCH", body }); },
  put(path, body = {}) { return this.request(path, { method: "PUT", body }); },
  del(path) { return this.request(path, { method: "DELETE" }); },

  // ---------------------------------------------------------------------------
  // Cloudinary images
  // ---------------------------------------------------------------------------

  // Uploads one image straight to Cloudinary using a signature from our server.
  // `type` must be one of the folders the server allows (e.g. "reports", "announcements",
  // "profiles", "requests"). Returns { url, publicId } - save BOTH in Supabase.
  async uploadImage(file, type) {
    if (!file) throw new Error("No file selected.");
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      throw new Error("Only JPG, PNG or WEBP images are allowed.");
    }
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      throw new Error(`Image is too large (max ${MAX_IMAGE_MB} MB).`);
    }

    // 1) Ask our server for a signature (goes through the normal auth + token refresh)
    const sig = await this.post("/uploads/sign", { type });

    // 2) Send the file directly to Cloudinary (no Authorization header here!)
    const form = new FormData();
    form.append("file", file);
    form.append("api_key", sig.apiKey);
    form.append("timestamp", sig.timestamp);
    form.append("signature", sig.signature);
    form.append("folder", sig.folder);

    let res;
    try {
      res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, {
        method: "POST",
        body: form,
      });
    } catch (e) {
      throw new Error("Couldn't reach the image service. Check your connection.");
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data.error && data.error.message) || "Image upload failed.");
    }
    return { url: data.secure_url, publicId: data.public_id };
  },

  // Deletes an image by its Cloudinary public_id (the server checks who is allowed to).
  deleteImage(publicId) {
    return this.request("/uploads", { method: "DELETE", body: { publicId } });
  },

  // Turns a stored Cloudinary URL into an optimized one (auto format/quality, resized).
  // Non-Cloudinary URLs (e.g. old Supabase images) are returned unchanged.
  imageUrl(url, { width = 600, crop = "limit" } = {}) {
    if (!url || !url.includes("/res.cloudinary.com/") && !url.includes("//res.cloudinary.com/")) return url;
    return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width},c_${crop}/`);
  },
};
