import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { updateAvailability } from '../controllers/authController.js';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'getyatra_secret_key';

function buildAuthResponse(user) {
  const userId = String(user._id);
  const role = String(user.role || 'customer').toLowerCase().trim();
  const phoneVal = user.phone || user.phoneNumber || user.contactNumber || '';
  const token = jwt.sign(
    {
      id: userId,
      _id: userId,
      email: user.email,
      role
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  return {
    token,
    user: {
      id: userId,
      _id: userId,
      name: user.name || '',
      gender: user.gender || '',
      email: user.email,
      role,
      phone: phoneVal,
      phoneNumber: phoneVal,
      contactNumber: phoneVal,
      picture: user.picture || '',
      licenceProof: user.licenceProof || '',
      isAvailable: Boolean(user.isAvailable)
    }
  };
}

router.post('/register', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const gender = String(req.body?.gender || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phoneVal = String(
      req.body?.phone || req.body?.phoneNumber || req.body?.contactNumber || ''
    ).trim();
    const password = String(req.body?.password || '');

    if (!name || !gender || !email || !phoneVal || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, gender, email, phone number, and password are required.'
      });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.'
      });
    }

    const user = await User.create({
      name,
      gender,
      email,
      phone: phoneVal,
      phoneNumber: phoneVal,
      password,
      role: 'customer',
      isAvailable: false
    });

    const { token, user: safeUser } = buildAuthResponse(user);
    if (req.session) {
      req.session.userId = safeUser.id;
      req.session.role = safeUser.role;
      req.session.user = {
        id: safeUser.id,
        _id: safeUser.id,
        name: safeUser.name,
        email: safeUser.email,
        role: safeUser.role,
        isAvailable: safeUser.isAvailable
      };
    }

    return res.status(201).json({
      success: true,
      message: 'Registration successful.',
      token,
      user: safeUser
    });
  } catch (err) {
    console.error('Register error:', err);
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email or phone number already exists.'
      });
    }
    return res.status(500).json({
      success: false,
      message: err?.message || 'Server error during registration.'
    });
  }
});

router.post('/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const requestedRole = String(req.body?.role || req.body?.loginAs || '').trim().toLowerCase();

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.'
      });
    }

    const query = requestedRole ? { email, role: requestedRole } : { email };
    const user = await User.findOne(query);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email, password, or role selection.'
      });
    }

    let passwordValid = false;
    if (user.password && String(user.password).startsWith('$2')) {
      passwordValid = await bcrypt.compare(password, user.password);
    } else {
      passwordValid = user.password === password;
    }

    if (!passwordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email, password, or role selection.'
      });
    }

    const { token, user: safeUser } = buildAuthResponse(user);
    if (req.session) {
      req.session.userId = safeUser.id;
      req.session.role = safeUser.role;
      req.session.user = {
        id: safeUser.id,
        _id: safeUser.id,
        name: safeUser.name,
        email: safeUser.email,
        role: safeUser.role,
        isAvailable: safeUser.isAvailable
      };
    }

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: safeUser
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error during login.'
    });
  }
});

router.put('/availability/:id', updateAvailability);

export default router;