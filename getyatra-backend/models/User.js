import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other', ''],
      default: ''
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true
    },
    phoneNumber: {
      type: String,
      trim: true
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: 4
    },
    role: {
      type: String,
      enum: ['customer', 'driver', 'admin'],
      default: 'customer',
      lowercase: true,
      trim: true
    },
    picture: {
      type: String,
      default: ''
    },
    licenceProof: {
      type: String,
      default: ''
    },
    isAvailable: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

userSchema.pre('validate', async function () {
  if (!this.phone && this.phoneNumber) {
    this.phone = this.phoneNumber;
  }
  if (!this.phoneNumber && this.phone) {
    this.phoneNumber = this.phone;
  }
  if (!this.role) {
    this.role = 'customer';
  }
});

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  if (typeof this.password === 'string' && this.password.startsWith('$2')) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

const User = mongoose.model('User', userSchema);
export default User;