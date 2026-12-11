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

  // Fetches a private photo with the login token and returns a temporary browser link for it.
  // (An <img> tag can't send the token, so the photo is fetched here first.) Call URL.revokeObjectURL when done.
  async blob(path, retry = true) {
    const headers = this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {};
    let res;
    try {
      res = await fetch(`${API_URL}${path}`, { headers });
    } catch (e) {
      throw new Error("Can't reach the server.");
    }
    if (res.status === 401 && retry && (await this.refresh())) return this.blob(path, false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Photo failed to load (${res.status})`);
    }
    return URL.createObjectURL(await res.blob());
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

  // Phone cameras make 4 to 8 MB pictures. Shrinks a big photo to 1600px at most (JPG) before it is sent,
  // so it stays under the 5 MB limit. A small photo, or one that can't be shrunk here, is sent as it is.
  async prepareImage(file) {
    if (!file || file.size <= 800 * 1024) return file;
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      if (bitmap.close) bitmap.close();
      const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
      if (blob && blob.size < file.size) {
        return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
      }
    } catch (e) {
      /* send the original photo */
    }
    return file;
  },

  // The barangay's profile picture: cropped to a square, sent straight to Cloudinary (public, one per barangay).
  // Returns the picture's address to send with the settings.
  async uploadBarangayLogo(brgyId, file) {
    if (!file) throw new Error("No picture selected.");
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) throw new Error("Only JPG, PNG or WEBP pictures are allowed.");
    let blob = file;
    try {
      const bitmap = await createImageBitmap(file);
      const side = Math.min(bitmap.width, bitmap.height);
      const size = Math.min(512, side);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d").drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
      if (bitmap.close) bitmap.close();
      const out = await new Promise((done) => canvas.toBlob(done, "image/png"));
      if (out) blob = new File([out], "logo.png", { type: "image/png" });
    } catch (e) {
      throw new Error("Couldn't read that picture. Try another one.");
    }
    if (blob.size > MAX_IMAGE_MB * 1024 * 1024) throw new Error(`That picture is too large (max ${MAX_IMAGE_MB} MB).`);

    const { upload_url, ...fields } = await this.post(`/barangays/${brgyId}/logo/sign`, {});
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    form.append("file", blob); // the file goes last
    let res;
    try {
      res = await fetch(upload_url, { method: "POST", body: form });
    } catch (e) {
      throw new Error("Couldn't reach the image service. Check your connection.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || "Picture upload failed. Please try again.");
    return data.secure_url;
  },

  // Sends ONE private verification photo (slot: front, back, selfie or proof) straight to Cloudinary.
  // The server gives the signature and the private folder. Returns the public_id to send to /verification/submit.
  uploadVerificationPhoto(file, slot) {
    return this.uploadPrivatePhoto(file, "/uploads/verification/sign", { slot });
  },

  // Sends ONE private photo of a concern report. Returns the public_id to send with the report.
  uploadReportPhoto(file) {
    return this.uploadPrivatePhoto(file, "/uploads/report/sign", {});
  },

  async uploadPrivatePhoto(file, signPath, signBody) {
    if (!file) throw new Error("No photo selected.");
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      throw new Error("Only JPG, PNG or WEBP photos are allowed.");
    }
    const ready = await this.prepareImage(file);
    if (ready.size > MAX_IMAGE_MB * 1024 * 1024) {
      throw new Error(`That photo is too large (max ${MAX_IMAGE_MB} MB).`);
    }

    const { upload_url, ...fields } = await this.post(signPath, signBody);
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    form.append("file", ready); // the file goes last

    let res;
    try {
      res = await fetch(upload_url, { method: "POST", body: form });
    } catch (e) {
      throw new Error("Couldn't reach the image service. Check your connection.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || "Photo upload failed. Please try again.");
    return data.public_id;
  },

  // Turns a stored Cloudinary URL into an optimized one (auto format/quality, resized).
  // Non-Cloudinary URLs (e.g. old Supabase images) are returned unchanged.
  imageUrl(url, { width = 600, crop = "limit" } = {}) {
    if (!url || !url.includes("/res.cloudinary.com/") && !url.includes("//res.cloudinary.com/")) return url;
    return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width},c_${crop}/`);
  },
};
