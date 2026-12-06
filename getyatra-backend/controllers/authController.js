import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

function buildTokenAndUser(user) {
  const token = jwt.sign(
    { userId: user._id, role: user.role },
    process.env.JWT_SECRET || 'fallback_secret_key',
    { expiresIn: '1d' }
  );
  const phoneValue = user.phone || user.phoneNumber || '';
  const userResponse = {
    _id: user._id,
    id: user._id,
    name: user.name,
    gender: user.gender || '',
    email: user.email,
    phone: phoneValue,
    phoneNumber: phoneValue,
    role: user.role,
    picture: user.picture || '',
    licenceProof: user.licenceProof || '',
    isAvailable: Boolean(user.isAvailable)
  };
  return { token, userResponse };
}

export const register = async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const gender = String(req.body?.gender || '').trim();
    const email = String(req.body?.email || '').toLowerCase().trim();
    const phoneValue = String(req.body?.phone || req.body?.phoneNumber || '').trim();
    const password = String(req.body?.password || '');

    if (!name || !gender || !email || !phoneValue || !password) {
      return res.status(400).json({
        message: 'Please provide name, gender, email, phone number, and password.'
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({
        message: 'An account with this email already exists.'
      });
    }

    const user = await User.create({
      name,
      gender,
      email,
      phone: phoneValue,
      phoneNumber: phoneValue,
      password,
      role: 'customer',
      isAvailable: false
    });

    const { token, userResponse } = buildTokenAndUser(user);
    return res.status(201).json({
      token,
      user: userResponse,
      message: 'Registration successful'
    });
  } catch (error) {
    console.error('Register error:', error);
    if (error?.code === 11000) {
      return res.status(409).json({
        message: 'An account with this email already exists.'
      });
    }
    return res.status(500).json({
      message: error?.message || 'Server error during registration. Please try again.'
    });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password, role } = req.body;
    if (!email || !password || !role) {
      return res.status(400).json({ message: 'Please provide email, password, and role.' });
    }

    const user = await User.findOne({
      email: email.toLowerCase().trim(),
      role: role.toLowerCase().trim()
    });
    if (!user) {
      return res.status(401).json({ message: 'Invalid email, password, or role selection.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email, password, or role selection.' });
    }

    const { token, userResponse } = buildTokenAndUser(user);
    return res.status(200).json({
      token,
      user: userResponse,
      message: 'Login successful'
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ message: 'Server error during login. Please try again.' });
  }
};

export const updateAvailability = async (req, res) => {
  try {
    const { id } = req.params;
    const isAvailable = Boolean(req.body?.isAvailable);

    const updatedUser = await User.findByIdAndUpdate(
      id,
      { $set: { isAvailable } },
      { new: true, runValidators: true }
    ).select('-password');

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    return res.status(200).json({
      success: true,
      isAvailable: Boolean(updatedUser.isAvailable),
      user: updatedUser
    });
  } catch (err) {
    console.error('Update availability error:', err);
    return res.status(500).json({
      success: false,
      message: err?.message || 'Failed to update availability.'
    });
  }
};