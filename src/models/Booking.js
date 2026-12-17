const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema(
  {
    slotId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AvailabilitySlot',
      required: true,
    },
    pitchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pitch',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    teamName: { type: String, required: true, trim: true },
    contactPhone: { type: String, required: true, trim: true },
    playerName: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'completed', 'cancelled'],
      default: 'confirmed',
    },
    totalAmount: { type: Number, required: true, min: 0 },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

bookingSchema.index(
  { slotId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['pending', 'confirmed', 'completed'] },
    },
  }
);
bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ status: 1, createdAt: -1 });

module.exports =
  mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
