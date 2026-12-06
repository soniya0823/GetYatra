import express from 'express';
import Ride from '../models/Ride.js';
import User from '../models/User.js';
import InboxMessage from '../models/InboxMessage.js';

const router = express.Router();

function normalizeOtp(value) {
  return String(value ?? '')
    .replace(/\s+/g, '')
    .trim();
}

function getSeededInitialRating(driverDoc) {
  if (!driverDoc) return 4.5;
  if (
    driverDoc.rating !== undefined &&
    driverDoc.rating !== null &&
    !Number.isNaN(Number(driverDoc.rating))
  ) {
    return Number(driverDoc.rating);
  }
  const seedKey = String(driverDoc._id || driverDoc.email || driverDoc.name || 'driver');
  let hash = 0;
  for (let i = 0; i < seedKey.length; i += 1) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) % 100000;
  }
  return Number((4.1 + (hash % 9) * 0.1).toFixed(1));
}

async function applyRatingToDriver(driverDoc, newRatingValue) {
  const numericRating = Number(newRatingValue);
  if (!driverDoc || Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
    return null;
  }

  const prevCount = Number(driverDoc.ratingCount) || 0;
  const baseline = getSeededInitialRating(driverDoc);
  const prevSum =
    driverDoc.ratingSum !== undefined &&
    driverDoc.ratingSum !== null &&
    !Number.isNaN(Number(driverDoc.ratingSum))
      ? Number(driverDoc.ratingSum)
      : prevCount > 0
      ? baseline * prevCount
      : baseline;

  const nextCount = prevCount + 1;
  const nextSum = prevSum + numericRating;
  const updatedAvg = Number((nextSum / nextCount).toFixed(1));

  driverDoc.rating = updatedAvg;
  driverDoc.ratingCount = nextCount;
  driverDoc.ratingSum = nextSum;
  await driverDoc.save();

  return {
    driverId: String(driverDoc._id),
    rating: updatedAvg,
    ratingCount: nextCount
  };
}

router.post('/rides/book', async (req, res) => {
  try {
    const { pickup, destination, customerId, driverId, pricingType, distanceKm, hours } = req.body;

    if (!pickup || !destination || !customerId || !driverId) {
      return res
        .status(400)
        .json({ success: false, message: 'Pickup, destination, customer, and driver are required.' });
    }

    const driver = await User.findById(driverId);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Selected driver not found.' });
    }

    if (driver.rating === undefined || driver.rating === null) {
      driver.rating = getSeededInitialRating(driver);
    }
    driver.isOccupied = true;
    await driver.save();

    const otp = String(Math.floor(1000 + Math.random() * 9000));
    const rate =
      pricingType === 'hourly' ? Number(driver.perHourRate) || 90 : Number(driver.perKmRate) || 20;
    const units =
      pricingType === 'hourly'
        ? Math.max(1, Number(hours) || 1)
        : Math.max(1, Number(distanceKm) || 5);
    const estimatedFare = Math.round(rate * units);

    const newRide = await Ride.create({
      pickup: String(pickup).trim(),
      destination: String(destination).trim(),
      customer: customerId,
      driver: driverId,
      pricingType: pricingType === 'hourly' ? 'hourly' : 'km',
      distanceKm: pricingType === 'hourly' ? null : units,
      hours: pricingType === 'hourly' ? units : null,
      estimatedFare,
      fare: estimatedFare,
      otp,
      otpVerified: false,
      status: 'Assigned'
    });

    const io = req.app.get('io');

    const customerMsg = await InboxMessage.create({
      customerId,
      recipientRole: 'customer',
      title: '🔐 Ride Confirmed — Pickup OTP',
      message: `🚖 Share OTP ${otp} with ${
        driver.name || 'your driver'
      } at pickup 📍 (${newRide.pickup} → ${newRide.destination} 🏁).`,
      otp,
      rideId: newRide._id,
      isRead: false
    });

    const driverMsg = await InboxMessage.create({
      driverId,
      recipientRole: 'driver',
      title: '🚖 New Ride Assigned',
      message: `📍 Pickup: ${newRide.pickup} → 🏁 Destination: ${newRide.destination} (💰 Est. ₹${estimatedFare}).`,
      rideId: newRide._id,
      isRead: false
    });

    const populatedRide = await Ride.findById(newRide._id)
      .populate('driver', 'name email contactNumber perKmRate perHourRate rating ratingCount')
      .populate('customer', 'name email contactNumber');

    if (io) {
      io.to(String(customerId)).emit('customerInboxMessage', {
        targetCustomerId: String(customerId),
        message: customerMsg
      });
      io.to(String(driverId)).emit('driverInboxMessage', {
        targetDriverId: String(driverId),
        message: driverMsg
      });
      io.to(String(driverId)).emit('rideAssigned', {
        ride: populatedRide,
        otp
      });
      io.emit('driverStatusChanged', { driverId: String(driverId), isOccupied: true });
    }

    return res.status(201).json({
      success: true,
      otp,
      fare: estimatedFare,
      ride: populatedRide
    });
  } catch (err) {
    console.error('Book ride error:', err);
    return res.status(500).json({ success: false, message: 'Failed to book ride.' });
  }
});

router.post('/rides/:rideId/verify-otp', async (req, res) => {
  try {
    const submittedOtp = normalizeOtp(req.body?.otp);
    if (!submittedOtp) {
      return res.status(400).json({ success: false, message: 'Wrong booking OTP' });
    }

    const ride = await Ride.findById(req.params.rideId).populate(
      'driver customer',
      'name email contactNumber perKmRate perHourRate rating ratingCount'
    );
    if (!ride) {
      return res.status(404).json({ success: false, message: 'Ride not found.' });
    }

    const storedOtp = normalizeOtp(ride.otp);
    if (!storedOtp || submittedOtp !== storedOtp) {
      return res.status(400).json({ success: false, message: 'Wrong booking OTP' });
    }

    ride.otp = storedOtp;
    ride.status = 'ongoing';
    ride.otpVerified = true;
    await ride.save();

    const updatedRide = await Ride.findById(ride._id).populate(
      'driver customer',
      'name email contactNumber perKmRate perHourRate rating ratingCount'
    );

    const io = req.app.get('io');
    if (io && updatedRide?.customer?._id) {
      io.to(String(updatedRide.customer._id)).emit('rideStarted', { ride: updatedRide });
      io.to(String(updatedRide.customer._id)).emit('rideUpdate', {
        rideStatus: 'ongoing',
        ride: updatedRide,
        driver: updatedRide.driver
      });
    }

    return res.json({ success: true, ride: updatedRide });
  } catch (err) {
    console.error('Verify OTP error:', err);
    return res.status(500).json({ success: false, message: 'Failed to verify OTP.' });
  }
});

router.put('/rides/:rideId/status', async (req, res) => {
  try {
    const { status, otp, rating, comment, driverId } = req.body;
    const ride = await Ride.findById(req.params.rideId).populate('driver customer');
    if (!ride) {
      return res.status(404).json({ success: false, message: 'Ride not found.' });
    }

    if (status === 'ongoing' || status === 'started') {
      const providedOtp = normalizeOtp(otp);
      const expectedOtp = normalizeOtp(ride.otp);
      if (providedOtp && expectedOtp && providedOtp !== expectedOtp) {
        return res.status(400).json({ success: false, message: 'Wrong booking OTP' });
      }
      ride.otpVerified = true;
    }

    if (driverId && !ride.driver) {
      ride.driver = driverId;
    }

    if (status) {
      ride.status = status;
    }

    let ratingPayload = null;
    if (rating !== undefined && rating !== null && rating !== '') {
      const numericRating = Number(rating);
      if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
        return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5.' });
      }
      ride.rating = numericRating;

      const driverDoc =
        ride.driver && ride.driver._id
          ? await User.findById(ride.driver._id)
          : ride.driver
          ? await User.findById(ride.driver)
          : null;

      if (driverDoc) {
        ratingPayload = await applyRatingToDriver(driverDoc, numericRating);
      }
    }

    if (comment !== undefined) {
      ride.comment = String(comment);
    }

    await ride.save();

    if (status === 'completed' && ride.driver?._id) {
      await User.findByIdAndUpdate(ride.driver._id, { isOccupied: false, isAvailable: true });
    }

    const updatedRide = await Ride.findById(ride._id)
      .populate('driver', 'name email contactNumber perKmRate perHourRate rating ratingCount')
      .populate('customer', 'name email contactNumber');

    const io = req.app.get('io');
    if (io) {
      if (ratingPayload) {
        io.emit('driverRatingUpdated', ratingPayload);
      }
      if (updatedRide.customer?._id) {
        if (status === 'ongoing' || status === 'started') {
          io.to(String(updatedRide.customer._id)).emit('rideStarted', { ride: updatedRide });
        }
        if (status === 'completed') {
          io.to(String(updatedRide.customer._id)).emit('rideCompleted', {
            ride: updatedRide,
            driver: updatedRide.driver
          });
          io.emit('driverStatusChanged', {
            driverId: String(updatedRide.driver?._id),
            isOccupied: false
          });
        }
        io.to(String(updatedRide.customer._id)).emit('rideUpdate', {
          rideStatus: updatedRide.status,
          ride: updatedRide,
          driver: updatedRide.driver
        });
      }
    }

    return res.json({
      success: true,
      ride: updatedRide,
      driverRating: ratingPayload
    });
  } catch (err) {
    console.error('Ride status error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update ride status.' });
  }
});

router.post('/rides/:rideId/rate', async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const numericRating = Number(rating);

    if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5.' });
    }

    const ride = await Ride.findById(req.params.rideId);
    if (!ride) {
      return res.status(404).json({ success: false, message: 'Ride not found.' });
    }

    const driverId = ride.driver?._id || ride.driver;
    const driverDoc = await User.findById(driverId);
    if (!driverDoc) {
      return res.status(404).json({ success: false, message: 'Driver not found.' });
    }

    ride.rating = numericRating;
    if (comment !== undefined) {
      ride.comment = String(comment);
    }
    await ride.save();

    const ratingPayload = await applyRatingToDriver(driverDoc, numericRating);

    const io = req.app.get('io');
    if (io && ratingPayload) {
      io.emit('driverRatingUpdated', ratingPayload);
    }

    return res.json({
      success: true,
      ride,
      ...ratingPayload
    });
  } catch (err) {
    console.error('Rate driver error:', err);
    return res.status(500).json({ success: false, message: 'Failed to submit driver rating.' });
  }
});

router.get('/customer/inbox/:customerId', async (req, res) => {
  try {
    const messages = await InboxMessage.find({
      customerId: req.params.customerId,
      recipientRole: 'customer'
    }).sort({ createdAt: -1 });
    return res.json(messages);
  } catch (err) {
    return res.status(500).json({ message: 'Failed to fetch customer inbox.' });
  }
});

router.put('/customer/inbox/:messageId/read', async (req, res) => {
  try {
    const updated = await InboxMessage.findByIdAndUpdate(
      req.params.messageId,
      { isRead: true },
      { new: true }
    );
    return res.json(updated);
  } catch (err) {
    return res.status(500).json({ message: 'Failed to mark message as read.' });
  }
});

export default router;