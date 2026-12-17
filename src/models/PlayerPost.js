const mongoose = require('mongoose');

const playerPostSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    position: {
      type: String,
      enum: ['Goalkeeper', 'Defender', 'Midfielder', 'Forward', 'Any'],
      default: 'Any',
    },
    format: { type: String, enum: ['5v5', '7v7'], default: '5v5' },
    preferredTime: { type: String, default: 'Evening (6 PM - 9 PM)', trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    note: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

playerPostSchema.index({ createdAt: -1 });

module.exports = mongoose.models.PlayerPost || mongoose.model('PlayerPost', playerPostSchema);
