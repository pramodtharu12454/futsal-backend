const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const Review = require('../models/Review');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');

const router = express.Router();

const createReviewSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(80, 'Name is too long'),
  rating: z.number().int().min(1, 'Rating must be between 1 and 5').max(5, 'Rating must be between 1 and 5'),
  comment: z.string().trim().min(5, 'Please write a short review').max(600, 'Review is too long'),
});

const updateStatusSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const reviews = await Review.find({ status: 'approved' })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ reviews });
  })
);

router.post(
  '/',
  validateBody(createReviewSchema),
  asyncHandler(async (req, res) => {
    const review = await Review.create({
      ...req.body,
      status: 'pending',
    });
    res.status(201).json({
      review,
      message: 'Thank you! Your review has been submitted for admin approval.',
    });
  })
);

router.get(
  '/manage',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.status && ['pending', 'approved', 'rejected'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    const reviews = await Review.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ reviews });
  })
);

router.patch(
  '/:id/status',
  requireAuth,
  requireAdmin,
  validateBody(updateStatusSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid review id');
    }
    const { status } = req.body;
    const review = await Review.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: true }
    ).lean();

    if (!review) {
      throw new ApiError(404, 'Review not found');
    }

    res.json({ review });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid review id');
    }
    const deleted = await Review.findByIdAndDelete(req.params.id).lean();
    if (!deleted) {
      throw new ApiError(404, 'Review not found');
    }
    res.json({ ok: true });
  })
);

module.exports = router;
