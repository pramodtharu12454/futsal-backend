const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const AvailabilitySlot = require('../models/AvailabilitySlot');
const Booking = require('../models/Booking');
const Pitch = require('../models/Pitch');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');
const {
  TIME_REGEX,
  isValidDateString,
  minutesFromTime,
  timeFromMinutes,
  dateKey,
  addDays,
} = require('../utils/dates');

const router = express.Router();

const dateString = z
  .string()
  .refine(isValidDateString, 'Date must be in YYYY-MM-DD format');
const timeString = z
  .string()
  .regex(TIME_REGEX, 'Time must be in HH:mm format');
const objectIdString = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const bulkSchema = z
  .object({
    pitchId: objectIdString,
    dates: z.array(dateString).max(31, 'Maximum 31 dates at a time').optional(),
    fromDate: dateString.optional(),
    toDate: dateString.optional(),
    startTime: timeString,
    endTime: timeString,
    durationMinutes: z
      .number()
      .int()
      .refine((value) => [30, 45, 60, 90, 120].includes(value), {
        message: 'Duration must be 30, 45, 60, 90 or 120 minutes',
      }),
    price: z.number().min(0, 'Price must be zero or greater').optional(),
    status: z.enum(['available', 'blocked']).default('available'),
    blockReason: z
      .string()
      .trim()
      .max(200, 'Reason is too long')
      .optional()
      .default(''),
  })
  .superRefine((data, ctx) => {
    const hasDates = Boolean(data.dates?.length);
    const hasRange = Boolean(data.fromDate && data.toDate);

    if (!hasDates && !hasRange) {
      ctx.addIssue({
        code: 'custom',
        path: ['dates'],
        message: 'Provide dates or fromDate and toDate',
      });
      return;
    }

    if (hasRange && data.toDate < data.fromDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['toDate'],
        message: 'toDate must not be earlier than fromDate',
      });
    }

    if (minutesFromTime(data.endTime) <= minutesFromTime(data.startTime)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'endTime must be after startTime',
      });
    }
  });

const patchSchema = z
  .object({
    status: z.enum(['available', 'blocked']).optional(),
    price: z.number().min(0, 'Price must be zero or greater').optional(),
    blockReason: z
      .string()
      .trim()
      .max(200, 'Reason is too long')
      .optional()
      .default(''),
  })
  .refine((data) => data.status !== undefined || data.price !== undefined, {
    message: 'Provide a status or a price to update',
  });

const pitchProjection = {
  $project: {
    pitchId: 1,
    date: 1,
    startTime: 1,
    endTime: 1,
    price: 1,
    status: 1,
    blockReason: 1,
    createdAt: 1,
    updatedAt: 1,
    pitch: {
      _id: '$pitch._id',
      name: '$pitch.name',
      format: '$pitch.format',
      turfType: '$pitch.turfType',
      description: '$pitch.description',
      lightingNotes: '$pitch.lightingNotes',
      rules: '$pitch.rules',
    },
  },
};

router.get(
  '/manage',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const match = {};
    if (req.query.date) match.date = String(req.query.date);
    if (req.query.status) match.status = String(req.query.status);
    if (req.query.pitchId && mongoose.isValidObjectId(req.query.pitchId)) {
      match.pitchId = new mongoose.Types.ObjectId(String(req.query.pitchId));
    }

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: 'pitches',
          localField: 'pitchId',
          foreignField: '_id',
          as: 'pitch',
        },
      },
      { $unwind: '$pitch' },
    ];

    if (req.query.format && ['5v5', '7v7'].includes(req.query.format)) {
      pipeline.push({ $match: { 'pitch.format': req.query.format } });
    }

    pipeline.push({ $sort: { date: 1, startTime: 1 } }, pitchProjection);

    const slots = await AvailabilitySlot.aggregate(pipeline);
    res.json({ slots });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const today = dateKey(new Date());
    const match = { status: 'available', date: { $gte: today } };

    if (req.query.date) {
      if (!isValidDateString(String(req.query.date))) {
        throw new ApiError(400, 'date must be in YYYY-MM-DD format');
      }
      match.date = String(req.query.date);
    }

    if (
      req.query.pitchId &&
      mongoose.isValidObjectId(String(req.query.pitchId))
    ) {
      match.pitchId = new mongoose.Types.ObjectId(String(req.query.pitchId));
    }

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: 'pitches',
          localField: 'pitchId',
          foreignField: '_id',
          as: 'pitch',
        },
      },
      { $unwind: '$pitch' },
      { $match: { 'pitch.isActive': true } },
    ];

    if (req.query.format && ['5v5', '7v7'].includes(req.query.format)) {
      pipeline.push({ $match: { 'pitch.format': req.query.format } });
    }

    if (match.date === today) {
      const now = new Date();
      const currentTime = timeFromMinutes(
        now.getHours() * 60 + now.getMinutes()
      );
      pipeline.push({ $match: { startTime: { $gte: currentTime } } });
    }

    pipeline.push({ $sort: { date: 1, startTime: 1, price: 1 } }, pitchProjection);

    const slots = await AvailabilitySlot.aggregate(pipeline);
    res.json({ slots });
  })
);

router.post(
  '/bulk',
  requireAuth,
  requireAdmin,
  validateBody(bulkSchema),
  asyncHandler(async (req, res) => {
    const data = req.body;
    const pitch = await Pitch.findById(data.pitchId);
    if (!pitch) {
      throw new ApiError(404, 'Pitch not found');
    }

    let dates = data.dates ? [...new Set(data.dates)].sort() : [];
    if (!dates.length && data.fromDate && data.toDate) {
      let cursor = new Date(`${data.fromDate}T00:00:00`);
      const end = new Date(`${data.toDate}T00:00:00`);
      while (cursor <= end && dates.length < 31) {
        dates.push(dateKey(cursor));
        cursor = addDays(cursor, 1);
      }
    }

    if (!dates.length) {
      throw new ApiError(400, 'No dates found for the selected range');
    }

    const start = minutesFromTime(data.startTime);
    const end = minutesFromTime(data.endTime);
    const operations = [];

    for (const date of dates) {
      for (let minute = start; minute + data.durationMinutes <= end; minute += data.durationMinutes) {
        const startTime = timeFromMinutes(minute);
        const endTime = timeFromMinutes(minute + data.durationMinutes);
        operations.push({
          updateOne: {
            filter: {
              pitchId: pitch._id,
              date,
              startTime,
            },
            update: {
              $setOnInsert: {
                pitchId: pitch._id,
                date,
                startTime,
                endTime,
                price: data.price ?? pitch.pricePerSlot,
                status: data.status,
                blockReason: data.status === 'blocked' ? data.blockReason : '',
                createdByAdminId: req.user._id,
              },
            },
            upsert: true,
          },
        });
      }
    }

    if (!operations.length) {
      throw new ApiError(
        400,
        'No slots can be generated with the selected duration and time range'
      );
    }

    const result = await AvailabilitySlot.bulkWrite(operations, {
      ordered: false,
    });

    res.status(201).json({
      message: 'Slots generated',
      created: result.upsertedCount,
      alreadyExisting: result.matchedCount,
      totalRequested: operations.length,
    });
  })
);

router.patch(
  '/:id',
  requireAuth,
  requireAdmin,
  validateBody(patchSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid slot identifier');
    }

    const slot = await AvailabilitySlot.findById(req.params.id);
    if (!slot) {
      throw new ApiError(404, 'Slot not found');
    }

    const activeBooking = await Booking.findOne({
      slotId: slot._id,
      status: { $in: ['pending', 'confirmed', 'completed'] },
    });
    if (activeBooking) {
      throw new ApiError(
        409,
        'This slot has an active booking and cannot be modified'
      );
    }

    if (req.body.price !== undefined) slot.price = req.body.price;
    if (req.body.status !== undefined) slot.status = req.body.status;
    slot.blockReason =
      slot.status === 'blocked' ? req.body.blockReason || slot.blockReason : '';

    await slot.save();

    const updated = await AvailabilitySlot.findById(slot._id).populate({
      path: 'pitchId',
      select: 'name format turfType',
    });

    res.json({ slot: updated });
  })
);

module.exports = router;
