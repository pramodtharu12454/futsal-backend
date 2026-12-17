const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema(
  {
    tournamentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tournament',
      default: null,
    },
    title: { type: String, required: true, trim: true },
    format: { type: String, enum: ['5v5', '7v7'], required: true },
    teamA: { type: String, required: true, trim: true },
    teamB: { type: String, required: true, trim: true },
    scoreA: { type: Number, default: 0, min: 0 },
    scoreB: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['scheduled', 'live', 'finished'],
      default: 'scheduled',
    },
    periodOrMinute: { type: String, default: 'Not started', trim: true },
    pitchName: { type: String, required: true, trim: true },
    scheduledDate: { type: String, default: '', trim: true },
    scheduledTime: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

matchSchema.index({ status: 1, updatedAt: -1 });
matchSchema.index({ tournamentId: 1, scheduledDate: 1 });

module.exports =
  mongoose.models.Match || mongoose.model('Match', matchSchema);
