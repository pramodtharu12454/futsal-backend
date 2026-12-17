const mongoose = require('mongoose');

const { isValidDateString } = require('../utils/dates');

const tournamentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    format: { type: String, enum: ['5v5', '7v7'], required: true },
    startDate: {
      type: String,
      required: true,
      validate: {
        validator: isValidDateString,
        message: 'startDate must be in YYYY-MM-DD format',
      },
    },
    endDate: {
      type: String,
      required: true,
      validate: {
        validator: isValidDateString,
        message: 'endDate must be in YYYY-MM-DD format',
      },
    },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'completed'],
      default: 'upcoming',
    },
    description: { type: String, default: '', trim: true },
    venue: { type: String, default: '', trim: true },
    teams: { type: [String], default: [] },
    standings: {
      type: [
        {
          team: { type: String, required: true },
          played: { type: Number, default: 0 },
          won: { type: Number, default: 0 },
          drawn: { type: Number, default: 0 },
          lost: { type: Number, default: 0 },
          goalsFor: { type: Number, default: 0 },
          goalsAgainst: { type: Number, default: 0 },
          points: { type: Number, default: 0 },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

tournamentSchema.index({ status: 1, startDate: 1 });

module.exports =
  mongoose.models.Tournament || mongoose.model('Tournament', tournamentSchema);
