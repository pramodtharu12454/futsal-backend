const mongoose = require('mongoose');

const blogPostSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    category: { type: String, default: 'Club News', trim: true, maxlength: 50 },
    summary: { type: String, required: true, trim: true, maxlength: 300 },
    content: { type: String, required: true, trim: true, maxlength: 5000 },
    imageUrl: { type: String, default: '', trim: true },
    authorName: { type: String, default: 'Sajilo Futsal Admin', trim: true },
  },
  { timestamps: true }
);

blogPostSchema.index({ createdAt: -1 });

module.exports = mongoose.models.BlogPost || mongoose.model('BlogPost', blogPostSchema);
