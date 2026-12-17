const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, default: null, select: false },
    googleId: { type: String, default: null },
    resetPasswordToken: { type: String, default: null, select: false },
    resetPasswordExpires: { type: Date, default: null, select: false },
    phone: { type: String, default: '', trim: true },
    avatarUrl: { type: String, default: '', trim: true },
    position: { type: String, default: 'Any', trim: true },
    location: { type: String, default: '', trim: true },
    bio: { type: String, default: '', trim: true, maxlength: 300 },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
