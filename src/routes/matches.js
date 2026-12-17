const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const Match = require('../models/Match');
const Tournament = require('../models/Tournament');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');
const { TIME_REGEX, isValidDateString } = require('../utils/dates');
const { subscribe, broadcast } = require('../utils/realtime');

const router = express.Router();

const objectIdString = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const optionalDate = z
  .string()
  .refine((value) => value === '' || isValidDateString(value), {
    message: 'Date must be in YYYY-MM-DD format',
  })
  .optional()
  .default('');

const optionalTime = z
  .string()
  .refine((value) => value === '' || TIME_REGEX.test(value), {
    message: 'Time must be in HH:mm format',
  })
  .optional()
  .default('');

const createSchema = z
  .object({
    tournamentId: objectIdString.optional(),
    title: z.string().trim().min(2, 'Match title is required'),
    format: z.enum(['5v5', '7v7']),
    teamA: z.string().trim().min(1, 'Team A is required'),
    teamB: z.string().trim().min(1, 'Team B is required'),
    pitchName: z.string().trim().min(1, 'Pitch/venue is required'),
    scheduledDate: optionalDate,
    scheduledTime: optionalTime,
    status: z
      .enum(['scheduled', 'live', 'finished'])
      .optional()
      .default('scheduled'),
    periodOrMinute: z.string().trim().max(60).optional().default('Not started'),
  })
  .refine((data) => data.teamA !== data.teamB, {
    path: ['teamB'],
    message: 'Teams must be different',
  });

const updateSchema = z
  .object({
    scoreA: z.number().int().min(0).optional(),
    scoreB: z.number().int().min(0).optional(),
    periodOrMinute: z.string().trim().max(60).optional(),
    status: z.enum(['scheduled', 'live', 'finished']).optional(),
  })
  .refine(
    (data) =>
      data.scoreA !== undefined ||
      data.scoreB !== undefined ||
      data.periodOrMinute !== undefined ||
      data.status !== undefined,
    { message: 'Provide at least one field to update' }
  );

const shapeMatch = (match) => {
  const source = match.toObject ? match.toObject() : match;
  const tournament = source.tournamentId;
  return {
    id: source._id.toString(),
    tournamentId:
      tournament && typeof tournament === 'object'
        ? tournament._id.toString()
        : source.tournamentId
          ? source.tournamentId.toString()
          : null,
    tournamentTitle:
      tournament && typeof tournament === 'object' ? tournament.title : '',
    title: source.title,
    format: source.format,
    teamA: source.teamA,
    teamB: source.teamB,
    scoreA: source.scoreA,
    scoreB: source.scoreB,
    status: source.status,
    periodOrMinute: source.periodOrMinute,
    pitchName: source.pitchName,
    scheduledDate: source.scheduledDate,
    scheduledTime: source.scheduledTime,
    updatedAt: source.updatedAt,
  };
};

router.get('/stream', (req, res) => {
  subscribe(req, res);
});

router.get(
  '/live',
  asyncHandler(async (req, res) => {
    const filter = { status: 'live' };
    if (req.query.format && ['5v5', '7v7'].includes(req.query.format)) {
      filter.format = String(req.query.format);
    }

    const matches = await Match.find(filter)
      .populate('tournamentId', 'title')
      .sort({ updatedAt: -1 })
      .lean();

    res.json({ matches: matches.map(shapeMatch) });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.status && ['scheduled', 'live', 'finished'].includes(req.query.status)) {
      filter.status = String(req.query.status);
    }
    if (req.query.format && ['5v5', '7v7'].includes(req.query.format)) {
      filter.format = String(req.query.format);
    }
    if (req.query.tournamentId && mongoose.isValidObjectId(String(req.query.tournamentId))) {
      filter.tournamentId = new mongoose.Types.ObjectId(String(req.query.tournamentId));
    }

    const matches = await Match.find(filter)
      .populate('tournamentId', 'title')
      .lean();

    const statusOrder = { live: 0, scheduled: 1, finished: 2 };
    matches.sort(
      (a, b) =>
        (statusOrder[a.status] - statusOrder[b.status]) ||
        String(a.scheduledDate).localeCompare(String(b.scheduledDate)) ||
        String(a.scheduledTime).localeCompare(String(b.scheduledTime)) ||
        new Date(b.updatedAt) - new Date(a.updatedAt)
    );

    const limit = Math.min(Number(req.query.limit) || 100, 200);
    res.json({ matches: matches.slice(0, limit).map(shapeMatch) });
  })
);

router.post(
  '/',
  requireAuth,
  requireAdmin,
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const data = { ...req.body };

    if (data.tournamentId) {
      const tournament = await Tournament.findById(data.tournamentId);
      if (!tournament) {
        throw new ApiError(404, 'Tournament not found');
      }
    } else {
      delete data.tournamentId;
    }

    if (data.status === 'live') {
      data.periodOrMinute = data.periodOrMinute || 'Live';
    }

    const match = await Match.create(data);
    await match.populate('tournamentId', 'title');
    const shaped = shapeMatch(match);

    broadcast({ type: 'match:created', match: shaped });
    res.status(201).json({ message: 'Match created', match: shaped });
  })
);

router.patch(
  '/:id/live',
  requireAuth,
  requireAdmin,
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid match identifier');
    }

    const match = await Match.findById(req.params.id);
    if (!match) {
      throw new ApiError(404, 'Match not found');
    }

    if (req.body.scoreA !== undefined) match.scoreA = req.body.scoreA;
    if (req.body.scoreB !== undefined) match.scoreB = req.body.scoreB;
    if (req.body.periodOrMinute !== undefined) {
      match.periodOrMinute = req.body.periodOrMinute;
    }
    if (req.body.status !== undefined) {
      match.status = req.body.status;
      if (req.body.status === 'live' && req.body.periodOrMinute === undefined) {
        match.periodOrMinute = 'Live';
      }
      if (req.body.status === 'finished' && req.body.periodOrMinute === undefined) {
        match.periodOrMinute = 'Full time';
      }
    }

    await match.save();
    await match.populate('tournamentId', 'title');
    const shaped = shapeMatch(match);

    broadcast({ type: 'match:updated', match: shaped });
    res.json({ message: 'Match updated', match: shaped });
  })
);

module.exports = router;
