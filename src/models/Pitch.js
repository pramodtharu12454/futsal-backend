const mongoose = require('mongoose');

const pitchSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    format: { type: String, enum: ['5v5', '7v7'], required: true },
    pricePerSlot: { type: Number, required: true, min: 0 },
    turfType: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    lightingNotes: { type: String, default: '', trim: true },
    rules: { type: String, default: '', trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

pitchSchema.index({ format: 1, isActive: 1 });

module.exports = mongoose.models.Pitch || mongoose.model('Pitch', pitchSchema);
