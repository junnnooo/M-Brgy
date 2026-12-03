const express = require('express');
const cloudinary = require('../utils/cloudinary');
const { requireAuth } = require('../middleware/auth'); // adjust to your actual middleware

const router = express.Router();
const ALLOWED_TYPES = ['reports', 'announcements', 'profiles', 'requests'];

// 1) Give the client a signature for one upload
router.post('/sign', requireAuth, (req, res) => {
  const { type } = req.body;
  if (!ALLOWED_TYPES.includes(type)) {
    return res.status(400).json({ error: 'Invalid upload type' });
  }

  const timestamp = Math.round(Date.now() / 1000);
  const folder = `m-brgy/${type}`;
  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder },
    process.env.CLOUDINARY_API_SECRET
  );

  res.json({
    signature,
    timestamp,
    folder,
    apiKey: process.env.CLOUDINARY_API_KEY,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
  });
});

// 2) Delete an image
router.delete('/', requireAuth, async (req, res) => {
  const { publicId } = req.body;
  if (!publicId || !publicId.startsWith('m-brgy/')) {
    return res.status(400).json({ error: 'Invalid publicId' });
  }

  // TODO: look up the Supabase row that owns this publicId and confirm
  // req.user is its owner, or is an Admin/Owner for that barangay.

  const result = await cloudinary.uploader.destroy(publicId, { invalidate: true });
  res.json(result);
});

module.exports = router;