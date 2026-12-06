const mongoose = require('mongoose');

const inboxMessageSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    recipientRole: { type: String, enum: ['customer', 'driver'], required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    otp: { type: String, default: '' },
    rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', default: null },
    isRead: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.model('InboxMessage', inboxMessageSchema);