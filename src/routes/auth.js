const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { z } = require('zod');

const User = require('../models/User');
const { signToken, requireAuth, requireAdmin } = require('../middleware/auth');
const { ApiError } = require('../utils/api-error');
const { asyncHandler } = require('../utils/async-handler');
const { validateBody } = require('../utils/validate');

const router = express.Router();

const emailSchema = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .regex(/^\S+@\S+\.\S+$/, 'Email must be valid');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: emailSchema,
  password: z.string().min(6, 'Password must be at least 6 characters'),
  phone: z.string().trim().max(30, 'Phone is too long').optional().default(''),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

const shapeUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  phone: user.phone,
  avatarUrl: user.avatarUrl || '',
  position: user.position || 'Any',
  location: user.location || '',
  bio: user.bio || '',
  role: user.role,
  createdAt: user.createdAt,
});

router.post(
  '/register',
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, phone } = req.body;
    const normalizedEmail = email.toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      throw new ApiError(409, 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      phone,
      role: 'user',
    });

    res.status(201).json({
      token: signToken(user),
      user: shapeUser(user),
    });
  })
);

router.post(
  '/login',
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select(
      '+passwordHash'
    );

    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new ApiError(401, 'Invalid email or password');
    }

    res.json({
      token: signToken(user),
      user: shapeUser(user),
    });
  })
);

router.post(
  '/forgot-password',
  validateBody(z.object({ email: emailSchema })),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email.toLowerCase() });
    if (!user) {
      return res.json({
        message: 'If an account with that email exists, a reset link has been generated.',
      });
    }

    const rawToken = crypto.randomBytes(20).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    res.json({
      message: 'Password reset link generated. It expires in 15 minutes.',
      resetToken: rawToken,
    });
  })
);

router.post(
  '/reset-password',
  validateBody(
    z.object({
      token: z.string().min(1, 'Reset token is required'),
      password: z.string().min(6, 'Password must be at least 6 characters'),
    })
  ),
  asyncHandler(async (req, res) => {
    const hashedToken = crypto.createHash('sha256').update(req.body.token).digest('hex');
    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: new Date() },
    }).select('+resetPasswordToken +resetPasswordExpires');

    if (!user) {
      throw new ApiError(400, 'Reset link is invalid or has expired');
    }

    user.passwordHash = await bcrypt.hash(req.body.password, 12);
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  })
);

router.post(
  '/google',
  validateBody(z.object({ idToken: z.string().min(1, 'Google token is required') })),
  asyncHandler(async (req, res) => {
    const response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(req.body.idToken)}`
    );
    if (!response.ok) {
      throw new ApiError(401, 'Invalid Google sign-in token');
    }

    const payload = await response.json();
    if (!payload.email || payload.email_verified !== 'true') {
      throw new ApiError(401, 'Google account email is not verified');
    }

    const email = payload.email.toLowerCase();
    let user = await User.findOne({ email });

    if (!user) {
      user = await User.create({
        name: payload.name || email.split('@')[0],
        email,
        googleId: payload.sub,
        role: 'user',
      });
    } else if (!user.googleId) {
      user.googleId = payload.sub;
      await user.save();
    }

    res.json({
      token: signToken(user),
      user: shapeUser(user),
    });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: shapeUser(req.user) });
  })
);

router.patch(
  '/me',
  requireAuth,
  validateBody(
    z.object({
      name: z.string().trim().min(2, 'Name is required').max(80),
      phone: z.string().trim().max(30).optional().default(''),
      avatarUrl: z.string().trim().optional().default(''),
      position: z.string().trim().max(40).optional().default('Any'),
      location: z.string().trim().max(80).optional().default(''),
      bio: z.string().trim().max(300).optional().default(''),
    })
  ),
  asyncHandler(async (req, res) => {
    const updated = await User.findByIdAndUpdate(req.user._id, req.body, {
      new: true,
      runValidators: true,
    });
    res.json({ user: shapeUser(updated) });
  })
);

router.get(
  '/users',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const users = await User.find({}).sort({ createdAt: -1 }).lean();
    res.json({ users: users.map(shapeUser) });
  })
);

router.patch(
  '/users/:id/role',
  requireAuth,
  requireAdmin,
  validateBody(z.object({ role: z.enum(['user', 'admin']) })),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user._id.toString()) {
      throw new ApiError(400, 'You cannot change your own role');
    }
    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { role: req.body.role },
      { new: true, runValidators: true }
    );
    if (!updated) {
      throw new ApiError(404, 'User not found');
    }
    res.json({ user: shapeUser(updated) });
  })
);

router.delete(
  '/users/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user._id.toString()) {
      throw new ApiError(400, 'You cannot delete your own account');
    }
    const deleted = await User.findByIdAndDelete(req.params.id);
    if (!deleted) {
      throw new ApiError(404, 'User not found');
    }
    res.json({ ok: true });
  })
);

module.exports = router;
