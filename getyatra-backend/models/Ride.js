import mongoose from 'mongoose';

const rideSchema = new mongoose.Schema(
  {
    pickup: { type: String, required: true, trim: true },
    destination: { type: String, required: true, trim: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    pricingType: { type: String, enum: ['km', 'hourly'], default: 'km' },
    distanceKm: { type: Number, default: null },
    hours: { type: Number, default: null },
    estimatedFare: { type: Number, default: 0 },
    fare: { type: Number, default: 0 },
    otp: { type: String, required: true, trim: true },
    otpVerified: { type: Boolean, default: false },
    status: {
      type: String,
      enum: [
        'Assigned',
        'assigned',
        'accepted',
        'ongoing',
        'started',
        'completed',
        'rejected',
        'cancelled'
      ],
      default: 'Assigned'
    },
    rating: { type: Number, min: 1, max: 5, default: null },
    comment: { type: String, default: '' }
  },
  { timestamps: true }
);

rideSchema.pre('validate', function preValidate(next) {
  if (typeof this.status === 'string' && this.status.trim().toLowerCase() === 'assigned') {
    this.status = 'Assigned';
  }
  if (typeof next === 'function') {
    next();
  }
});

rideSchema.pre('save', function preSave(next) {
  if (typeof this.status === 'string' && this.status.trim().toLowerCase() === 'assigned') {
    this.status = 'Assigned';
  }
  if ((this.fare === undefined || this.fare === null || this.fare === 0) && this.estimatedFare) {
    this.fare = this.estimatedFare;
  }
  if (this.otp !== undefined && this.otp !== null) {
    this.otp = String(this.otp).replace(/\s+/g, '').trim();
  }
  if (typeof next === 'function') {
    next();
  }
});

const Ride = mongoose.models.Ride || mongoose.model('Ride', rideSchema);

export default Ride;