const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const AvailabilitySlot = require('../models/AvailabilitySlot');
const Booking = require('../models/Booking');
const Pitch = require('../models/Pitch');
const config = require('../config');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');
const { isValidDateString, slotStartsAt } = require('../utils/dates');

const router = express.Router();

const objectIdString = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const createBookingSchema = z.object({
  slotId: objectIdString,
  teamName: z.string().trim().min(2, 'Team name must be at least 2 characters'),
  contactPhone: z
    .string()
    .trim()
    .min(6, 'Contact phone must be at least 6 characters')
    .max(30, 'Contact phone is too long'),
  playerName: z
    .string()
    .trim()
    .max(100, 'Player name is too long')
    .optional()
    .default(''),
  notes: z
    .string()
    .trim()
    .max(500, 'Notes are too long')
    .optional()
    .default(''),
});

const populateBooking = (query) =>
  query
    .populate({
      path: 'slotId',
      select: 'date startTime endTime price status pitchId',
    })
    .populate({
      path: 'pitchId',
      select: 'name format turfType',
    })
    .populate({
      path: 'userId',
      select: 'name email phone',
    });

const shapeBooking = (booking) => {
  const slot = booking.slotId;
  const pitch = booking.pitchId;
  const user = booking.userId;
  const hoursUntilStart = slot
    ? (slotStartsAt(slot.date, slot.startTime).getTime() - Date.now()) / 3600000
    : -Infinity;

  return {
    id: booking._id.toString(),
    slotId: slot ? slot._id.toString() : booking.slotId.toString(),
    date: slot?.date || '',
    startTime: slot?.startTime || '',
    endTime: slot?.endTime || '',
    pitchName: pitch?.name || 'Unknown pitch',
    pitchFormat: pitch?.format || '',
    turfType: pitch?.turfType || '',
    teamName: booking.teamName,
    contactPhone: booking.contactPhone,
    playerName: booking.playerName,
    notes: booking.notes,
    status: booking.status,
    totalAmount: booking.totalAmount,
    createdAt: booking.createdAt,
    user:
      user && typeof user === 'object'
        ? {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            phone: user.phone,
          }
        : null,
    canCancel:
      ['pending', 'confirmed'].includes(booking.status) &&
      hoursUntilStart > config.cancellationHours,
    hoursUntilStart,
  };
};

router.post(
  '/',
  requireAuth,
  validateBody(createBookingSchema),
  asyncHandler(async (req, res) => {
    const { slotId, teamName, contactPhone, playerName, notes } = req.body;

    const slot = await AvailabilitySlot.findById(slotId);
    if (!slot) {
      throw new ApiError(404, 'Slot not found');
    }

    const pitch = await Pitch.findById(slot.pitchId);
    if (!pitch || !pitch.isActive) {
      throw new ApiError(409, 'This pitch is not available for booking');
    }

    if (slotStartsAt(slot.date, slot.startTime).getTime() <= Date.now()) {
      throw new ApiError(409, 'This slot has already started');
    }

    const claimedSlot = await AvailabilitySlot.findOneAndUpdate(
      { _id: slot._id, status: 'available' },
      { $set: { status: 'booked', blockReason: '' } },
      { new: true }
    );

    if (!claimedSlot) {
      const current = await AvailabilitySlot.findById(slot._id);
      if (!current) throw new ApiError(404, 'Slot not found');
      throw new ApiError(
        409,
        current.status === 'booked'
          ? 'This slot was just booked by another player'
          : 'This slot is not open for booking'
      );
    }

    let booking;
    try {
      booking = await Booking.create({
        slotId: claimedSlot._id,
        pitchId: claimedSlot.pitchId,
        userId: req.user._id,
        teamName,
        contactPhone,
        playerName,
        notes,
        totalAmount: claimedSlot.price,
        status: 'confirmed',
      });
    } catch (error) {
      await AvailabilitySlot.updateOne(
        { _id: claimedSlot._id, status: 'booked' },
        { $set: { status: 'available' } }
      );
      if (error.code === 11000) {
        throw new ApiError(409, 'This slot was just booked by another player');
      }
      throw error;
    }

    const populated = await populateBooking(Booking.findById(booking._id)).lean();
    res.status(201).json({
      message: 'Booking confirmed',
      booking: shapeBooking(populated),
    });
  })
);

router.get(
  '/my',
  requireAuth,
  asyncHandler(async (req, res) => {
    const bookings = await populateBooking(
      Booking.find({ userId: req.user._id }).sort({ createdAt: -1 })
    ).lean();

    res.json({ bookings: bookings.map(shapeBooking) });
  })
);

router.get(
  '/',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = {};

    if (
      req.query.status &&
      ['pending', 'confirmed', 'completed', 'cancelled'].includes(req.query.status)
    ) {
      filter.status = String(req.query.status);
    }
    if (req.query.pitchId && mongoose.isValidObjectId(String(req.query.pitchId))) {
      filter.pitchId = new mongoose.Types.ObjectId(String(req.query.pitchId));
    }

    const hasDateFilter =
      (req.query.from && isValidDateString(String(req.query.from))) ||
      (req.query.to && isValidDateString(String(req.query.to)));

    if (hasDateFilter) {
      const slotFilter = {};
      if (req.query.from && isValidDateString(String(req.query.from))) {
        slotFilter.date = { $gte: String(req.query.from) };
      }
      if (req.query.to && isValidDateString(String(req.query.to))) {
        slotFilter.date = {
          ...(slotFilter.date || {}),
          $lte: String(req.query.to),
        };
      }
      const slots = await AvailabilitySlot.find(slotFilter).select('_id');
      filter.slotId = { $in: slots.map((slot) => slot._id) };
    }

    const bookings = await populateBooking(
      Booking.find(filter).sort({ createdAt: -1 })
    ).lean();

    res.json({ bookings: bookings.map(shapeBooking) });
  })
);

router.patch(
  '/:id/status',
  requireAuth,
  requireAdmin,
  validateBody(
    z.object({ status: z.enum(['pending', 'confirmed', 'completed']) })
  ),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid booking identifier');
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) throw new ApiError(404, 'Booking not found');
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw new ApiError(409, `A ${booking.status} booking cannot be changed`);
    }

    booking.status = req.body.status;
    await booking.save();

    const populated = await populateBooking(Booking.findById(booking._id)).lean();
    res.json({
      message: `Booking marked ${booking.status}`,
      booking: shapeBooking(populated),
    });
  })
);

router.patch(
  '/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ApiError(400, 'Invalid booking identifier');
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      throw new ApiError(404, 'Booking not found');
    }

    const isOwner = booking.userId.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      throw new ApiError(403, 'You cannot cancel this booking');
    }
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw new ApiError(409, `A ${booking.status} booking cannot be cancelled`);
    }

    const slot = await AvailabilitySlot.findById(booking.slotId);
    if (!isAdmin && slot) {
      const hoursUntilStart =
        (slotStartsAt(slot.date, slot.startTime).getTime() - Date.now()) / 3600000;
      if (hoursUntilStart <= config.cancellationHours) {
        throw new ApiError(
          403,
          `Cancellations must be made at least ${config.cancellationHours} hours before the slot`
        );
      }
    }

    booking.status = 'cancelled';
    booking.cancelledAt = new Date();
    await booking.save();

    if (slot && slot.status === 'booked') {
      slot.status = 'available';
      slot.blockReason = '';
      await slot.save();
    }

    const populated = await populateBooking(Booking.findById(booking._id)).lean();
    res.json({
      message: 'Booking cancelled',
      booking: shapeBooking(populated),
    });
  })
);

module.exports = router;
