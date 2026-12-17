const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const GalleryPhoto = require('../models/GalleryPhoto');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');

const router = express.Router();

const createPhotoSchema = z.object({
  title: z.string().trim().min(2, 'Photo title is required').max(100),
  category: z.string().trim().max(50).optional().default('Match Day'),
  imageUrl: z.string().trim().min(5, 'Photo image is required'),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const photos = await GalleryPhoto.find({}).sort({ createdAt: -1 }).limit(40).lean();
    res.json({ photos });
  })
);

router.post(
  '/',
  requireAuth,
  requireAdmin,
  validateBody(createPhotoSchema),
  asyncHandler(async (req, res) => {
    const photo = await GalleryPhoto.create(req.body);
    res.status(201).json({ photo });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid photo id');
    }
    const deleted = await GalleryPhoto.findByIdAndDelete(req.params.id).lean();
    if (!deleted) {
      throw new ApiError(404, 'Photo not found');
    }
    res.json({ ok: true });
  })
);

module.exports = router;
