const mongoose = require('mongoose');

const { isValidDateString, TIME_REGEX } = require('../utils/dates');

const availabilitySlotSchema = new mongoose.Schema(
  {
    pitchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pitch',
      required: true,
    },
    date: {
      type: String,
      required: true,
      validate: {
        validator: isValidDateString,
        message: 'date must be in YYYY-MM-DD format',
      },
    },
    startTime: {
      type: String,
      required: true,
      validate: {
        validator: (value) => TIME_REGEX.test(value),
        message: 'startTime must be in HH:mm format',
      },
    },
    endTime: {
      type: String,
      required: true,
      validate: {
        validator: (value) => TIME_REGEX.test(value),
        message: 'endTime must be in HH:mm format',
      },
    },
    price: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['available', 'booked', 'blocked'],
      default: 'available',
    },
    blockReason: { type: String, default: '', trim: true },
    createdByAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

availabilitySlotSchema.index(
  { pitchId: 1, date: 1, startTime: 1 },
  { unique: true }
);
availabilitySlotSchema.index({ date: 1, status: 1, pitchId: 1 });

module.exports =
  mongoose.models.AvailabilitySlot ||
  mongoose.model('AvailabilitySlot', availabilitySlotSchema);
