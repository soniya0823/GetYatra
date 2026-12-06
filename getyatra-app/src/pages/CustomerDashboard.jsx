import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import API from '../services/api';
import socket from '../services/socket';
import { getDriverDisplayRating, getDriverRatingCount } from '../utils/driverRating';
import logoImg from '../assets/logo.png';
import 'leaflet/dist/leaflet.css';

const THEME = {
  pageBg: 'linear-gradient(180deg, #dff1fc 0%, #eef7fd 45%, #eaf6ec 100%)',
  cardBg: '#ffffff',
  softSurface: '#f8fbff',
  primaryBlue: '#0b78b8',
  skyBlue: '#0284c7',
  brandOrange: '#ea580c',
  brandNavy: '#0f4c75',
  navyText: '#0f2942',
  mutedText: '#475569',
  borderLight: '#cfe2f0',
  borderInput: '#93c5fd',
  accentAmber: '#f59e0b',
  starGold: '#facc15',
  starEmpty: '#cbd5e1',
  amberBg: '#fffbeb',
  amberText: '#d97706',
  primaryGreen: '#16a34a',
  greenBadgeBg: '#dcfce7',
  greenBadgeText: '#15803d',
  dangerRed: '#dc2626',
  dangerBg: '#fef2f2',
  topAccentBar: 'linear-gradient(90deg, #0284c7 0%, #f59e0b 52%, #16a34a 100%)'
};

const RATING_LABELS = {
  1: 'Very Bad',
  2: 'Bad',
  3: 'Average',
  4: 'Good',
  5: 'Very Good / Excellent'
};

function getRatingMeaning(val) {
  const num = Number(val) || 0;
  if (num <= 0) return '';
  if (num <= 1) return RATING_LABELS[1];
  if (num <= 2) return RATING_LABELS[2];
  if (num <= 3) return RATING_LABELS[3];
  if (num <= 4) return RATING_LABELS[4];
  return RATING_LABELS[5];
}

const PER_KM_RATE = 20;
const PER_HOUR_RATE = 90;

const driverPinIcon = new L.DivIcon({
  className: 'gy-driver-pin',
  html: `<div style="background:#0b78b8;color:#fff;border:2px solid #fff;border-radius:999px;padding:3px 8px;font-size:11px;font-weight:800;box-shadow:0 2px 8px rgba(0,0,0,0.25);white-space:nowrap;">🚖 Driver</div>`,
  iconSize: [64, 24],
  iconAnchor: [32, 12]
});

function SolidStarIcon({ fillFraction = 0, size = 56 }) {
  const clamped = Math.max(0, Math.min(1, Number(fillFraction) || 0));
  const fillPercent = Math.round(clamped * 100);
  const uid = `gy-star-${size}-${fillPercent}-${Math.random().toString(36).slice(2, 7)}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      <defs>
        <linearGradient id={uid} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset={`${fillPercent}%`} stopColor={THEME.starGold} />
          <stop offset={`${fillPercent}%`} stopColor={THEME.starEmpty} />
        </linearGradient>
      </defs>
      <path
        d="M12 2.2l2.92 6.08 6.68.92-4.86 4.66 1.18 6.64L12 17.3l-5.92 3.2 1.18-6.64L2.4 9.2l6.68-.92L12 2.2z"
        fill={`url(#${uid})`}
      />
    </svg>
  );
}

function RecenterCustomerMap({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center && Number.isFinite(Number(center.lat)) && Number.isFinite(Number(center.lng))) {
      map.setView([Number(center.lat), Number(center.lng)]);
    }
  }, [center, map]);
  return null;
}

function getDistanceKm(lat1, lng1, lat2, lng2) {
  const a = Number(lat1);
  const b = Number(lng1);
  const c = Number(lat2);
  const d = Number(lng2);
  if ([a, b, c, d].some((v) => Number.isNaN(v))) return 10;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(c - a);
  const dLng = toRad(d - b);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a)) * Math.cos(toRad(c)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.max(1, Number((2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))).toFixed(1)));
}

function computeEstimatedFare(rideObj, fallbackPricingType, fallbackDistanceKm) {
  if (
    rideObj?.fare !== undefined &&
    rideObj?.fare !== null &&
    !Number.isNaN(Number(rideObj.fare))
  ) {
    return Math.round(Number(rideObj.fare));
  }
  const mode = rideObj?.pricingType || fallbackPricingType || 'km';
  if (mode === 'hourly') {
    const hrs = Math.max(1, Number(rideObj?.hours) || 1);
    return Math.round(hrs * PER_HOUR_RATE);
  }
  const km = Math.max(1, Number(rideObj?.distanceKm ?? fallbackDistanceKm) || 10);
  return Math.round(km * PER_KM_RATE);
}

async function geocodePlace(queryText) {
  if (!queryText || !String(queryText).trim()) return null;
  const trimmed = String(queryText).trim();
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (match) {
    return { lat: Number(match[1]), lng: Number(match[2]) };
  }
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(trimmed)}`,
      { headers: { 'Accept-Language': 'en' } }
    );
    const data = await res.json();
    if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
      return { lat: Number(data[0].lat), lng: Number(data[0].lon) };
    }
  } catch {
    // Ignore geocoding lookup errors
  }
  return null;
}

async function reverseGeocodePlace(lat, lng) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`,
      { headers: { 'Accept-Language': 'en' } }
    );
    const data = await res.json();
    if (data?.address) {
      const { road, suburb, neighbourhood, village, town, city, county, state_district } =
        data.address;
      const primary = road || suburb || neighbourhood || village || town || '';
      const area = city || county || state_district || '';
      const formatted = [primary, area].filter(Boolean).join(', ');
      if (formatted) return formatted;
    }
    if (data?.display_name) {
      return String(data.display_name).split(',').slice(0, 3).join(',').trim();
    }
  } catch {
    // Fallback to raw coordinates
  }
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}

function formatInboxTime(dateString) {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function buildCustomerBookingMessages({
  customerName,
  driverObj,
  rideObj,
  otpCode,
  fareAmount,
  pricingMode
}) {
  const custName = customerName || 'Customer';
  const drvName = driverObj?.name || driverObj?.email || 'Driver';
  const drvContact = driverObj?.contactNumber || driverObj?.phone || 'Not provided';
  const rideId = String(rideObj?._id || rideObj?.id || Date.now());
  const cleanOtp = String(otpCode || rideObj?.otp || '1234').trim();
  const modeLabel = pricingMode === 'hourly' ? 'per hour' : 'per km';
  const trackUrl = `${window.location.origin}/track/${rideId}`;
  const nowIso = new Date().toISOString();
  const firstMessage = {
    _id: `msg-1-${rideId}-${cleanOtp}`,
    id: `msg-1-${rideId}-${cleanOtp}`,
    title: '🚖 Ride Request & Arrival Estimate',
    message: `🙋 ${custName} has requested your GetYatra ride 🚖. By taking this ride, you acknowledge that your location 📍 will be shared with them.\n⏱️ Your ride is expected to arrive in 2-5 mins. 🗺️ Click here to track it: ${trackUrl}`,
    trackUrl,
    otp: cleanOtp,
    isRead: false,
    createdAt: nowIso
  };
  const secondMessage = {
    _id: `msg-2-${rideId}-${cleanOtp}`,
    id: `msg-2-${rideId}-${cleanOtp}`,
    title: `👤 ${drvName} — Driver Contact & Ride PIN`,
    message: `🚖 ${drvName} will arrive in 2-5 min ⏱️. For your safety 🛡️,\n\n📞 Contact: ${drvContact}\n🗺️ Track: ${trackUrl}\n🔐 Pin for this ${drvName} will arrive in 1 min.\n\n📞 Contact: ${drvContact}\n🗺️ Track: ${trackUrl}\n🔐 Pin for this ride: ${cleanOtp}`,
    contact: drvContact,
    trackUrl,
    otp: cleanOtp,
    isRead: false,
    createdAt: nowIso
  };
  const thirdMessage = {
    _id: `msg-3-${rideId}-${cleanOtp}`,
    id: `msg-3-${rideId}-${cleanOtp}`,
    title: `🎉 ${drvName} Arriving Now — Trip Summary`,
    message: `🚗 ${drvName} is arriving now ✨. Need help? Contact ${custName} 🙋.\n\n🔐 PIN for this ride: ${cleanOtp}\n\n💰 Estimated trip cost: ₹${fareAmount}. ${custName} selected cash 💵 as your payment mode as(${modeLabel}).\n\n\n🙏 Thank you for booking with GetYatra.\nEnjoy your ride 🚖.`,
    otp: cleanOtp,
    fare: fareAmount,
    pricingType: modeLabel,
    isRead: false,
    createdAt: nowIso
  };
  return [firstMessage, secondMessage, thirdMessage];
}

function DriverProfileCard({ driver, isSelected, onSelect, actionLabel }) {
  const [photoUrl, setPhotoUrl] = useState('');
  const driverId = String(driver._id || driver.id || '');
  const isAvailable = Boolean(driver.isAvailable);
  const displayRating = getDriverDisplayRating(driver);
  const reviewCount = getDriverRatingCount(driver);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    async function loadPhoto() {
      if (!driver?.picture) {
        setPhotoUrl('');
        return;
      }
      const pic = String(driver.picture);
      if (pic.startsWith('http') || pic.startsWith('data:')) {
        setPhotoUrl(pic);
        return;
      }
      try {
        const cleanPath = pic.replace(/^\/api/, '');
        const res = await API.get(cleanPath, { responseType: 'blob' });
        objectUrl = URL.createObjectURL(res.data);
        if (active) setPhotoUrl(objectUrl);
      } catch {
        if (active) setPhotoUrl('');
      }
    }
    loadPhoto();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [driver?.picture]);

  return (
    <div
      onClick={() => onSelect(driverId)}
      style={{
        ...driverCardStyle,
        borderColor: isSelected ? THEME.primaryBlue : THEME.borderLight,
        backgroundColor: isSelected ? '#f0f9ff' : THEME.softSurface,
        boxShadow: isSelected
          ? '0 6px 18px rgba(11, 120, 184, 0.16)'
          : '0 2px 8px rgba(15, 41, 66, 0.04)'
      }}
    >
      <div style={driverCardTopRowStyle}>
        <div style={driverCardIdentityStyle}>
          <div style={driverAvatarBoxStyle}>
            {photoUrl ? (
              <img src={photoUrl} alt={driver.name || 'Driver'} style={driverAvatarImgStyle} />
            ) : (
              <span style={{ fontSize: '1.25rem', fontWeight: '800', color: THEME.primaryBlue }}>
                {(driver.name || 'D').charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '1rem', color: THEME.navyText }}>
                {driver.name || driver.email}
              </strong>
              <span style={verifiedBadgeStyle}>✓ Verified</span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                marginTop: '4px',
                flexWrap: 'wrap'
              }}
            >
              <span style={ratingTextStyle}>
                ★ {displayRating} rating{reviewCount > 0 ? ` (${reviewCount})` : ''}
              </span>
              <span style={{ fontSize: '0.8rem', color: THEME.mutedText }}>
                {driver.driverType || 'Professional Driver'} · {driver.city || 'Bangalore'}
              </span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              ...availabilityPillStyle,
              backgroundColor: isAvailable ? THEME.greenBadgeBg : THEME.dangerBg,
              color: isAvailable ? THEME.greenBadgeText : THEME.dangerRed
            }}
          >
            {isAvailable ? '● Available' : '● Unavailable'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(driverId);
            }}
            style={{
              ...selectDriverBtnStyle,
              backgroundColor: isSelected ? THEME.primaryBlue : '#ffffff',
              color: isSelected ? '#ffffff' : THEME.primaryBlue
            }}
          >
            {actionLabel || (isSelected ? 'Selected' : 'Select Driver')}
          </button>
        </div>
      </div>
      <div style={driverDetailsGridStyle}>
        <div>
          <span style={detailLabelStyle}>Contact:</span>{' '}
          <span>{driver.contactNumber || driver.phone || 'Not provided'}</span>
        </div>
        <div>
          <span style={detailLabelStyle}>Experience:</span>{' '}
          <span>{driver.experienceYears ? `${driver.experienceYears} yrs` : 'Verified'}</span>
        </div>
        <div>
          <span style={detailLabelStyle}>Nationality:</span>{' '}
          <span>{driver.nationality || 'Indian'}</span>
        </div>
      </div>
    </div>
  );
}

export default function CustomerDashboard() {
  const [customer, setCustomer] = useState(() => {
    try {
      const raw = localStorage.getItem('user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [activeTab, setActiveTab] = useState('book');
  const [pickup, setPickup] = useState('');
  const [fetchingPickupLocation, setFetchingPickupLocation] = useState(false);
  const [destination, setDestination] = useState('');
  const [pricingType, setPricingType] = useState('km');
  const [distanceKm, setDistanceKm] = useState('');
  const [drivers, setDrivers] = useState([]);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [activeRide, setActiveRide] = useState(null);
  const [bookingOtp, setBookingOtp] = useState('');
  const [showOtpPopup, setShowOtpPopup] = useState(false);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [completingRide, setCompletingRide] = useState(false);
  const [driverLiveCoords, setDriverLiveCoords] = useState({ lat: 12.9716, lng: 77.5946 });
  const [pickupCoords, setPickupCoords] = useState(null);
  const [destCoords, setDestCoords] = useState(null);
  const [inboxMessages, setInboxMessages] = useState([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [selectedInboxIds, setSelectedInboxIds] = useState([]);
  const [deletingInbox, setDeletingInbox] = useState(false);
  const [inboxNotice, setInboxNotice] = useState('');
  const [openedMessage, setOpenedMessage] = useState(null);
  const inboxClickTimerRef = useRef(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [completedRideSummary, setCompletedRideSummary] = useState(null);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [ratingError, setRatingError] = useState('');
  const [comment, setComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const dismissedCompletedRideIdRef = useRef('');
  const promptedCompletedRideKeysRef = useRef(new Set());
  const navigate = useNavigate();

  const customerId = customer?.id || customer?._id || '';
  const hasBothLocations = Boolean(pickup.trim() && destination.trim());

  useEffect(() => {
    return () => {
      if (inboxClickTimerRef.current) {
        clearTimeout(inboxClickTimerRef.current);
      }
    };
  }, []);

  const syncDriverRatingInState = useCallback((targetDriverId, nextRating, nextCount) => {
    const cleanId = String(targetDriverId || '');
    const numericRating = Number(nextRating);
    if (!cleanId || !Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
      return;
    }
    setDrivers((prev) =>
      prev.map((drv) => {
        if (String(drv._id || drv.id || '') !== cleanId) return drv;
        return {
          ...drv,
          rating: numericRating,
          ...(nextCount !== undefined && !Number.isNaN(Number(nextCount))
            ? { ratingCount: Number(nextCount) }
            : {})
        };
      })
    );
    setActiveRide((prev) => {
      if (!prev?.driver) return prev;
      const rideDriverId = String(prev.driver._id || prev.driver.id || prev.driver);
      if (rideDriverId !== cleanId) return prev;
      return {
        ...prev,
        driver:
          typeof prev.driver === 'object'
            ? {
                ...prev.driver,
                rating: numericRating,
                ...(nextCount !== undefined && !Number.isNaN(Number(nextCount))
                  ? { ratingCount: Number(nextCount) }
                  : {})
              }
            : prev.driver
      };
    });
  }, []);

  const getRideDedupeKey = useCallback((rideObj) => {
    if (!rideObj) return '';
    const directId = String(rideObj._id || rideObj.id || '').trim();
    if (directId) return `id:${directId}`;
    const fallbackSig = `${rideObj.pickup || ''}|${rideObj.destination || ''}|${rideObj.fare ?? ''}`;
    return fallbackSig !== '||' ? `sig:${fallbackSig}` : '';
  }, []);

  const closeRatingModal = useCallback(() => {
    const rideKey = getRideDedupeKey(completedRideSummary);
    if (rideKey) {
      dismissedCompletedRideIdRef.current = rideKey;
      promptedCompletedRideKeysRef.current.add(rideKey);
    }
    setShowRatingModal(false);
    setRatingError('');
    setHoverRating(0);
  }, [completedRideSummary, getRideDedupeKey]);

  const getMsgId = useCallback((msg, idx = 0) => {
    return String(msg?._id || msg?.id || `msg-${idx}`);
  }, []);

  const persistInboxCache = useCallback((uid, messagesList) => {
    if (!uid) return;
    try {
      localStorage.setItem(`gy_inbox_${uid}`, JSON.stringify(messagesList));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const appendBookingMessagesToInbox = useCallback(
    (messagesToAdd, otpValue) => {
      if (!Array.isArray(messagesToAdd) || messagesToAdd.length === 0) return;
      const uid = String(customerId || '');
      if (otpValue) {
        setBookingOtp(String(otpValue).trim());
      }
      setInboxMessages((prev) => {
        const filteredPrev = prev.filter(
          (existing) =>
            !messagesToAdd.some((added) => String(added.id) === String(existing._id || existing.id))
        );
        const updated = [...messagesToAdd, ...filteredPrev];
        if (uid) {
          persistInboxCache(uid, updated);
        }
        return updated;
      });
    },
    [customerId, persistInboxCache]
  );

  const fetchDrivers = useCallback(async () => {
    setLoadingDrivers(true);
    try {
      const res = await API.get('/drivers/available');
      if (Array.isArray(res.data)) {
        setDrivers(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch drivers:', err);
    } finally {
      setLoadingDrivers(false);
    }
  }, []);

  const fetchCustomerInbox = useCallback(
    async (explicitId) => {
      const targetId = explicitId || customerId;
      if (!targetId) return;
      let cachedMessages = [];
      try {
        const saved = localStorage.getItem(`gy_inbox_${targetId}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) cachedMessages = parsed;
        }
      } catch {
        // Ignore malformed local inbox cache
      }
      setLoadingInbox(true);
      try {
        const res = await API.get(`/customer/inbox/${targetId}`);
        const serverList = Array.isArray(res.data) ? res.data : [];
        const merged = [...serverList];
        for (const cached of cachedMessages) {
          const cId = String(cached._id || cached.id || '');
          const cOtp = String(cached.otp || '');
          const duplicate = merged.some(
            (m) =>
              String(m._id || m.id || '') === cId ||
              (cOtp && String(m.otp || '') === cOtp && m.title === cached.title)
          );
          if (!duplicate) merged.push(cached);
        }
        setInboxMessages(merged);
        setSelectedInboxIds((prev) =>
          prev.filter((selId) => merged.some((m, i) => getMsgId(m, i) === selId))
        );
      } catch (err) {
        console.error('Failed to fetch customer inbox:', err);
        if (cachedMessages.length > 0) {
          setInboxMessages(cachedMessages);
          setSelectedInboxIds((prev) =>
            prev.filter((selId) => cachedMessages.some((m, i) => getMsgId(m, i) === selId))
          );
        }
      } finally {
        setLoadingInbox(false);
      }
    },
    [customerId, getMsgId]
  );

  const handleOpenMessageModal = useCallback(
    (msg, idx = 0) => {
      const msgId = getMsgId(msg, idx);
      const uid = String(customerId || '');
      setInboxMessages((prev) => {
        const updated = prev.map((item, i) =>
          getMsgId(item, i) === msgId ? { ...item, isRead: true } : item
        );
        if (uid) {
          persistInboxCache(uid, updated);
        }
        return updated;
      });
      setOpenedMessage({ ...msg, isRead: true });
    },
    [customerId, getMsgId, persistInboxCache]
  );

  const handleDoubleClickInboxMessage = useCallback((e, msgId) => {
    e.stopPropagation();
    setInboxNotice('');
    const idStr = String(msgId);
    setSelectedInboxIds((prev) =>
      prev.includes(idStr) ? prev.filter((item) => item !== idStr) : [...prev, idStr]
    );
  }, []);

  const handleInboxSingleClick = (msg, idx) => {
    if (inboxClickTimerRef.current) {
      clearTimeout(inboxClickTimerRef.current);
    }
    inboxClickTimerRef.current = setTimeout(() => {
      inboxClickTimerRef.current = null;
      handleOpenMessageModal(msg, idx);
    }, 220);
  };

  const handleInboxDoubleClick = (e, msgId) => {
    e.stopPropagation();
    if (inboxClickTimerRef.current) {
      clearTimeout(inboxClickTimerRef.current);
      inboxClickTimerRef.current = null;
    }
    handleDoubleClickInboxMessage(e, msgId);
  };

  const handleDeleteSelectedInboxMessages = async () => {
    if (selectedInboxIds.length === 0 || deletingInbox) return;
    setDeletingInbox(true);
    setInboxNotice('');
    const uid = String(customerId || '');
    const remaining = inboxMessages.filter(
      (msg, idx) => !selectedInboxIds.includes(getMsgId(msg, idx))
    );
    try {
      if (uid) {
        await API.delete(`/customer/inbox/${uid}`, {
          data: { messageIds: selectedInboxIds }
        });
      } else {
        await Promise.all(
          selectedInboxIds.map((id) => API.delete(`/customer/inbox/message/${id}`))
        );
      }
    } catch (err) {
      console.warn('Backend inbox delete failed, applying local removal:', err);
    } finally {
      setInboxMessages(remaining);
      if (uid) {
        persistInboxCache(uid, remaining);
      }
      if (openedMessage && selectedInboxIds.includes(getMsgId(openedMessage, 0))) {
        setOpenedMessage(null);
      }
      setSelectedInboxIds([]);
      setDeletingInbox(false);
      setInboxNotice('Selected messages deleted.');
    }
  };

  const fetchLiveDriverLocations = useCallback(async (drvId) => {
    try {
      const res = await API.get('/drivers/live-locations');
      if (drvId && res.data && res.data[String(drvId)]) {
        const coords = res.data[String(drvId)];
        const lat = Number(coords.lat);
        const lng = Number(coords.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          setDriverLiveCoords({ lat, lng });
        }
      }
    } catch {
      // Ignore live location errors
    }
  }, []);

  useEffect(() => {
    if (!customer || (!customer.id && !customer._id)) {
      navigate('/login', { replace: true });
      return;
    }
    const uid = String(customer.id || customer._id);
    const registerCustomerSocket = () => {
      socket.emit('registerUser', uid);
      socket.emit('registerCustomer', uid);
    };
    registerCustomerSocket();
    fetchDrivers();
    fetchCustomerInbox(uid);

    const handleDriverStatusChanged = () => fetchDrivers();
    const handleDriverLocationUpdate = (coords) => {
      if (!coords) return;
      const lat = Number(coords.lat);
      const lng = Number(coords.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        setDriverLiveCoords({ lat, lng });
      }
    };
    const handleDriverRatingUpdated = (payload) => {
      if (!payload) return;
      syncDriverRatingInState(payload.driverId, payload.rating, payload.ratingCount);
    };
    const handleCustomerInboxMessage = (data) => {
      const targetId = String(data?.targetCustomerId || data?.message?.customerId || '');
      if (data?.message && (!targetId || targetId === uid)) {
        setInboxMessages((prev) => {
          const msgId = String(data.message._id || data.message.id);
          if (prev.some((m) => String(m._id || m.id) === msgId)) return prev;
          const updated = [data.message, ...prev];
          persistInboxCache(uid, updated);
          return updated;
        });
        if (data.message.otp) {
          setBookingOtp(String(data.message.otp));
        }
      }
    };
    const handleRideStarted = (data) => {
      if (data?.ride) setActiveRide(data.ride);
    };
    const handleRideCompleted = (data) => {
      const completedObj = data?.ride || activeRide;
      if (completedObj) {
        const rideKey = getRideDedupeKey(completedObj);
        const alreadyHandled =
          Boolean(rideKey) &&
          (dismissedCompletedRideIdRef.current === rideKey ||
            promptedCompletedRideKeysRef.current.has(rideKey));
        setCompletedRideSummary((prev) => prev || completedObj);
        setActiveRide(null);
        setBookingOtp('');
        setShowOtpPopup(false);
        if (!alreadyHandled) {
          if (rideKey) {
            promptedCompletedRideKeysRef.current.add(rideKey);
          }
          setRating(0);
          setHoverRating(0);
          setRatingError('');
          setShowRatingModal(true);
        }
        fetchDrivers();
        fetchCustomerInbox(uid);
      }
    };

    socket.off('rideCompleted');
    socket.on('connect', registerCustomerSocket);
    socket.on('driverStatusChanged', handleDriverStatusChanged);
    socket.on('driverLocationUpdate', handleDriverLocationUpdate);
    socket.on('driverRatingUpdated', handleDriverRatingUpdated);
    socket.on('customerInboxMessage', handleCustomerInboxMessage);
    socket.on('rideStarted', handleRideStarted);
    socket.on('rideCompleted', handleRideCompleted);

    return () => {
      socket.off('connect', registerCustomerSocket);
      socket.off('driverStatusChanged', handleDriverStatusChanged);
      socket.off('driverLocationUpdate', handleDriverLocationUpdate);
      socket.off('driverRatingUpdated', handleDriverRatingUpdated);
      socket.off('customerInboxMessage', handleCustomerInboxMessage);
      socket.off('rideStarted', handleRideStarted);
      socket.off('rideCompleted', handleRideCompleted);
    };
  }, [
    customer,
    activeRide,
    navigate,
    fetchDrivers,
    fetchCustomerInbox,
    persistInboxCache,
    syncDriverRatingInState,
    getRideDedupeKey
  ]);

  useEffect(() => {
    let active = true;
    const targetPickup = activeRide?.pickup || pickup;
    const targetDest = activeRide?.destination || destination;
    if (targetPickup) {
      geocodePlace(targetPickup).then((coords) => {
        if (active && coords) setPickupCoords(coords);
      });
    }
    if (targetDest) {
      geocodePlace(targetDest).then((coords) => {
        if (active && coords) setDestCoords(coords);
      });
    }
    return () => {
      active = false;
    };
  }, [activeRide, pickup, destination]);

  useEffect(() => {
    const drvId = activeRide?.driver?._id || activeRide?.driver || selectedDriverId;
    if (drvId && customerId) {
      socket.emit('requestDriverLocation', {
        driverId: String(drvId),
        customerId: String(customerId)
      });
      fetchLiveDriverLocations(drvId);
    }
  }, [activeRide, selectedDriverId, customerId, fetchLiveDriverLocations]);

  useEffect(() => {
    if (pickupCoords && destCoords) {
      const dist = getDistanceKm(pickupCoords.lat, pickupCoords.lng, destCoords.lat, destCoords.lng);
      setDistanceKm(String(dist));
    }
  }, [pickupCoords, destCoords]);

  const matchingDrivers = useMemo(() => {
    if (!hasBothLocations) return [];
    const pickupLower = pickup.trim().toLowerCase();
    const filtered = drivers.filter((drv) => {
      const city = String(drv.city || '').trim().toLowerCase();
      if (!city) return true;
      return pickupLower.includes(city) || city.includes(pickupLower);
    });
    return filtered.length > 0 ? filtered : drivers;
  }, [hasBothLocations, pickup, drivers]);

  useEffect(() => {
    if (!hasBothLocations) return;
    const stillInList = matchingDrivers.some(
      (d) => String(d._id || d.id) === String(selectedDriverId)
    );
    if (!stillInList) {
      const firstAvail = matchingDrivers.find((d) => d.isAvailable) || matchingDrivers[0];
      setSelectedDriverId(firstAvail ? String(firstAvail._id || firstAvail.id) : '');
    }
  }, [hasBothLocations, matchingDrivers, selectedDriverId]);

  const handleUseCurrentLocation = () => {
    setBookingError('');
    if (!navigator.geolocation) {
      setBookingError('Geolocation is not supported by your browser.');
      return;
    }
    setFetchingPickupLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude);
        const lng = Number(position.coords.longitude);
        setPickupCoords({ lat, lng });
        const addressText = await reverseGeocodePlace(lat, lng);
        setPickup(addressText);
        setFetchingPickupLocation(false);
      },
      (err) => {
        setBookingError(
          err?.message || 'Unable to fetch your current location. Check location permission.'
        );
        setFetchingPickupLocation(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleBookRide = async (e) => {
    e.preventDefault();
    setBookingError('');
    if (!pickup.trim() || !destination.trim()) {
      setBookingError('Please enter both pickup and destination locations.');
      return;
    }
    if (!selectedDriverId) {
      setBookingError('Please select a driver profile to book.');
      return;
    }
    const computedDistance =
      pickupCoords && destCoords
        ? getDistanceKm(pickupCoords.lat, pickupCoords.lng, destCoords.lat, destCoords.lng)
        : Number(distanceKm) || 10;
    const chosenDriver =
      drivers.find((d) => String(d._id || d.id) === String(selectedDriverId)) || null;
    setBookingLoading(true);
    try {
      const res = await API.post('/rides/book', {
        pickup: pickup.trim(),
        destination: destination.trim(),
        customerId: customerId || null,
        driverId: selectedDriverId,
        pricingType,
        distanceKm: computedDistance
      });
      if (res.data?.success && res.data?.ride) {
        const generatedOtp = String(
          res.data.otp || res.data.ride.otp || Math.floor(1000 + Math.random() * 9000)
        ).trim();
        const serverFare = res.data.ride?.fare ?? res.data?.fare;
        const rideWithFare = {
          ...res.data.ride,
          otp: generatedOtp,
          ...(serverFare !== undefined ? { fare: serverFare } : {})
        };
        const fareAmount = computeEstimatedFare(rideWithFare, pricingType, computedDistance);
        const mergedDriver =
          typeof rideWithFare.driver === 'object' && rideWithFare.driver
            ? { ...chosenDriver, ...rideWithFare.driver }
            : chosenDriver;
        setActiveRide(rideWithFare);
        const confirmationMsgs = buildCustomerBookingMessages({
          customerName: customer?.name || customer?.email || 'Customer',
          driverObj: mergedDriver,
          rideObj: rideWithFare,
          otpCode: generatedOtp,
          fareAmount,
          pricingMode: pricingType
        });
        appendBookingMessagesToInbox(confirmationMsgs, generatedOtp);
        socket.emit('rideBooked', {
          ride: rideWithFare,
          targetDriverId: String(selectedDriverId),
          customerId: customerId || null,
          customerName: customer?.name || customer?.email || 'Customer',
          customerContact: customer?.contactNumber || customer?.phone || 'Not provided',
          driverId: String(selectedDriverId),
          driverName: mergedDriver?.name || 'Driver',
          otp: generatedOtp,
          fare: fareAmount,
          pricingType
        });
        if (generatedOtp) {
          setShowOtpPopup(true);
        }
        await fetchDrivers();
        if (customerId) await fetchCustomerInbox(customerId);
      }
    } catch (err) {
      setBookingError(err.response?.data?.message || 'Failed to book ride.');
    } finally {
      setBookingLoading(false);
    }
  };

  const handleTrackRide = async () => {
    const drvId = activeRide?.driver?._id || activeRide?.driver || selectedDriverId;
    setTrackingLoading(true);
    try {
      if (drvId) {
        socket.emit('requestDriverLocation', {
          driverId: String(drvId),
          customerId: String(customerId || ''),
          rideId: String(activeRide?._id || activeRide?.id || '')
        });
        await fetchLiveDriverLocations(drvId);
      }
      await fetchDrivers();
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleDestinationReached = async () => {
    const rideId = activeRide?._id || activeRide?.id;
    if (!rideId) return;
    setCompletingRide(true);
    try {
      const completedRide = { ...activeRide, status: 'completed' };
      const rideKey = getRideDedupeKey(completedRide);
      if (rideKey) {
        dismissedCompletedRideIdRef.current = '';
        promptedCompletedRideKeysRef.current.add(rideKey);
      }
      const res = await API.put(`/rides/${rideId}/status`, {
        status: 'completed'
      });
      const finalRide = res.data?.ride || completedRide;
      const finalKey = getRideDedupeKey(finalRide);
      if (finalKey) {
        promptedCompletedRideKeysRef.current.add(finalKey);
      }
      setCompletedRideSummary(finalRide);
      setRating(0);
      setHoverRating(0);
      setRatingError('');
      setShowRatingModal(true);
      setActiveRide(null);
      setBookingOtp('');
      setShowOtpPopup(false);
      await fetchDrivers();
      if (customerId) await fetchCustomerInbox(customerId);
    } catch (err) {
      console.error('Failed to mark destination reached:', err);
    } finally {
      setCompletingRide(false);
    }
  };

  const handleStarPointerSelect = (e, starIndex, isHover = false) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 1;
    const isHalf = ratio <= 0.5 && starIndex > 0;
    const value = isHalf ? starIndex - 0.5 : starIndex;
    if (isHover) {
      setHoverRating(value);
    } else {
      setRating(value);
      setRatingError('');
    }
  };

  const handleSubmitRating = async (e) => {
    e.preventDefault();
    if (!rating || Number(rating) < 0.5 || Number(rating) > 5) {
      setRatingError('Please select a star rating from 1 to 5 before submitting.');
      return;
    }
    setRatingError('');
    const rideId = completedRideSummary?._id || completedRideSummary?.id;
    const normalizedBackendRating = Math.max(1, Math.min(5, Math.round(Number(rating))));
    const fallbackDriverId =
      completedRideSummary?.driver?._id ||
      completedRideSummary?.driver?.id ||
      completedRideSummary?.driver ||
      selectedDriverId;
    if (!rideId) {
      if (fallbackDriverId) {
        syncDriverRatingInState(fallbackDriverId, normalizedBackendRating);
      }
      setComment('');
      setRating(0);
      setHoverRating(0);
      setShowRatingModal(false);
      setActiveTab('book');
      return;
    }
    setSubmittingRating(true);
    try {
      const res = await API.put(`/rides/${rideId}/status`, {
        status: 'completed',
        rating: normalizedBackendRating,
        comment: comment.trim()
      });
      const updatedDriverInfo = res.data?.driverRating || res.data?.ride?.driver;
      const targetDriverId =
        updatedDriverInfo?.driverId ||
        updatedDriverInfo?._id ||
        fallbackDriverId;
      const nextRatingVal =
        updatedDriverInfo?.rating !== undefined
          ? updatedDriverInfo.rating
          : normalizedBackendRating;
      if (targetDriverId) {
        syncDriverRatingInState(
          targetDriverId,
          nextRatingVal,
          updatedDriverInfo?.ratingCount
        );
      }
    } catch (err) {
      console.error('Failed to submit rating:', err);
      if (fallbackDriverId) {
        syncDriverRatingInState(fallbackDriverId, normalizedBackendRating);
      }
    } finally {
      const doneKey = getRideDedupeKey(completedRideSummary);
      if (doneKey) {
        dismissedCompletedRideIdRef.current = doneKey;
        promptedCompletedRideKeysRef.current.add(doneKey);
      }
      setSubmittingRating(false);
      setComment('');
      setRating(0);
      setHoverRating(0);
      setShowRatingModal(false);
      setActiveTab('book');
      fetchDrivers();
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    localStorage.removeItem('loggedInRole');
    localStorage.removeItem('userId');
    setCustomer(null);
    navigate('/login', { replace: true });
  };

  if (!customer) return null;

  const unreadCustomerInbox = inboxMessages.filter((m) => !m.isRead).length;
  const routePoints = [
    [driverLiveCoords.lat, driverLiveCoords.lng],
    ...(pickupCoords ? [[pickupCoords.lat, pickupCoords.lng]] : []),
    ...(destCoords ? [[destCoords.lat, destCoords.lng]] : [])
  ];
  const displayStarValue = hoverRating > 0 ? hoverRating : rating;

  return (
    <div style={pageWrapperStyle}>
      <header style={headerStyle}>
        <div style={headerLeftStyle}>
          <div style={brandGroupStyle}>
            <img src={logoImg} alt="GetYatra" style={logoImgStyle} />
            <h2 style={portalTitleStyle}>
              <span style={{ color: THEME.brandOrange }}>Get</span>
              <span style={{ color: THEME.brandNavy }}>Yatra</span>{' '}
              <span style={{ color: THEME.navyText, fontWeight: '700' }}>Customer Portal</span>
            </h2>
          </div>
          <nav style={navGroupStyle}>
            {[
              { id: 'book', label: 'Book Driver' },
              {
                id: 'drivers',
                label: `Drivers (${hasBothLocations ? matchingDrivers.length : drivers.length})`
              },
              {
                id: 'inbox',
                label: `Inbox${unreadCustomerInbox > 0 ? ` (${unreadCustomerInbox})` : ''}`
              },
              { id: 'tracking', label: 'Live Tracking' },
              { id: 'profile', label: 'Profile' }
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id === 'drivers') fetchDrivers();
                    if (tab.id === 'inbox') fetchCustomerInbox();
                    if (tab.id === 'tracking') {
                      fetchLiveDriverLocations(
                        activeRide?.driver?._id || activeRide?.driver || selectedDriverId
                      );
                    }
                  }}
                  style={{
                    ...navBtnStyle,
                    backgroundColor: isActive ? '#0284c7' : '#eef7fd',
                    color: isActive ? '#ffffff' : '#0f2942',
                    borderColor: isActive ? '#0284c7' : '#bae6fd'
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
        <div style={customerBadgeStyle}>
          <span style={onlineDotStyle} />
          <span>{customer?.name || customer?.email || 'Customer'}</span>
        </div>
      </header>

      <main style={mainContainerStyle}>
        {bookingError && <div style={errorBannerStyle}>{bookingError}</div>}

        {activeTab === 'book' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h3 style={sectionTitleStyle}>Book a Verified Driver</h3>
              <p style={sectionSubtitleStyle}>
                Enter your pickup and destination locations to view matching verified driver profiles.
              </p>
              <form onSubmit={handleBookRide} style={{ marginTop: '16px' }}>
                <div style={fieldGroupStyle}>
                  <div style={labelRowStyle}>
                    <label style={labelStyle}>Pickup Location</label>
                    <button
                      type="button"
                      onClick={handleUseCurrentLocation}
                      disabled={fetchingPickupLocation}
                      style={locationBtnStyle}
                    >
                      {fetchingPickupLocation ? 'Fetching Location...' : '📍 Use Current Location'}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. MG Road, Bangalore"
                    value={pickup}
                    onChange={(e) => setPickup(e.target.value)}
                    style={inputStyle}
                    required
                  />
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Destination</label>
                  <input
                    type="text"
                    placeholder="e.g. Kempegowda International Airport"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    style={inputStyle}
                    required
                  />
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Pricing Plan</label>
                  <div style={pricingPlansRowStyle}>
                    <button
                      type="button"
                      onClick={() => setPricingType('km')}
                      style={pricingType === 'km' ? pricingPlanActiveStyle : pricingPlanCardStyle}
                    >
                      <div>
                        <div style={planTitleStyle}>Per KM</div>
                        <div style={planDescStyle}>Calculated from route distance</div>
                      </div>
                      <span style={planRateBadgeStyle}>KM Plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPricingType('hourly')}
                      style={pricingType === 'hourly' ? pricingPlanActiveStyle : pricingPlanCardStyle}
                    >
                      <div>
                        <div style={planTitleStyle}>Per Hour</div>
                        <div style={planDescStyle}>Calculated from route &amp; hours</div>
                      </div>
                      <span style={planRateBadgeStyle}>Hourly Plan</span>
                    </button>
                  </div>
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>
                    {pricingType === 'km'
                      ? 'Route Distance (From Pickup & Destination)'
                      : 'Hourly Trip Details (From Pickup & Destination)'}
                  </label>
                  <div style={calculatedInfoBoxStyle}>
                    <span>
                      {pickupCoords && destCoords
                        ? `Route distance: ${distanceKm} km`
                        : hasBothLocations
                        ? 'Calculating route details...'
                        : 'Enter pickup and destination to calculate route'}
                    </span>
                    <span style={{ fontSize: '0.8rem', color: THEME.mutedText }}>
                      Server-calculated
                    </span>
                  </div>
                </div>
                {hasBothLocations && (
                  <div style={fieldGroupStyle}>
                    <div style={labelRowStyle}>
                      <label style={labelStyle}>
                        Matching Driver Profiles ({matchingDrivers.length})
                      </label>
                      <span style={{ fontSize: '0.78rem', color: THEME.mutedText }}>
                        {pickup.trim()} → {destination.trim()}
                      </span>
                    </div>
                    {loadingDrivers ? (
                      <p style={mutedTextStyle}>Loading driver profiles...</p>
                    ) : matchingDrivers.length === 0 ? (
                      <div style={emptyDriversBoxStyle}>
                        No driver profiles found right now. Please try another location.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {matchingDrivers.map((drv) => {
                          const dId = String(drv._id || drv.id);
                          return (
                            <DriverProfileCard
                              key={dId}
                              driver={drv}
                              isSelected={String(selectedDriverId) === dId}
                              onSelect={(id) => setSelectedDriverId(id)}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={bookingLoading || !hasBothLocations || !selectedDriverId}
                  style={{
                    ...primaryBookBtnStyle,
                    opacity: bookingLoading || !hasBothLocations || !selectedDriverId ? 0.65 : 1
                  }}
                >
                  {bookingLoading ? 'Booking Driver...' : 'Confirm Booking'}
                </button>
              </form>
            </div>
          </section>
        )}

        {activeTab === 'drivers' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h3 style={sectionTitleStyle}>Verified Drivers</h3>
              <p style={sectionSubtitleStyle}>
                Browse driver profiles, availability, ratings, and experience. Select one to book.
              </p>
              {loadingDrivers ? (
                <p style={mutedTextStyle}>Loading driver profiles...</p>
              ) : drivers.length === 0 ? (
                <div style={{ ...emptyDriversBoxStyle, marginTop: '14px' }}>
                  No drivers available right now.
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    marginTop: '14px'
                  }}
                >
                  {drivers.map((drv) => {
                    const dId = String(drv._id || drv.id);
                    return (
                      <DriverProfileCard
                        key={dId}
                        driver={drv}
                        isSelected={String(selectedDriverId) === dId}
                        actionLabel="Book Driver"
                        onSelect={(id) => {
                          setSelectedDriverId(id);
                          setActiveTab('book');
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'inbox' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={inboxTopRowStyle}>
                <div>
                  <h3 style={sectionTitleStyle}>Customer Inbox &amp; Pickup OTPs</h3>
                  <p style={inboxHintStyle}>
                    Single click a message to open it in a window. Double-click to select or deselect
                    for deletion.
                  </p>
                </div>
                {selectedInboxIds.length > 0 && (
                  <div style={inboxTopActionsStyle}>
                    <span style={selectedCountBadgeStyle}>
                      {selectedInboxIds.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={handleDeleteSelectedInboxMessages}
                      disabled={deletingInbox}
                      style={deleteSelectedBtnStyle}
                    >
                      {deletingInbox
                        ? 'Deleting...'
                        : `Delete Selected (${selectedInboxIds.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedInboxIds([])}
                      disabled={deletingInbox}
                      style={clearSelectionBtnStyle}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              {inboxNotice && <div style={inboxNoticeBannerStyle}>{inboxNotice}</div>}
              {loadingInbox ? (
                <p style={mutedTextStyle}>Loading messages...</p>
              ) : inboxMessages.length === 0 ? (
                <p style={mutedTextStyle}>No inbox messages yet. Your booking OTP will appear here.</p>
              ) : (
                <div style={inboxListStyle}>
                  {inboxMessages.map((msg, idx) => {
                    const msgId = getMsgId(msg, idx);
                    const isSelected = selectedInboxIds.includes(msgId);
                    return (
                      <div
                        key={msgId}
                        onClick={() => handleInboxSingleClick(msg, idx)}
                        onDoubleClick={(e) => handleInboxDoubleClick(e, msgId)}
                        title="Single click to view message • Double-click to select or deselect"
                        style={{
                          ...inboxCardStyle,
                          backgroundColor: isSelected
                            ? THEME.dangerBg
                            : msg.isRead
                            ? '#ffffff'
                            : THEME.softSurface,
                          borderColor: isSelected
                            ? '#ef4444'
                            : msg.isRead
                            ? THEME.borderLight
                            : THEME.borderInput,
                          boxShadow: isSelected
                            ? '0 0 0 2px rgba(239, 68, 68, 0.2)'
                            : 'none'
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px'
                          }}
                        >
                          <strong
                            style={{
                              color: THEME.navyText,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '8px'
                            }}
                          >
                            {isSelected && <span style={selectedCheckCircleStyle}>✓</span>}
                            <span>{msg.title}</span>
                          </strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.78rem', color: THEME.mutedText }}>
                              {formatInboxTime(msg.createdAt)}
                            </span>
                            {!msg.isRead && <span style={unreadDotStyle} title="Unread" />}
                          </div>
                        </div>
                        <p style={messagePreviewStyle}>{msg.message}</p>
                        {msg.otp && <div style={otpChipStyle}>Pickup OTP: {msg.otp}</div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'tracking' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}
              >
                <div>
                  <h3 style={sectionTitleStyle}>Live Driver Tracking</h3>
                  <p style={sectionSubtitleStyle}>
                    {activeRide
                      ? `${activeRide.pickup} → ${activeRide.destination} (${activeRide.status})`
                      : 'Track live driver position on the map.'}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleTrackRide}
                    disabled={trackingLoading}
                    style={trackBtnStyle}
                  >
                    {trackingLoading ? 'Tracking...' : 'Track'}
                  </button>
                  {activeRide && (
                    <button
                      type="button"
                      onClick={handleDestinationReached}
                      disabled={completingRide}
                      style={destinationReachedBtnStyle}
                    >
                      {completingRide ? 'Completing...' : 'Destination Reached'}
                    </button>
                  )}
                </div>
              </div>
              <div style={mapBoxStyle}>
                <MapContainer
                  center={[driverLiveCoords.lat, driverLiveCoords.lng]}
                  zoom={13}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap contributors"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <RecenterCustomerMap center={driverLiveCoords} />
                  <Marker
                    position={[driverLiveCoords.lat, driverLiveCoords.lng]}
                    icon={driverPinIcon}
                  >
                    <Popup>Driver Live Location</Popup>
                  </Marker>
                  {pickupCoords && (
                    <Marker position={[pickupCoords.lat, pickupCoords.lng]}>
                      <Popup>Pickup: {activeRide?.pickup || pickup}</Popup>
                    </Marker>
                  )}
                  {destCoords && (
                    <Marker position={[destCoords.lat, destCoords.lng]}>
                      <Popup>Destination: {activeRide?.destination || destination}</Popup>
                    </Marker>
                  )}
                  {routePoints.length > 1 && <Polyline positions={routePoints} color="#0284c7" />}
                </MapContainer>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'profile' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h3 style={sectionTitleStyle}>Customer Profile</h3>
              <div style={profileCardStyle}>
                <p style={profileLineStyle}>
                  <strong>Name:</strong> {customer?.name || 'Customer'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Email:</strong> {customer?.email || 'N/A'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Contact:</strong> {customer?.contactNumber || customer?.phone || 'N/A'}
                </p>
              </div>
              <button type="button" onClick={handleLogout} style={logoutBtnStyle}>
                Logout
              </button>
            </div>
          </section>
        )}
      </main>

      {openedMessage && (
        <div style={modalBackdropStyle} onClick={() => setOpenedMessage(null)}>
          <div style={messageReaderModalStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={readerHeaderStyle}>
                <div>
                  <h3 style={sectionTitleStyle}>{openedMessage.title || 'Received Message'}</h3>
                  <div style={{ fontSize: '0.8rem', color: THEME.mutedText, marginTop: '4px' }}>
                    {formatInboxTime(openedMessage.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenedMessage(null)}
                  style={closeModalBtnStyle}
                >
                  ✕
                </button>
              </div>
              <div style={readerContentBoxStyle}>{openedMessage.message}</div>
              {openedMessage.otp && (
                <div style={{ marginTop: '14px' }}>
                  <span style={otpChipStyle}>Pickup OTP: {openedMessage.otp}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '18px' }}>
                <button
                  type="button"
                  onClick={() => setOpenedMessage(null)}
                  style={primaryBookBtnStyle}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showOtpPopup && bookingOtp && (
        <div style={modalBackdropStyle}>
          <div style={modalCardStyle}>
            <div style={cardTopBarStyle} />
            <div style={{ ...cardBodyStyle, textAlign: 'center' }}>
              <h3 style={sectionTitleStyle}>Booking Confirmed — Pickup OTP</h3>
              <p style={sectionSubtitleStyle}>
                Share this OTP with your driver to start the ride. Saved to your Inbox.
              </p>
              <div style={otpBlocksRowStyle}>
                {String(bookingOtp)
                  .split('')
                  .map((digit, idx) => (
                    <div key={`${digit}-${idx}`} style={otpDigitBlockStyle}>
                      {digit}
                    </div>
                  ))}
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowOtpPopup(false);
                    setActiveTab('inbox');
                  }}
                  style={trackBtnStyle}
                >
                  View in Inbox
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowOtpPopup(false);
                    setActiveTab('tracking');
                  }}
                  style={primaryBookBtnStyle}
                >
                  Continue to Tracking
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showRatingModal && (
        <div style={modalBackdropStyle} onClick={closeRatingModal}>
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={congratsBannerStyle}>
                <strong style={{ fontSize: '1.05rem', color: THEME.greenBadgeText }}>
                  🎉 Congratulations! Destination Reached
                </strong>
                <p style={{ margin: '6px 0 0 0', fontSize: '0.9rem', color: THEME.navyText }}>
                  Total Fare: <strong>₹{completedRideSummary?.fare ?? 0}</strong>
                </p>
              </div>
              <div style={{ ...readerHeaderStyle, marginTop: '14px', marginBottom: '4px' }}>
                <div>
                  <h3 style={sectionTitleStyle}>
                    Rate Your Driver &amp; Leave a Review
                  </h3>
                  <p style={sectionSubtitleStyle}>
                    Select a star rating: 1 = Very Bad, 2 = Bad, 3 = Average, 4 = Good, 5 = Very Good / Excellent.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close review window"
                  onClick={closeRatingModal}
                  style={closeModalBtnStyle}
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleSubmitRating} style={{ marginTop: '14px' }}>
                <label style={labelStyle}>Select Rating</label>
                <div style={starSelectorWrapperStyle}>
                  <div style={starPillRowWrapperStyle}>
                    <div
                      style={starPillContainerStyle}
                      role="radiogroup"
                      aria-label="Rate your driver out of 5 stars"
                      onMouseLeave={() => setHoverRating(0)}
                    >
                      {[1, 2, 3, 4, 5].map((starIndex) => {
                        const fillFraction = Math.max(
                          0,
                          Math.min(1, displayStarValue - (starIndex - 1))
                        );
                        return (
                          <button
                            key={starIndex}
                            type="button"
                            onClick={(e) => handleStarPointerSelect(e, starIndex, false)}
                            onMouseMove={(e) => handleStarPointerSelect(e, starIndex, true)}
                            aria-label={`${starIndex} star${starIndex > 1 ? 's' : ''}`}
                            style={solidStarBtnStyle}
                          >
                            <SolidStarIcon fillFraction={fillFraction} size={56} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div style={starSelectionLabelStyle}>
                    {displayStarValue > 0 ? (
                      <>
                        <span style={selectedStarCountPillStyle}>
                          {displayStarValue} / 5 {displayStarValue === 1 ? 'Star' : 'Stars'}
                        </span>
                        <span style={ratingMeaningTextStyle}>
                          {getRatingMeaning(displayStarValue)}
                        </span>
                      </>
                    ) : (
                      <span style={{ color: THEME.mutedText, fontSize: '0.84rem' }}>
                        Click a star to fill your rating
                      </span>
                    )}
                  </div>
                  <div style={ratingScaleLegendStyle}>
                    <span>1 = Very Bad</span>
                    <span>2 = Bad</span>
                    <span>3 = Average</span>
                    <span>4 = Good</span>
                    <span>5 = Very Good / Excellent</span>
                  </div>
                </div>
                {ratingError && <div style={ratingErrorTextStyle}>{ratingError}</div>}
                <label style={{ ...labelStyle, marginTop: '12px' }}>Review</label>
                <textarea
                  rows={3}
                  placeholder="Write your review about the trip and driver..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  style={{ ...inputStyle, marginBottom: '14px', resize: 'vertical' }}
                />
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={closeRatingModal}
                    style={clearSelectionBtnStyle}
                  >
                    Close
                  </button>
                  <button type="submit" disabled={submittingRating} style={primaryBookBtnStyle}>
                    {submittingRating ? 'Submitting...' : 'Submit Rating & Review'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const pageWrapperStyle = {
  minHeight: '100vh',
  background: THEME.pageBg,
  fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
};
const headerStyle = {
  backgroundColor: '#ffffff',
  borderBottom: '2px solid #0284c7',
  padding: '12px 24px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '16px',
  flexWrap: 'wrap'
};
const headerLeftStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '20px',
  flexWrap: 'wrap'
};
const brandGroupStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '14px'
};
const logoImgStyle = {
  height: '64px',
  width: 'auto',
  objectFit: 'contain',
  display: 'block',
  flexShrink: 0
};
const portalTitleStyle = {
  margin: 0,
  fontSize: '1.75rem',
  fontWeight: '800',
  lineHeight: 1.15,
  whiteSpace: 'nowrap',
  letterSpacing: '-0.02em'
};
const navGroupStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexWrap: 'wrap'
};
const navBtnStyle = {
  padding: '7px 14px',
  borderRadius: '8px',
  border: '1px solid',
  fontSize: '0.86rem',
  fontWeight: '700',
  cursor: 'pointer'
};
const customerBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px',
  backgroundColor: THEME.greenBadgeBg,
  color: THEME.greenBadgeText,
  padding: '7px 14px',
  borderRadius: '999px',
  fontSize: '0.85rem',
  fontWeight: '700'
};
const onlineDotStyle = {
  width: '8px',
  height: '8px',
  borderRadius: '50%',
  backgroundColor: THEME.primaryGreen
};
const mainContainerStyle = {
  maxWidth: '920px',
  margin: '0 auto',
  padding: '28px 18px 48px'
};
const cardStyle = {
  backgroundColor: THEME.cardBg,
  borderRadius: '14px',
  border: `1px solid ${THEME.borderLight}`,
  overflow: 'hidden',
  boxShadow: '0 8px 24px rgba(15, 41, 66, 0.06)'
};
const cardTopBarStyle = {
  height: '6px',
  width: '100%',
  background: THEME.topAccentBar
};
const cardBodyStyle = {
  padding: '24px'
};
const sectionTitleStyle = {
  margin: 0,
  fontSize: '1.25rem',
  fontWeight: '800',
  color: THEME.navyText
};
const sectionSubtitleStyle = {
  margin: '4px 0 0 0',
  fontSize: '0.9rem',
  color: THEME.mutedText
};
const fieldGroupStyle = {
  marginBottom: '14px'
};
const labelRowStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  marginBottom: '6px',
  flexWrap: 'wrap'
};
const labelStyle = {
  fontSize: '0.86rem',
  fontWeight: '700',
  color: THEME.navyText,
  marginBottom: '6px',
  display: 'block'
};
const locationBtnStyle = {
  backgroundColor: THEME.softSurface,
  color: THEME.primaryBlue,
  border: `1px solid ${THEME.borderInput}`,
  borderRadius: '7px',
  padding: '4px 10px',
  fontSize: '0.78rem',
  fontWeight: '700',
  cursor: 'pointer'
};
const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '11px 14px',
  borderRadius: '8px',
  border: `1px solid ${THEME.borderInput}`,
  backgroundColor: '#ffffff',
  color: THEME.navyText,
  fontSize: '0.92rem'
};
const calculatedInfoBoxStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '11px 14px',
  borderRadius: '8px',
  border: `1px solid ${THEME.borderLight}`,
  backgroundColor: THEME.softSurface,
  color: THEME.navyText,
  fontSize: '0.92rem',
  fontWeight: '700',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '10px'
};
const pricingPlansRowStyle = {
  display: 'flex',
  gap: '10px',
  flexWrap: 'wrap'
};
const pricingPlanCardStyle = {
  flex: 1,
  minWidth: '210px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '11px 14px',
  borderRadius: '10px',
  border: `1.5px solid ${THEME.borderInput}`,
  backgroundColor: '#ffffff',
  cursor: 'pointer',
  textAlign: 'left'
};
const pricingPlanActiveStyle = {
  ...pricingPlanCardStyle,
  border: `1.5px solid ${THEME.primaryBlue}`,
  backgroundColor: '#e6f3fc',
  boxShadow: '0 2px 8px rgba(11, 120, 184, 0.12)'
};
const planTitleStyle = {
  fontWeight: '700',
  color: THEME.navyText,
  fontSize: '0.92rem'
};
const planDescStyle = {
  fontSize: '0.78rem',
  color: THEME.mutedText
};
const planRateBadgeStyle = {
  backgroundColor: THEME.amberBg,
  border: `1px solid ${THEME.accentAmber}`,
  color: THEME.amberText,
  fontWeight: '800',
  fontSize: '0.82rem',
  padding: '3px 9px',
  borderRadius: '999px',
  whiteSpace: 'nowrap'
};
const driverCardStyle = {
  border: '1.5px solid',
  borderRadius: '12px',
  padding: '14px',
  cursor: 'pointer',
  transition: 'all 0.15s ease'
};
const driverCardTopRowStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px',
  flexWrap: 'wrap'
};
const driverCardIdentityStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '12px'
};
const driverAvatarBoxStyle = {
  width: '58px',
  height: '58px',
  borderRadius: '12px',
  backgroundColor: '#e0f2fe',
  border: `1px solid ${THEME.borderInput}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
  flexShrink: 0
};
const driverAvatarImgStyle = {
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  display: 'block'
};
const verifiedBadgeStyle = {
  backgroundColor: '#e0f2fe',
  color: THEME.primaryBlue,
  border: '1px solid #7dd3fc',
  borderRadius: '999px',
  padding: '2px 8px',
  fontSize: '0.72rem',
  fontWeight: '800'
};
const ratingTextStyle = {
  fontSize: '0.84rem',
  fontWeight: '800',
  color: THEME.amberText
};
const availabilityPillStyle = {
  padding: '4px 10px',
  borderRadius: '999px',
  fontSize: '0.76rem',
  fontWeight: '800',
  whiteSpace: 'nowrap'
};
const selectDriverBtnStyle = {
  padding: '6px 12px',
  borderRadius: '8px',
  border: `1px solid ${THEME.primaryBlue}`,
  fontSize: '0.8rem',
  fontWeight: '700',
  cursor: 'pointer'
};
const driverDetailsGridStyle = {
  marginTop: '10px',
  paddingTop: '10px',
  borderTop: `1px solid ${THEME.borderLight}`,
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
  gap: '6px 12px',
  fontSize: '0.83rem',
  color: THEME.navyText
};
const detailLabelStyle = {
  fontWeight: '700',
  color: THEME.mutedText
};
const emptyDriversBoxStyle = {
  padding: '14px',
  borderRadius: '10px',
  border: `1px solid ${THEME.borderLight}`,
  backgroundColor: THEME.softSurface,
  color: THEME.mutedText,
  fontSize: '0.88rem'
};
const primaryBookBtnStyle = {
  backgroundColor: THEME.primaryGreen,
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '11px 20px',
  fontWeight: '700',
  fontSize: '0.95rem',
  cursor: 'pointer'
};
const mapBoxStyle = {
  height: '380px',
  width: '100%',
  borderRadius: '10px',
  overflow: 'hidden',
  border: `1px solid ${THEME.borderLight}`,
  marginTop: '14px'
};
const trackBtnStyle = {
  backgroundColor: THEME.softSurface,
  color: THEME.primaryBlue,
  border: `1px solid ${THEME.borderInput}`,
  borderRadius: '8px',
  padding: '8px 16px',
  fontWeight: '700',
  fontSize: '0.86rem',
  cursor: 'pointer'
};
const destinationReachedBtnStyle = {
  backgroundColor: THEME.primaryGreen,
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '8px 16px',
  fontWeight: '700',
  fontSize: '0.86rem',
  cursor: 'pointer'
};
const congratsBannerStyle = {
  backgroundColor: THEME.greenBadgeBg,
  border: '1px solid #86efac',
  borderRadius: '10px',
  padding: '12px 14px'
};
const starSelectorWrapperStyle = {
  backgroundColor: THEME.softSurface,
  border: `1.5px solid ${THEME.borderInput}`,
  borderRadius: '12px',
  padding: '16px 14px',
  boxShadow: 'inset 0 1px 2px rgba(15, 41, 66, 0.03)'
};
const starPillRowWrapperStyle = {
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  width: '100%'
};
const starPillContainerStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
  padding: '12px 22px',
  borderRadius: '999px',
  background: `linear-gradient(180deg, #ffffff 0%, ${THEME.softSurface} 100%)`,
  border: `2px solid ${THEME.skyBlue}`,
  boxShadow: '0 6px 16px rgba(2, 132, 199, 0.14)',
  margin: '0 auto'
};
const solidStarBtnStyle = {
  background: 'transparent',
  border: 'none',
  padding: '2px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '999px',
  transition: 'transform 0.12s ease'
};
const starSelectionLabelStyle = {
  marginTop: '12px',
  minHeight: '26px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
  flexWrap: 'wrap'
};
const selectedStarCountPillStyle = {
  backgroundColor: THEME.amberBg,
  border: `1px solid ${THEME.accentAmber}`,
  color: THEME.amberText,
  fontWeight: '800',
  fontSize: '0.82rem',
  padding: '3px 10px',
  borderRadius: '999px'
};
const ratingMeaningTextStyle = {
  fontWeight: '800',
  fontSize: '0.94rem',
  color: THEME.navyText
};
const ratingScaleLegendStyle = {
  marginTop: '12px',
  paddingTop: '10px',
  borderTop: `1px solid ${THEME.borderLight}`,
  display: 'flex',
  justifyContent: 'space-between',
  gap: '6px',
  flexWrap: 'wrap',
  fontSize: '0.72rem',
  color: THEME.mutedText,
  fontWeight: '600'
};
const ratingErrorTextStyle = {
  marginTop: '8px',
  color: THEME.dangerRed,
  fontSize: '0.82rem',
  fontWeight: '700'
};
const otpBlocksRowStyle = {
  display: 'flex',
  justifyContent: 'center',
  gap: '10px',
  margin: '20px 0'
};
const otpDigitBlockStyle = {
  width: '48px',
  height: '56px',
  borderRadius: '10px',
  border: `2px solid ${THEME.primaryBlue}`,
  backgroundColor: THEME.amberBg,
  color: THEME.navyText,
  fontSize: '1.5rem',
  fontWeight: '800',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxShadow: '0 4px 10px rgba(15, 41, 66, 0.08)'
};
const inboxTopRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  flexWrap: 'wrap'
};
const inboxHintStyle = {
  margin: '4px 0 0 0',
  fontSize: '0.8rem',
  color: THEME.mutedText
};
const inboxTopActionsStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexWrap: 'wrap'
};
const selectedCountBadgeStyle = {
  backgroundColor: '#fee2e2',
  color: '#b91c1c',
  fontWeight: '700',
  fontSize: '0.8rem',
  padding: '5px 10px',
  borderRadius: '999px'
};
const deleteSelectedBtnStyle = {
  backgroundColor: THEME.dangerRed,
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '8px 14px',
  fontWeight: '700',
  fontSize: '0.82rem',
  cursor: 'pointer'
};
const clearSelectionBtnStyle = {
  backgroundColor: '#f1f5f9',
  color: '#334155',
  border: '1px solid #cbd5e1',
  borderRadius: '8px',
  padding: '8px 12px',
  fontWeight: '700',
  fontSize: '0.82rem',
  cursor: 'pointer'
};
const inboxNoticeBannerStyle = {
  marginTop: '12px',
  padding: '8px 12px',
  borderRadius: '8px',
  backgroundColor: THEME.greenBadgeBg,
  border: '1px solid #86efac',
  color: THEME.greenBadgeText,
  fontSize: '0.84rem',
  fontWeight: '700'
};
const inboxListStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
  marginTop: '14px',
  userSelect: 'none'
};
const selectedCheckCircleStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '18px',
  height: '18px',
  borderRadius: '50%',
  backgroundColor: THEME.dangerRed,
  color: '#ffffff',
  fontSize: '0.72rem',
  fontWeight: '800'
};
const unreadDotStyle = {
  width: '8px',
  height: '8px',
  borderRadius: '50%',
  backgroundColor: THEME.primaryBlue,
  display: 'inline-block'
};
const messagePreviewStyle = {
  margin: '6px 0 0 0',
  fontSize: '0.86rem',
  color: THEME.mutedText,
  whiteSpace: 'pre-line',
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden'
};
const inboxCardStyle = {
  border: `1px solid ${THEME.borderLight}`,
  backgroundColor: THEME.softSurface,
  borderRadius: '10px',
  padding: '12px 14px',
  cursor: 'pointer',
  userSelect: 'none'
};
const otpChipStyle = {
  display: 'inline-block',
  marginTop: '8px',
  backgroundColor: THEME.amberBg,
  border: `1px solid ${THEME.accentAmber}`,
  color: THEME.amberText,
  fontWeight: '800',
  fontSize: '0.84rem',
  padding: '3px 10px',
  borderRadius: '6px'
};
const readerHeaderStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: '12px',
  marginBottom: '14px'
};
const closeModalBtnStyle = {
  backgroundColor: THEME.softSurface,
  color: THEME.navyText,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '8px',
  padding: '6px 10px',
  fontWeight: '700',
  cursor: 'pointer'
};
const readerContentBoxStyle = {
  backgroundColor: THEME.softSurface,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '10px',
  padding: '14px 16px',
  color: THEME.navyText,
  fontSize: '0.92rem',
  lineHeight: 1.55,
  whiteSpace: 'pre-line',
  wordBreak: 'break-word'
};
const profileCardStyle = {
  backgroundColor: THEME.softSurface,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '10px',
  padding: '16px',
  marginTop: '14px'
};
const profileLineStyle = {
  margin: '6px 0',
  color: THEME.navyText,
  fontSize: '0.92rem'
};
const logoutBtnStyle = {
  marginTop: '16px',
  backgroundColor: THEME.dangerBg,
  color: THEME.dangerRed,
  border: '1px solid #fecaca',
  borderRadius: '8px',
  padding: '10px 18px',
  fontWeight: '700',
  cursor: 'pointer'
};
const errorBannerStyle = {
  backgroundColor: THEME.dangerBg,
  color: THEME.dangerRed,
  border: '1px solid #fca5a5',
  borderRadius: '10px',
  padding: '12px 16px',
  fontWeight: '700',
  marginBottom: '16px'
};
const mutedTextStyle = {
  color: THEME.mutedText,
  fontSize: '0.9rem',
  marginTop: '12px'
};
const modalBackdropStyle = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(15, 41, 66, 0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '18px',
  zIndex: 1000
};
const modalCardStyle = {
  width: '100%',
  maxWidth: '460px',
  backgroundColor: THEME.cardBg,
  borderRadius: '14px',
  border: `1px solid ${THEME.borderLight}`,
  overflow: 'hidden',
  boxShadow: '0 16px 40px rgba(15, 41, 66, 0.18)'
};
const messageReaderModalStyle = {
  width: '100%',
  maxWidth: '540px',
  backgroundColor: THEME.cardBg,
  borderRadius: '14px',
  border: `1px solid ${THEME.borderLight}`,
  overflow: 'hidden',
  boxShadow: '0 16px 40px rgba(15, 41, 66, 0.22)'
};