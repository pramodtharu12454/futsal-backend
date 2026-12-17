const mongoose = require('mongoose');

const galleryPhotoSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, default: 'Match Day', trim: true, maxlength: 50 },
    imageUrl: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

galleryPhotoSchema.index({ createdAt: -1 });

module.exports = mongoose.models.GalleryPhoto || mongoose.model('GalleryPhoto', galleryPhotoSchema);
