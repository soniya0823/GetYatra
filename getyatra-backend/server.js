import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import helmet from 'helmet';
import User from './models/User.js';
import Ride from './models/Ride.js';
import authRoutes from './routes/authRoutes.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PER_KM_RATE = 20;
const PER_HOUR_RATE = 90;

// ==========================================
// LIVE DRIVER GPS STORE
// ==========================================
const driverLiveLocations = new Map();

// ==========================================
// DRIVER & CUSTOMER INBOX MODELS (Self-contained)
// ==========================================
const inboxMessageSchema = new mongoose.Schema(
  {
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: {
      type: String,
      enum: ['bookings', 'alerts', 'updates'],
      default: 'bookings'
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', default: null },
    isRead: { type: Boolean, default: false }
  },
  { timestamps: true }
);

const customerInboxMessageSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: {
      type: String,
      enum: ['bookings', 'otp', 'alerts', 'updates'],
      default: 'otp'
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    otp: { type: String, default: null },
    rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', default: null },
    isRead: { type: Boolean, default: false }
  },
  { timestamps: true }
);

const InboxMessage =
  mongoose.models.InboxMessage || mongoose.model('InboxMessage', inboxMessageSchema);
const CustomerInboxMessage =
  mongoose.models.CustomerInboxMessage ||
  mongoose.model('CustomerInboxMessage', customerInboxMessageSchema);

// 1. CORS Handling (Must come before routes)
const corsOptions = {
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'user-id'],
  credentials: true
};
app.use(cors(corsOptions));

// 2. HTTP Security Headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'unsafe-none' }
  })
);

// 3. Safe Custom Sanitizer
const sanitizeInput = (req, res, next) => {
  const sanitizeValue = (obj) => {
    if (obj && typeof obj === 'object') {
      for (const key of Object.keys(obj)) {
        if (key.startsWith('$') || key.includes('.')) {
          delete obj[key];
        } else {
          sanitizeValue(obj[key]);
        }
      }
    }
  };
  if (req.body) sanitizeValue(req.body);
  if (req.params) sanitizeValue(req.params);
  if (req.query) sanitizeValue(req.query);
  next();
};
app.use(sanitizeInput);

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
  }
});
app.set('io', io);
app.use(express.json());

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// ==========================================
// FILE ENCRYPTION HELPERS (AES-256-CBC)
// ==========================================
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY
  ? Buffer.from(process.env.ENCRYPTION_KEY, 'hex')
  : crypto.scryptSync(process.env.JWT_SECRET || 'getyatra_secure_salt_key', 'salt', 32);
const IV_LENGTH = 16;

function encryptBuffer(buffer) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return Buffer.concat([iv, encrypted]);
}

function decryptBuffer(encryptedBuffer) {
  const iv = encryptedBuffer.subarray(0, IV_LENGTH);
  const encryptedText = encryptedBuffer.subarray(IV_LENGTH);
  const decipher = crypto.createDecipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
  return Buffer.concat([decipher.update(encryptedText), decipher.final()]);
}

const upload = multer({ storage: multer.memoryStorage() });
const driverUpload = upload.fields([
  { name: 'picture', maxCount: 1 },
  { name: 'licenceProof', maxCount: 1 },
  { name: 'policeVerification', maxCount: 1 }
]);

// CENTRALIZED EMAIL TRANSPORTER CONFIGURATION (Nodemailer)
const SENDER_EMAIL = process.env.EMAIL_USER || 'soniyasonu2308@gmail.com';
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: SENDER_EMAIL,
    pass: process.env.EMAIL_PASS || 'your_gmail_app_password'
  }
});

async function createAndEmitDriverMessage({
  driverId,
  category = 'bookings',
  title,
  message,
  rideId = null
}) {
  try {
    if (!driverId) return null;
    const doc = await InboxMessage.create({
      driverId,
      category,
      title,
      message,
      rideId,
      isRead: false
    });
    const targetId = String(driverId);
    const payload = { targetDriverId: targetId, driverId: targetId, message: doc };
    io.to(targetId).emit('driverInboxMessage', payload);
    io.emit('driverInboxMessage', payload);
    return doc;
  } catch (err) {
    console.error('[INBOX] Failed to create driver message:', err.message);
    return null;
  }
}

async function createAndEmitCustomerMessage({
  customerId,
  category = 'otp',
  title,
  message,
  otp = null,
  rideId = null
}) {
  try {
    if (!customerId) return null;
    const doc = await CustomerInboxMessage.create({
      customerId,
      category,
      title,
      message,
      otp,
      rideId,
      isRead: false
    });
    const targetId = String(customerId);
    const payload = { targetCustomerId: targetId, customerId: targetId, message: doc };
    io.to(targetId).emit('customerInboxMessage', payload);
    io.emit('customerInboxMessage', payload);
    return doc;
  } catch (err) {
    console.error('[CUSTOMER INBOX] Failed to create customer message:', err.message);
    return null;
  }
}

function generateBookingOtp() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

// ==========================================
// LIVE DRIVER RATING AGGREGATION & SOCKET SYNC
// ==========================================
async function recalculateAndEmitDriverRating(driverId) {
  if (!driverId || !mongoose.Types.ObjectId.isValid(String(driverId))) {
    return null;
  }
  const driverObjectId = new mongoose.Types.ObjectId(String(driverId));
  const stats = await Ride.aggregate([
    {
      $match: {
        driver: driverObjectId,
        rating: { $gte: 1, $lte: 5 }
      }
    },
    {
      $group: {
        _id: '$driver',
        avgRating: { $avg: '$rating' },
        ratingCount: { $sum: 1 }
      }
    }
  ]);
  const count = stats.length > 0 ? Number(stats[0].ratingCount) : 0;
  const average =
    stats.length > 0 && count > 0
      ? Number(Number(stats[0].avgRating).toFixed(1))
      : 5.0;
  const updatedDriver = await User.findByIdAndUpdate(
    driverObjectId,
    { rating: average, ratingCount: count },
    { returnDocument: 'after' }
  )
    .select('rating ratingCount')
    .lean();
  const finalRating =
    updatedDriver?.rating !== undefined ? Number(updatedDriver.rating) : average;
  const finalCount =
    updatedDriver?.ratingCount !== undefined ? Number(updatedDriver.ratingCount) : count;
  const ratingPayload = {
    driverId: String(driverObjectId),
    rating: finalRating,
    ratingCount: finalCount
  };
  io.to(String(driverObjectId)).emit('driverRatingUpdated', ratingPayload);
  io.emit('driverRatingUpdated', ratingPayload);
  return ratingPayload;
}

// ==========================================
// SOCKET.IO REAL-TIME EVENTS
// ==========================================
io.on('connection', (socket) => {
  socket.on('registerUser', (userId) => {
    if (userId) {
      socket.join(String(userId).trim());
    }
  });
  socket.on('registerDriver', (driverId) => {
    if (driverId) {
      const room = String(driverId).trim();
      socket.data.driverId = room;
      socket.join(room);
    }
  });
  socket.on('registerCustomer', (customerId) => {
    if (customerId) {
      socket.join(String(customerId).trim());
    }
  });
  socket.on('rideBooked', (payload) => {
    const targetDriverId = String(
      payload?.targetDriverId ||
        payload?.driverId ||
        payload?.ride?.driver?._id ||
        payload?.ride?.driver ||
        ''
    ).trim();
    if (!targetDriverId) return;
    const relayPayload = {
      ...payload,
      targetDriverId,
      driverId: targetDriverId
    };
    io.to(targetDriverId).emit('rideBooked', relayPayload);
    io.to(targetDriverId).emit('newRideRequest', relayPayload);
    io.to(targetDriverId).emit('rideAssigned', relayPayload);
  });
  socket.on('updateDriverLocation', async (payload) => {
    try {
      if (!payload) return;
      const { driverId, lat, lng, customerId } = payload;
      const numLat = Number(lat);
      const numLng = Number(lng);
      if (Number.isNaN(numLat) || Number.isNaN(numLng)) return;
      const coords = {
        driverId: driverId ? String(driverId) : '',
        customerId: customerId ? String(customerId) : '',
        lat: numLat,
        lng: numLng,
        updatedAt: Date.now()
      };
      if (driverId) {
        driverLiveLocations.set(String(driverId), coords);
        if (mongoose.Types.ObjectId.isValid(String(driverId))) {
          await User.findByIdAndUpdate(driverId, {
            location: { lat: numLat, lng: numLng }
          }).catch(() => {});
        }
      }
      if (customerId) {
        io.to(String(customerId)).emit('driverLocationUpdate', coords);
      }
      io.emit('driverLocationUpdate', coords);
    } catch (err) {
      console.error('[SOCKET] updateDriverLocation error:', err.message);
    }
  });
  socket.on('requestDriverLocation', async (payload) => {
    try {
      const drvId = payload?.driverId ? String(payload.driverId) : '';
      const custId = payload?.customerId ? String(payload.customerId) : '';
      if (drvId && driverLiveLocations.has(drvId)) {
        socket.emit('driverLocationUpdate', {
          ...driverLiveLocations.get(drvId),
          customerId: custId
        });
        return;
      }
      if (drvId && mongoose.Types.ObjectId.isValid(drvId)) {
        const drv = await User.findById(drvId).select('location').lean().catch(() => null);
        if (drv?.location?.lat !== undefined && drv?.location?.lng !== undefined) {
          const fallbackCoords = {
            driverId: drvId,
            customerId: custId,
            lat: Number(drv.location.lat),
            lng: Number(drv.location.lng),
            updatedAt: Date.now()
          };
          driverLiveLocations.set(drvId, fallbackCoords);
          socket.emit('driverLocationUpdate', fallbackCoords);
        }
      }
    } catch (err) {
      console.error('[SOCKET] requestDriverLocation error:', err.message);
    }
  });
});

// MOBILE SECURITY MIDDLEWARE
const verifyAdminMobile = async (req, res, next) => {
  try {
    const userId = req.headers['user-id'];
    if (!userId) return res.status(401).json({ message: 'Invalid session credentials.' });
    if (!mongoose.Types.ObjectId.isValid(String(userId))) {
      return res.status(401).json({ message: 'Invalid session credentials.' });
    }
    const user = await User.findById(userId);
    if (!user || String(user.role || '').toLowerCase() !== 'admin') {
      return res.status(403).json({ message: 'Forbidden: Admin privileges required.' });
    }
    req.adminUser = user;
    next();
  } catch (err) {
    res.status(500).json({ message: 'Mobile security validation error: ' + err.message });
  }
};

app.get('/api/test', (req, res) => res.json({ message: 'GetYatra Mobile Backend Operational' }));

// ==========================================
// AUTH ROUTES (/api/auth/register & /api/auth/login)
// ==========================================
app.use('/api/auth', authRoutes);

// ==========================================
// DRIVER LIVE LOCATIONS ENDPOINT
// ==========================================
app.get('/api/drivers/live-locations', (req, res) => {
  const locations = {};
  for (const [drvId, coords] of driverLiveLocations.entries()) {
    locations[drvId] = coords;
  }
  res.json(locations);
});

// ==========================================
// DRIVER INBOX ENDPOINTS
// ==========================================
app.get('/api/driver/inbox/:driverId', async (req, res) => {
  try {
    const { driverId } = req.params;
    const { category } = req.query;
    if (!mongoose.Types.ObjectId.isValid(driverId)) {
      return res.status(400).json({ message: 'Invalid driver ID.' });
    }
    const filter = { driverId };
    if (category && category !== 'all') {
      filter.category = category;
    }
    const messages = await InboxMessage.find(filter).sort({ createdAt: -1 }).lean();
    res.json(messages);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load inbox messages: ' + err.message });
  }
});

app.put('/api/driver/inbox/:messageId/read', async (req, res) => {
  try {
    const { messageId } = req.params;
    const updated = await InboxMessage.findByIdAndUpdate(
      messageId,
      { isRead: true },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(404).json({ message: 'Inbox message not found.' });
    res.json({ success: true, message: updated });
  } catch (err) {
    res.status(500).json({ message: 'Failed to mark message as read: ' + err.message });
  }
});

app.put('/api/driver/inbox/:driverId/read-all', async (req, res) => {
  try {
    const { driverId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(driverId)) {
      return res.status(400).json({ message: 'Invalid driver ID.' });
    }
    await InboxMessage.updateMany({ driverId, isRead: false }, { isRead: true });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Failed to mark all messages as read: ' + err.message });
  }
});

app.post('/api/driver/inbox', async (req, res) => {
  try {
    const { driverId, category, title, message, rideId } = req.body;
    if (!driverId || !title || !message) {
      return res.status(400).json({ message: 'driverId, title, and message are required.' });
    }
    const doc = await createAndEmitDriverMessage({
      driverId,
      category: category || 'bookings',
      title,
      message,
      rideId: rideId || null
    });
    res.json({ success: true, message: doc });
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

app.delete('/api/driver/inbox/:driverId', async (req, res) => {
  try {
    const { driverId } = req.params;
    const { messageIds } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(driverId)) {
      return res.status(400).json({ message: 'Invalid driver ID.' });
    }
    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return res.status(400).json({ message: 'Select at least one message to delete.' });
    }
    const validIds = messageIds.filter((id) => mongoose.Types.ObjectId.isValid(String(id)));
    const result = await InboxMessage.deleteMany({ _id: { $in: validIds }, driverId });
    res.json({ success: true, deletedCount: result.deletedCount });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete driver inbox messages: ' + err.message });
  }
});

app.delete('/api/driver/inbox/message/:messageId', async (req, res) => {
  try {
    const { messageId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(messageId)) {
      return res.status(400).json({ message: 'Invalid message ID.' });
    }
    const deleted = await InboxMessage.findByIdAndDelete(messageId);
    if (!deleted) {
      return res.status(404).json({ message: 'Driver inbox message not found.' });
    }
    res.json({ success: true, deletedId: messageId });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete driver inbox message: ' + err.message });
  }
});

// ==========================================
// CUSTOMER INBOX ENDPOINTS
// ==========================================
app.get('/api/customer/inbox/:customerId', async (req, res) => {
  try {
    const { customerId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return res.status(400).json({ message: 'Invalid customer ID.' });
    }
    const messages = await CustomerInboxMessage.find({ customerId }).sort({ createdAt: -1 }).lean();
    res.json(messages);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load customer inbox messages: ' + err.message });
  }
});

app.put('/api/customer/inbox/:messageId/read', async (req, res) => {
  try {
    const { messageId } = req.params;
    const updated = await CustomerInboxMessage.findByIdAndUpdate(
      messageId,
      { isRead: true },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(404).json({ message: 'Customer inbox message not found.' });
    res.json({ success: true, message: updated });
  } catch (err) {
    res.status(500).json({ message: 'Failed to mark message as read: ' + err.message });
  }
});

app.delete('/api/customer/inbox/:customerId', async (req, res) => {
  try {
    const { customerId } = req.params;
    const { messageIds } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return res.status(400).json({ message: 'Invalid customer ID.' });
    }
    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return res.status(400).json({ message: 'Select at least one message to delete.' });
    }
    const validIds = messageIds.filter((id) => mongoose.Types.ObjectId.isValid(String(id)));
    const result = await CustomerInboxMessage.deleteMany({ _id: { $in: validIds }, customerId });
    res.json({ success: true, deletedCount: result.deletedCount });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete customer inbox messages: ' + err.message });
  }
});

app.delete('/api/customer/inbox/message/:messageId', async (req, res) => {
  try {
    const { messageId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(messageId)) {
      return res.status(400).json({ message: 'Invalid message ID.' });
    }
    const deleted = await CustomerInboxMessage.findByIdAndDelete(messageId);
    if (!deleted) {
      return res.status(404).json({ message: 'Customer inbox message not found.' });
    }
    res.json({ success: true, deletedId: messageId });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete customer inbox message: ' + err.message });
  }
});

// SECURED DOCUMENT VIEW ENDPOINT
app.get('/api/admin/documents/:filename', async (req, res) => {
  try {
    const filename = req.params.filename;
    const filePath = path.join(uploadDir, filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Document not found.' });
    }
    const encryptedData = fs.readFileSync(filePath);
    const decryptedBuffer = decryptBuffer(encryptedData);
    const ext = path.extname(filename).toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext === '.png') contentType = 'image/png';
    else if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
    else if (ext === '.pdf') contentType = 'application/pdf';
    res.setHeader('Content-Type', contentType);
    res.send(decryptedBuffer);
  } catch (err) {
    res.status(500).json({ message: 'Failed to decrypt document: ' + err.message });
  }
});

// PUBLIC ENDPOINT: GET available drivers
app.get('/api/drivers/available', async (req, res) => {
  try {
    const drivers = await User.find({ role: 'driver' }).select('-password').lean();
    const activeRides = await Ride.find({
      status: { $in: ['accepted', 'ongoing', 'started'] }
    }).select('driver');
    const occupiedDriverIds = new Set(activeRides.map((ride) => String(ride.driver)));
    const driversWithStatus = drivers.map((drv) => {
      const isOccupiedByRide = occupiedDriverIds.has(String(drv._id));
      const isExplicitlyAvailable = drv.isAvailable === true;
      const isOffline = !isExplicitlyAvailable;
      return {
        ...drv,
        isAvailable: isExplicitlyAvailable && !isOccupiedByRide,
        isOccupied: isOccupiedByRide || isOffline
      };
    });
    res.json(driversWithStatus);
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

// GET user/driver by ID endpoint for full profile sync
app.get('/api/users/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id || '').trim())) {
      return res.status(400).json({ message: 'Invalid user ID.' });
    }
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

// UPDATE user profile endpoint
app.put('/api/users/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id || '').trim())) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }
    const { name, email, contactNumber, phone } = req.body;
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (contactNumber !== undefined) updateData.contactNumber = contactNumber;
    if (phone !== undefined) updateData.phone = phone;
    const updatedUser = await User.findByIdAndUpdate(req.params.id, updateData, {
      returnDocument: 'after'
    }).select('-password');
    if (!updatedUser) return res.status(404).json({ success: false, message: 'User not found.' });
    res.json({ success: true, user: updatedUser });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

// UPDATE Driver Availability Endpoint
app.put('/api/users/availability/:id', async (req, res) => {
  try {
    const { isAvailable } = req.body;
    const boolAvailable = Boolean(isAvailable);
    const driverId = String(req.params.id || '').trim();
    if (!mongoose.Types.ObjectId.isValid(driverId)) {
      return res.status(400).json({ success: false, message: 'Invalid driver ID.' });
    }
    const updatedUser = await User.findByIdAndUpdate(
      driverId,
      { isAvailable: boolAvailable },
      { returnDocument: 'after' }
    ).select('-password');
    if (!updatedUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    if (boolAvailable) {
      await Ride.updateMany(
        { driver: driverId, status: { $in: ['accepted', 'ongoing', 'started'] } },
        { status: 'completed' }
      );
    }
    io.emit('driverStatusChanged', {
      driverId: String(updatedUser._id),
      isAvailable: Boolean(updatedUser.isAvailable)
    });
    res.json({
      success: true,
      isAvailable: Boolean(updatedUser.isAvailable),
      user: updatedUser
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

// Forgot Password Route
app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim();
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address is required.' });
    }
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'No account found with that email.' });
    }
    const tempPassword = crypto.randomBytes(4).toString('hex');
    user.password = tempPassword;
    await user.save();
    if (process.env.EMAIL_PASS && process.env.EMAIL_PASS !== 'your_gmail_app_password') {
      await transporter.sendMail({
        from: SENDER_EMAIL,
        to: user.email,
        subject: 'GetYatra Temporary Password Reset',
        text: `Your temporary password for GetYatra is: ${tempPassword}`
      });
    }
    res.json({
      success: true,
      message: 'Temporary password generated and sent.',
      tempPassword
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

// Admin Routes
app.get('/api/admin/drivers', verifyAdminMobile, async (req, res) => {
  try {
    const drivers = await User.find({ role: 'driver' }).select('-password');
    res.json(drivers);
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

app.get('/api/admin/rides', verifyAdminMobile, async (req, res) => {
  try {
    const rides = await Ride.find({})
      .populate(
        'driver',
        'name contactNumber email perKmRate perHourRate languages city driverType rating ratingCount'
      )
      .populate('customer', 'name email contactNumber')
      .sort({ createdAt: -1 });
    res.json(rides);
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

app.put('/api/admin/drivers/:id', verifyAdminMobile, driverUpload, async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      contactNumber,
      nationality,
      email,
      experienceYears,
      password,
      perKmRate,
      perHourRate,
      languages,
      city,
      driverType
    } = req.body;
    const updateData = {};
    if (name) updateData.name = name;
    if (contactNumber) updateData.contactNumber = contactNumber;
    if (nationality) updateData.nationality = nationality;
    if (email) updateData.email = email;
    if (experienceYears) updateData.experienceYears = experienceYears;
    if (languages) updateData.languages = languages;
    if (city) updateData.city = city;
    if (driverType) updateData.driverType = driverType;
    if (perKmRate) updateData.perKmRate = Number(perKmRate);
    if (perHourRate) updateData.perHourRate = Number(perHourRate);
    if (password && password.trim() !== '' && password !== '********') {
      updateData.password = password;
    }
    if (req.files) {
      if (req.files.picture && req.files.picture[0]) {
        const file = req.files.picture[0];
        const filename = `${Date.now()}-${file.originalname}`;
        const encryptedBuffer = encryptBuffer(file.buffer);
        fs.writeFileSync(path.join(uploadDir, filename), encryptedBuffer);
        updateData.picture = `/api/admin/documents/${filename}`;
      }
      if (req.files.licenceProof && req.files.licenceProof[0]) {
        const file = req.files.licenceProof[0];
        const filename = `${Date.now()}-${file.originalname}`;
        const encryptedBuffer = encryptBuffer(file.buffer);
        fs.writeFileSync(path.join(uploadDir, filename), encryptedBuffer);
        updateData.licenceProof = `/api/admin/documents/${filename}`;
      }
      if (req.files.policeVerification && req.files.policeVerification[0]) {
        const file = req.files.policeVerification[0];
        const filename = `${Date.now()}-police-${file.originalname}`;
        const encryptedBuffer = encryptBuffer(file.buffer);
        fs.writeFileSync(path.join(uploadDir, filename), encryptedBuffer);
        updateData.policeVerification = `/api/admin/documents/${filename}`;
      }
    }
    const updatedDriver = await User.findByIdAndUpdate(id, updateData, {
      returnDocument: 'after'
    }).select('-password');
    if (!updatedDriver) return res.status(404).json({ message: 'Driver not found.' });
    io.emit('driverStatusChanged');
    res.json({ success: true, message: 'Driver updated successfully!', driver: updatedDriver });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save driver details: ' + err.message });
  }
});

app.delete('/api/admin/drivers/:id', verifyAdminMobile, async (req, res) => {
  try {
    const { id } = req.params;
    const deletedDriver = await User.findByIdAndDelete(id);
    if (!deletedDriver) return res.status(404).json({ message: 'Driver not found.' });
    io.emit('driverStatusChanged');
    res.json({ success: true, message: 'Driver deleted successfully.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

app.post('/api/admin/drivers', verifyAdminMobile, driverUpload, async (req, res) => {
  try {
    const {
      name,
      contactNumber,
      nationality,
      email,
      experienceYears,
      password,
      perKmRate,
      perHourRate,
      languages,
      city,
      driverType
    } = req.body;
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'Driver with this email already exists.' });
    }
    let picturePath = '';
    let licencePath = '';
    let policePath = '';
    if (req.files) {
      if (req.files.picture && req.files.picture[0]) {
        const file = req.files.picture[0];
        const filename = `${Date.now()}-${file.originalname}`;
        const encryptedBuffer = encryptBuffer(file.buffer);
        fs.writeFileSync(path.join(uploadDir, filename), encryptedBuffer);
        picturePath = `/api/admin/documents/${filename}`;
      }
      if (req.files.licenceProof && req.files.licenceProof[0]) {
        const file = req.files.licenceProof[0];
        const filename = `${Date.now()}-${file.originalname}`;
        const encryptedBuffer = encryptBuffer(file.buffer);
        fs.writeFileSync(path.join(uploadDir, filename), encryptedBuffer);
        licencePath = `/api/admin/documents/${filename}`;
      }
      if (req.files.policeVerification && req.files.policeVerification[0]) {
        const file = req.files.policeVerification[0];
        const filename = `${Date.now()}-police-${file.originalname}`;
        const encryptedBuffer = encryptBuffer(file.buffer);
        fs.writeFileSync(path.join(uploadDir, filename), encryptedBuffer);
        policePath = `/api/admin/documents/${filename}`;
      }
    }
    const newDriver = new User({
      name,
      contactNumber,
      nationality,
      email,
      experienceYears,
      password: password || 'default123',
      role: 'driver',
      isAvailable: true,
      perKmRate: perKmRate ? Number(perKmRate) : PER_KM_RATE,
      perHourRate: perHourRate ? Number(perHourRate) : PER_HOUR_RATE,
      languages: languages || 'Kannada, English, Hindi',
      city: city || 'Bangalore',
      driverType: driverType || 'Professional Driver',
      picture: picturePath,
      licenceProof: licencePath,
      policeVerification: policePath
    });
    await newDriver.save();
    io.emit('driverStatusChanged');
    res.json({ success: true, message: 'Driver registered successfully!', driver: newDriver });
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

// Ride Endpoints
app.get('/api/rides/driver/:driverId', async (req, res) => {
  try {
    const { driverId } = req.params;
    const { status } = req.query;
    const query = {};
    if (mongoose.Types.ObjectId.isValid(driverId)) {
      query.$or = [{ driver: driverId }, { driver: new mongoose.Types.ObjectId(driverId) }];
    } else {
      query.driver = driverId;
    }
    if (status) query.status = status;
    const rides = await Ride.find(query)
      .populate('customer', 'name email contactNumber phone')
      .sort({ createdAt: -1 });
    res.json(rides);
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

app.post('/api/rides/book', async (req, res) => {
  try {
    const { pickup, destination, customerId, driverId, pricingType, distanceKm, hours } = req.body;
    if (!driverId) return res.status(400).json({ message: 'Driver ID is required.' });
    const selectedDriver = await User.findOne({ _id: driverId, role: 'driver' });
    if (!selectedDriver) return res.status(404).json({ message: 'Selected driver not found.' });
    const type = pricingType === 'hourly' ? 'hourly' : 'km';
    const kmVal = Math.max(1, Number(distanceKm) || 10);
    const hrVal = Math.max(1, Number(hours) || 1);
    const calculatedFare =
      type === 'hourly' ? Math.round(hrVal * PER_HOUR_RATE) : Math.round(kmVal * PER_KM_RATE);
    const bookingOtp = generateBookingOtp();
    const newRide = new Ride({
      pickup,
      destination,
      status: 'assigned',
      driver: selectedDriver._id,
      customer: customerId || null,
      paymentMethod: 'UPI',
      pricingType: type,
      fare: calculatedFare,
      otp: bookingOtp,
      otpVerified: false
    });
    await newRide.save();
    await newRide.populate([
      {
        path: 'driver',
        select:
          'name contactNumber nationality licenceProof experienceYears email picture perKmRate perHourRate languages city driverType policeVerification isAvailable rating ratingCount'
      },
      {
        path: 'customer',
        select: 'name email contactNumber phone'
      }
    ]);
    const targetDriverId = String(selectedDriver._id);
    if (customerId && mongoose.Types.ObjectId.isValid(String(customerId))) {
      await createAndEmitCustomerMessage({
        customerId,
        category: 'otp',
        title: `Booking OTP: ${bookingOtp}`,
        message: `Share OTP ${bookingOtp} with your driver at pickup (${pickup} → ${destination}).`,
        otp: bookingOtp,
        rideId: newRide._id
      });
    }
    await createAndEmitDriverMessage({
      driverId: selectedDriver._id,
      category: 'bookings',
      title: 'New Ride Assigned',
      message: `Pickup: ${pickup} → Destination: ${destination} (Fare: ₹${calculatedFare}).`,
      rideId: newRide._id
    });
    const ridePayload = {
      ride: newRide,
      targetDriverId,
      driverId: targetDriverId,
      customerId: customerId ? String(customerId) : null,
      customerName: newRide.customer?.name || newRide.customer?.email || 'Customer',
      customerContact:
        newRide.customer?.contactNumber || newRide.customer?.phone || 'Not provided',
      otp: bookingOtp,
      fare: calculatedFare,
      pricingType: type
    };
    io.to(targetDriverId).emit('rideAssigned', ridePayload);
    io.to(targetDriverId).emit('newRideRequest', ridePayload);
    io.to(targetDriverId).emit('rideBooked', ridePayload);
    io.emit('newRideRequest', ridePayload);
    res.status(201).json({
      success: true,
      ride: newRide,
      otp: bookingOtp
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error: ' + err.message });
  }
});

app.post('/api/rides/:id/resend-otp', async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    const otpCode = ride.otp || generateBookingOtp();
    ride.otp = otpCode;
    await ride.save();
    const customerId = req.body?.customerId || ride.customer;
    if (customerId && mongoose.Types.ObjectId.isValid(String(customerId))) {
      await createAndEmitCustomerMessage({
        customerId,
        category: 'otp',
        title: `Pickup OTP: ${otpCode}`,
        message: `Your pickup OTP for ${ride.pickup} → ${ride.destination} is ${otpCode}.`,
        otp: otpCode,
        rideId: ride._id
      });
    }
    res.json({ success: true, otp: otpCode });
  } catch (err) {
    res.status(500).json({ message: 'Failed to resend OTP: ' + err.message });
  }
});

app.post('/api/rides/:id/verify-otp', async (req, res) => {
  try {
    const { otp } = req.body || {};
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    if (!otp || String(otp).trim() !== String(ride.otp || '').trim()) {
      return res.status(400).json({ success: false, message: 'Wrong booking OTP' });
    }
    ride.otpVerified = true;
    ride.status = 'ongoing';
    await ride.save();
    io.emit('rideStarted', { ride });
    res.json({ success: true, ride });
  } catch (err) {
    res.status(500).json({ message: 'Failed to verify OTP: ' + err.message });
  }
});

app.put('/api/rides/:id/status', async (req, res) => {
  try {
    const { status, rating, comment } = req.body || {};
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    let hasRatingUpdate = false;
    if (status) ride.status = status;
    if (rating !== undefined && rating !== null && rating !== '') {
      const numericRating = Number(rating);
      if (Number.isFinite(numericRating) && numericRating >= 1 && numericRating <= 5) {
        ride.rating = numericRating;
        hasRatingUpdate = true;
      }
    }
    if (comment !== undefined) ride.comment = comment;
    await ride.save();
    let driverRatingSummary = null;
    if (hasRatingUpdate && ride.driver) {
      driverRatingSummary = await recalculateAndEmitDriverRating(ride.driver);
    }
    if (status === 'accepted' || status === 'ongoing' || status === 'started') {
      if (ride.driver) {
        await User.findByIdAndUpdate(ride.driver, { isAvailable: false });
        io.emit('driverStatusChanged', {
          driverId: String(ride.driver),
          isAvailable: false
        });
      }
      io.emit('rideUpdate', { ride, driverRating: driverRatingSummary });
    } else if (status === 'completed' || status === 'rejected') {
      if (ride.driver) {
        await User.findByIdAndUpdate(ride.driver, { isAvailable: true });
        io.emit('driverStatusChanged', {
          driverId: String(ride.driver),
          isAvailable: true
        });
      }
      if (status === 'completed') {
        io.emit('rideCompleted', {
          ride,
          driverRating: driverRatingSummary,
          message: 'Successfully reached the destination!'
        });
      }
    } else {
      io.emit('rideUpdate', { ride, driverRating: driverRatingSummary });
    }
    res.json({
      success: true,
      ride,
      ...(driverRatingSummary ? { driverRating: driverRatingSummary } : {})
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update ride status: ' + err.message });
  }
});

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/getyatra';

mongoose
  .connect(MONGO_URI)
  .then(() => {
    server.listen(PORT, () => {
      console.log(`GetYatra backend running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err);
  });