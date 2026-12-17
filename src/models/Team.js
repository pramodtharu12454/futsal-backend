const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    format: { type: String, enum: ['5v5', '7v7'], default: '5v5' },
    captainName: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    skillLevel: {
      type: String,
      enum: ['Casual', 'Intermediate', 'Competitive'],
      default: 'Intermediate',
    },
    membersCount: { type: Number, default: 1, min: 1 },
    maxMembers: { type: Number, default: 8, min: 2, max: 20 },
    description: { type: String, default: '', trim: true, maxlength: 400 },
  },
  { timestamps: true }
);

teamSchema.index({ createdAt: -1 });

module.exports = mongoose.models.Team || mongoose.model('Team', teamSchema);
