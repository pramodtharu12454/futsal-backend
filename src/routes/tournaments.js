const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const Match = require('../models/Match');
const Tournament = require('../models/Tournament');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');
const { isValidDateString } = require('../utils/dates');

const router = express.Router();

const dateString = z
  .string()
  .refine(isValidDateString, 'Date must be in YYYY-MM-DD format');

const standingSchema = z.object({
  team: z.string().trim().min(1, 'Team name is required'),
  played: z.number().int().min(0).optional().default(0),
  won: z.number().int().min(0).optional().default(0),
  drawn: z.number().int().min(0).optional().default(0),
  lost: z.number().int().min(0).optional().default(0),
  goalsFor: z.number().int().min(0).optional().default(0),
  goalsAgainst: z.number().int().min(0).optional().default(0),
  points: z.number().int().min(0).optional().default(0),
});

const createSchema = z
  .object({
    title: z.string().trim().min(2, 'Tournament title is required'),
    format: z.enum(['5v5', '7v7']),
    startDate: dateString,
    endDate: dateString,
    status: z.enum(['upcoming', 'live', 'completed']).optional().default('upcoming'),
    description: z
      .string()
      .trim()
      .max(1000, 'Description is too long')
      .optional()
      .default(''),
    venue: z.string().trim().max(150, 'Venue is too long').optional().default(''),
    teams: z.array(z.string().trim().min(1)).max(32, 'Maximum 32 teams').optional().default([]),
    standings: z.array(standingSchema).max(32).optional().default([]),
  })
  .refine((data) => data.endDate >= data.startDate, {
    path: ['endDate'],
    message: 'endDate must not be earlier than startDate',
  });

const updateSchema = z
  .object({
    title: z.string().trim().min(2).optional(),
    format: z.enum(['5v5', '7v7']).optional(),
    startDate: dateString.optional(),
    endDate: dateString.optional(),
    status: z.enum(['upcoming', 'live', 'completed']).optional(),
    description: z.string().trim().max(1000).optional(),
    venue: z.string().trim().max(150).optional(),
    teams: z.array(z.string().trim().min(1)).max(32).optional(),
    standings: z.array(standingSchema).max(32).optional(),
  })
  .refine(
    (data) =>
      !data.startDate || !data.endDate || data.endDate >= data.startDate,
    {
      path: ['endDate'],
      message: 'endDate must not be earlier than startDate',
    }
  );

const shapeTournament = (tournament, fixtures = []) => ({
  id: tournament._id.toString(),
  title: tournament.title,
  format: tournament.format,
  startDate: tournament.startDate,
  endDate: tournament.endDate,
  status: tournament.status,
  description: tournament.description,
  venue: tournament.venue,
  teams: tournament.teams,
  standings: [...tournament.standings].sort(
    (a, b) => b.points - a.points || b.goalsFor - b.goalsFor - (a.goalsAgainst - b.goalsAgainst)
  ),
  fixtures,
  teamsCount: tournament.teams.length,
  createdAt: tournament.createdAt,
});

const getFixtures = async (tournamentId) => {
  const matches = await Match.find({ tournamentId })
    .sort({ scheduledDate: 1, scheduledTime: 1, createdAt: 1 })
    .lean();
  return matches.map((match) => ({
    id: match._id.toString(),
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    scoreA: match.scoreA,
    scoreB: match.scoreB,
    status: match.status,
    periodOrMinute: match.periodOrMinute,
    pitchName: match.pitchName,
    scheduledDate: match.scheduledDate,
    scheduledTime: match.scheduledTime,
    format: match.format,
  }));
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.status && ['upcoming', 'live', 'completed'].includes(req.query.status)) {
      filter.status = String(req.query.status);
    }
    if (req.query.format && ['5v5', '7v7'].includes(req.query.format)) {
      filter.format = String(req.query.format);
    }

    const tournaments = await Tournament.find(filter)
      .sort({ startDate: 1, createdAt: -1 })
      .lean();

    const results = await Promise.all(
      tournaments.map(async (tournament) =>
        shapeTournament(tournament, await getFixtures(tournament._id))
      )
    );

    res.json({ tournaments: results });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid tournament identifier');
    }

    const tournament = await Tournament.findById(req.params.id).lean();
    if (!tournament) {
      throw new ApiError(404, 'Tournament not found');
    }

    res.json({
      tournament: shapeTournament(
        tournament,
        await getFixtures(tournament._id)
      ),
    });
  })
);

router.post(
  '/',
  requireAuth,
  requireAdmin,
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const data = {
      ...req.body,
      teams: [...new Set(req.body.teams)],
    };

    if (!data.standings.length && data.teams.length) {
      data.standings = data.teams.map((team) => ({ team }));
    }

    const tournament = await Tournament.create(data);
    res.status(201).json({
      message: 'Tournament created',
      tournament: shapeTournament(tournament.toObject(), []),
    });
  })
);

router.patch(
  '/:id',
  requireAuth,
  requireAdmin,
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid tournament identifier');
    }

    const tournament = await Tournament.findById(req.params.id);
    if (!tournament) {
      throw new ApiError(404, 'Tournament not found');
    }

    const startDate = req.body.startDate ?? tournament.startDate;
    const endDate = req.body.endDate ?? tournament.endDate;
    if (endDate < startDate) {
      throw new ApiError(400, 'endDate must not be earlier than startDate');
    }

    Object.assign(tournament, req.body);
    if (req.body.teams) tournament.teams = [...new Set(req.body.teams)];
    await tournament.save();

    res.json({
      message: 'Tournament updated',
      tournament: shapeTournament(
        tournament.toObject(),
        await getFixtures(tournament._id)
      ),
    });
  })
);

module.exports = router;
