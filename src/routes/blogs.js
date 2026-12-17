const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const BlogPost = require('../models/BlogPost');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');

const router = express.Router();

const createBlogSchema = z.object({
  title: z.string().trim().min(3, 'Title is required').max(140),
  category: z.string().trim().max(50).optional().default('Club News'),
  summary: z.string().trim().min(10, 'Summary is required').max(300),
  content: z.string().trim().min(20, 'Content is required').max(5000),
  imageUrl: z.string().trim().optional().default(''),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const blogs = await BlogPost.find({}).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ blogs });
  })
);

router.post(
  '/',
  requireAuth,
  requireAdmin,
  validateBody(createBlogSchema),
  asyncHandler(async (req, res) => {
    const blog = await BlogPost.create({
      ...req.body,
      authorName: req.user?.name || 'Sajilo Futsal Admin',
    });
    res.status(201).json({ blog });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid blog id');
    }
    const deleted = await BlogPost.findByIdAndDelete(req.params.id).lean();
    if (!deleted) {
      throw new ApiError(404, 'Blog post not found');
    }
    res.json({ ok: true });
  })
);

module.exports = router;
