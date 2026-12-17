const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const Pitch = require('../models/Pitch');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');

const router = express.Router();

const pitchSchema = z.object({
  name: z.string().trim().min(2, 'Pitch name is required'),
  format: z.enum(['5v5', '7v7']),
  pricePerSlot: z.number().min(0, 'Price must be zero or greater'),
  turfType: z
    .string()
    .trim()
    .max(120, 'Turf type is too long')
    .optional()
    .default(''),
  description: z
    .string()
    .trim()
    .max(1000, 'Description is too long')
    .optional()
    .default(''),
  lightingNotes: z
    .string()
    .trim()
    .max(300, 'Lighting notes are too long')
    .optional()
    .default(''),
  rules: z
    .string()
    .trim()
    .max(1000, 'Rules are too long')
    .optional()
    .default(''),
  isActive: z.boolean().optional().default(true),
});

const updatePitchSchema = pitchSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Provide at least one field to update' }
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.format && ['5v5', '7v7'].includes(req.query.format)) {
      filter.format = req.query.format;
    }
    if (req.query.includeInactive !== 'true') {
      filter.isActive = true;
    }

    const pitches = await Pitch.find(filter).sort({ format: 1, name: 1 }).lean();
    res.json({ pitches });
  })
);

router.post(
  '/',
  requireAuth,
  requireAdmin,
  validateBody(pitchSchema),
  asyncHandler(async (req, res) => {
    const pitch = await Pitch.create(req.body);
    res.status(201).json({ pitch });
  })
);

router.patch(
  '/:id',
  requireAuth,
  requireAdmin,
  validateBody(updatePitchSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid pitch identifier');
    }

    const pitch = await Pitch.findById(req.params.id);
    if (!pitch) {
      throw new ApiError(404, 'Pitch not found');
    }

    Object.assign(pitch, req.body);
    await pitch.save();

    res.json({ pitch });
  })
);

module.exports = router;
