const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const Team = require('../models/Team');
const PlayerPost = require('../models/PlayerPost');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');

const router = express.Router();

const createTeamSchema = z.object({
  name: z.string().trim().min(2, 'Team name is required').max(80),
  format: z.enum(['5v5', '7v7']).default('5v5'),
  captainName: z.string().trim().min(2, 'Captain name is required').max(80),
  phone: z.string().trim().min(7, 'Phone number is required').max(30),
  skillLevel: z.enum(['Casual', 'Intermediate', 'Competitive']).default('Intermediate'),
  maxMembers: z.number().int().min(2).max(20).default(8),
  description: z.string().trim().max(400).optional().default(''),
});

const createPlayerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(80),
  position: z.enum(['Goalkeeper', 'Defender', 'Midfielder', 'Forward', 'Any']).default('Any'),
  format: z.enum(['5v5', '7v7']).default('5v5'),
  preferredTime: z.string().trim().max(80).optional().default('Evening (6 PM - 9 PM)'),
  phone: z.string().trim().min(7, 'Phone number is required').max(30),
  note: z.string().trim().max(300).optional().default(''),
});

router.get(
  '/teams',
  asyncHandler(async (req, res) => {
    const teams = await Team.find({}).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ teams });
  })
);

router.post(
  '/teams',
  validateBody(createTeamSchema),
  asyncHandler(async (req, res) => {
    const team = await Team.create({ ...req.body, membersCount: 1 });
    res.status(201).json({ team });
  })
);

router.post(
  '/teams/:id/join',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid team id');
    }
    const team = await Team.findById(req.params.id);
    if (!team) {
      throw new ApiError(404, 'Team not found');
    }
    if (team.membersCount >= team.maxMembers) {
      throw new ApiError(400, 'This team is already full');
    }
    team.membersCount += 1;
    await team.save();
    res.json({ team });
  })
);

router.get(
  '/players',
  asyncHandler(async (req, res) => {
    const players = await PlayerPost.find({}).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ players });
  })
);

router.post(
  '/players',
  validateBody(createPlayerSchema),
  asyncHandler(async (req, res) => {
    const player = await PlayerPost.create(req.body);
    res.status(201).json({ player });
  })
);

router.delete(
  '/teams/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid team id');
    }
    const deleted = await Team.findByIdAndDelete(req.params.id).lean();
    if (!deleted) {
      throw new ApiError(404, 'Team not found');
    }
    res.json({ ok: true });
  })
);

router.delete(
  '/players/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid player post id');
    }
    const deleted = await PlayerPost.findByIdAndDelete(req.params.id).lean();
    if (!deleted) {
      throw new ApiError(404, 'Player post not found');
    }
    res.json({ ok: true });
  })
);

module.exports = router;
