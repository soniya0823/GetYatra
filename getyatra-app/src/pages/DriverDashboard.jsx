import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import API from '../services/api';
import socket from '../services/socket';
import { getDriverDisplayRating, getDriverRatingCount } from '../utils/driverRating';
import logoImg from '../assets/logo.png';
import 'leaflet/dist/leaflet.css';

const PER_KM_RATE = 20;
const PER_HOUR_RATE = 90;
const PICKUP_AUTO_POPUP_RADIUS_KM = 0.1;

const THEME = {
  pageBg: 'linear-gradient(180deg, #dff1fc 0%, #eef7fd 45%, #eaf6ec 100%)',
  cardBg: '#ffffff',
  softSurface: '#f8fbff',
  primaryBlue: '#0b78b8',
  brandOrange: '#ea580c',
  brandNavy: '#0f4c75',
  navyText: '#0f2942',
  mutedText: '#475569',
  borderLight: '#cfe2f0',
  borderInput: '#93c5fd',
  accentAmber: '#f59e0b',
  amberBg: '#fffbeb',
  amberText: '#d97706',
  primaryGreen: '#16a34a',
  primaryGreenHover: '#15803d',
  greenBadgeBg: '#dcfce7',
  greenBadgeText: '#15803d',
  dangerRed: '#dc2626',
  dangerBg: '#fef2f2',
  topAccentBar: 'linear-gradient(90deg, #0284c7 0%, #f59e0b 52%, #16a34a 100%)'
};

function cleanOtpCode(val) {
  return String(val ?? '')
    .replace(/\s+/g, '')
    .trim();
}

function getDistanceKm(lat1, lng1, lat2, lng2) {
  const a = Number(lat1);
  const b = Number(lng1);
  const c = Number(lat2);
  const d = Number(lng2);
  if ([a, b, c, d].some((v) => Number.isNaN(v))) return Infinity;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(c - a);
  const dLng = toRad(d - b);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a)) * Math.cos(toRad(c)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function geocodePickupLocation(pickupQuery) {
  if (!pickupQuery || !String(pickupQuery).trim()) return null;
  const trimmed = String(pickupQuery).trim();
  const latLngMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (latLngMatch) {
    return { lat: Number(latLngMatch[1]), lng: Number(latLngMatch[2]) };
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

async function reverseGeocodeCoords(lat, lng) {
  const a = Number(lat);
  const b = Number(lng);
  if (Number.isFinite(a) && Number.isFinite(b)) {
    return `${a.toFixed(5)}, ${b.toFixed(5)}`;
  }
  return 'Location unavailable';
}

function computeFallbackFare(rideObj) {
  if (!rideObj) return 0;
  if (
    rideObj.fare !== undefined &&
    rideObj.fare !== null &&
    !Number.isNaN(Number(rideObj.fare))
  ) {
    return Math.round(Number(rideObj.fare));
  }
  if (
    rideObj.estimatedFare !== undefined &&
    rideObj.estimatedFare !== null &&
    !Number.isNaN(Number(rideObj.estimatedFare))
  ) {
    return Math.round(Number(rideObj.estimatedFare));
  }
  if (rideObj.pricingType === 'hourly') {
    const hrs = Math.max(1, Number(rideObj.hours) || 1);
    return Math.round(hrs * PER_HOUR_RATE);
  }
  const km = Math.max(1, Number(rideObj.distanceKm) || 10);
  return Math.round(km * PER_KM_RATE);
}

function buildDriverBookingMessages({
  customerName,
  customerContact,
  driverName,
  rideObj,
  otpCode,
  fareAmount,
  pricingMode
}) {
  const custName = customerName || rideObj?.customer?.name || 'Customer';
  const custPhone =
    customerContact || rideObj?.customer?.contactNumber || rideObj?.customer?.phone || 'Not provided';
  const drvName = driverName || 'Driver';
  const rideId = String(rideObj?._id || rideObj?.id || Date.now());
  const cleanOtp = cleanOtpCode(otpCode || rideObj?.otp || '1234');
  const modeLabel = pricingMode === 'hourly' ? 'per hour' : 'per km';
  const trackUrl = `${window.location.origin}/track/${rideId}`;
  const nowIso = new Date().toISOString();
  return [
    {
      _id: `drv-msg-1-${rideId}-${cleanOtp}`,
      id: `drv-msg-1-${rideId}-${cleanOtp}`,
      category: 'bookings',
      title: `🚖 ${custName} Requested Your GetYatra Ride`,
      message: `🙋 ${custName} has requested your GetYatra ride 🚖. By taking this ride, you acknowledge that your location 📍 will be shared with them.\n📍 Pickup: ${rideObj?.pickup || 'Pickup'} → 🏁 Destination: ${rideObj?.destination || 'Destination'}.\n⏱️ Expected arrival at pickup: 2-5 mins. 🗺️ Track route: ${trackUrl}`,
      otp: cleanOtp,
      isRead: false,
      createdAt: nowIso
    },
    {
      _id: `drv-msg-2-${rideId}-${cleanOtp}`,
      id: `drv-msg-2-${rideId}-${cleanOtp}`,
      category: 'bookings',
      title: `👤 Customer Contact & Pickup Details — ${custName}`,
      message: `🙋 ${custName} is waiting for your GetYatra ride in 2-5 min ⏱️. For your safety 🛡️,\n\n📞 Customer Contact: ${custPhone}\n📍 Pickup: ${rideObj?.pickup || 'Pickup'}\n🗺️ Track: ${trackUrl}\n🔐 Pin for this ${custName} ride: ${cleanOtp}`,
      otp: cleanOtp,
      isRead: false,
      createdAt: nowIso
    },
    {
      _id: `drv-msg-3-${rideId}-${cleanOtp}`,
      id: `drv-msg-3-${rideId}-${cleanOtp}`,
      category: 'alerts',
      title: `💰 Trip PIN & Fare Summary — ${custName}`,
      message: `🚗 ${drvName}, your ride for ${custName} is starting soon ✨. Need help? Contact ${custName} 🙋 (📞 ${custPhone}).\n\n🔐 PIN for this ride: ${cleanOtp}\n\n💰 Estimated trip cost: ₹${fareAmount}. ${custName} selected cash 💵 as your payment mode as(${modeLabel}).\n\n\n🙏 Thank you for driving with GetYatra.\nDrive safely 🚗.`,
      otp: cleanOtp,
      fare: fareAmount,
      pricingType: modeLabel,
      isRead: false,
      createdAt: nowIso
    }
  ];
}

function RecenterMap({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center && Number.isFinite(Number(center.lat)) && Number.isFinite(Number(center.lng))) {
      map.setView([Number(center.lat), Number(center.lng)]);
    }
  }, [center, map]);
  return null;
}

function formatInboxTime(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hr${diffHours > 1 ? 's' : ''} ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function isTodayMessage(dateString) {
  if (!dateString) return true;
  const date = new Date(dateString);
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

export default function DriverDashboard() {
  const [driver, setDriver] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [activeTab, setActiveTab] = useState('requests');
  const [incomingRides, setIncomingRides] = useState([]);
  const [activeRide, setActiveRide] = useState(null);
  const [pickupCoords, setPickupCoords] = useState(null);
  const [location, setLocation] = useState({ lat: 12.9716, lng: 77.5946 });
  const [locationAddress, setLocationAddress] = useState('Waiting for GPS location...');
  const [lastLocationUpdatedAt, setLastLocationUpdatedAt] = useState('');
  const [loadingRides, setLoadingRides] = useState(false);
  const [acceptingRideId, setAcceptingRideId] = useState('');
  const [actionError, setActionError] = useState('');
  const [isMounted, setIsMounted] = useState(true);
  const [currentPopupRide, setCurrentPopupRide] = useState(null);
  const [showLocationPrompt, setShowLocationPrompt] = useState(false);
  const [locationPromptMessage, setLocationPromptMessage] = useState(
    'Please enable your device location so customers near any pickup point can find you live.'
  );
  const [enablingLocation, setEnablingLocation] = useState(false);
  const [liveLocationShared, setLiveLocationShared] = useState(false);
  const [showOtpPopup, setShowOtpPopup] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [otpError, setOtpError] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const autoOpenedRideIdRef = useRef('');
  const [inboxMessages, setInboxMessages] = useState([]);
  const [inboxFilter, setInboxFilter] = useState('all');
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [liveBookingAlert, setLiveBookingAlert] = useState(null);
  const [selectedInboxIds, setSelectedInboxIds] = useState([]);
  const [deletingInbox, setDeletingInbox] = useState(false);
  const [openedInboxMessage, setOpenedInboxMessage] = useState(null);
  const inboxClickTimerRef = useRef(null);
  const [isAvailable, setIsAvailable] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      if (!saved) return false;
      const parsed = JSON.parse(saved);
      return Boolean(parsed?.isAvailable);
    } catch {
      return false;
    }
  });
  const [togglingDuty, setTogglingDuty] = useState(false);
  const [completingRide, setCompletingRide] = useState(false);
  const isAvailableRef = useRef(isAvailable);
  const driverRef = useRef(driver);
  const watchIdRef = useRef(null);
  const driverIdRef = useRef('');
  const driverNameRef = useRef('Driver');
  const activeRideRef = useRef(null);
  const lastGeocodeTimeRef = useRef(0);
  const completedRideKeysRef = useRef(new Set());
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [completionMessage, setCompletionMessage] = useState('');
  const [completedFareAmount, setCompletedFareAmount] = useState(0);
  const [completedPricingLabel, setCompletedPricingLabel] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    driverRef.current = driver;
  }, [driver]);

  useEffect(() => {
    return () => {
      if (inboxClickTimerRef.current) {
        clearTimeout(inboxClickTimerRef.current);
      }
    };
  }, []);

  const applyDriverRatingUpdate = useCallback((targetDriverId, newRating, newRatingCount) => {
    const cleanTargetId = String(targetDriverId || '');
    const numericRating = Number(newRating);
    if (!cleanTargetId || Number.isNaN(numericRating)) return;
    setDriver((prev) => {
      if (!prev) return prev;
      const currentId = String(prev.id || prev._id || '');
      if (currentId !== cleanTargetId) return prev;
      const updated = {
        ...prev,
        rating: numericRating,
        ...(newRatingCount !== undefined ? { ratingCount: Number(newRatingCount) } : {})
      };
      try {
        localStorage.setItem('user', JSON.stringify(updated));
      } catch {
        // Ignore storage error
      }
      return updated;
    });
  }, []);

  const persistDriverInboxCache = useCallback((dId, messagesList) => {
    if (!dId) return;
    try {
      localStorage.setItem(`gy_driver_inbox_${dId}`, JSON.stringify(messagesList));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const appendDriverMessages = useCallback(
    (messagesToAdd, dId) => {
      if (!Array.isArray(messagesToAdd) || messagesToAdd.length === 0) return;
      const targetDriverId = String(dId || driverIdRef.current || '');
      setInboxMessages((prev) => {
        const filteredPrev = prev.filter(
          (existing) =>
            !messagesToAdd.some((added) => String(added.id) === String(existing._id || existing.id))
        );
        const updated = [...messagesToAdd, ...filteredPrev];
        if (targetDriverId) {
          persistDriverInboxCache(targetDriverId, updated);
        }
        return updated;
      });
    },
    [persistDriverInboxCache]
  );

  useEffect(() => {
    isAvailableRef.current = isAvailable;
  }, [isAvailable]);

  useEffect(() => {
    activeRideRef.current = activeRide;
  }, [activeRide]);

  useEffect(() => {
    let cancelled = false;
    if (!activeRide?.pickup) {
      setPickupCoords(null);
      return;
    }
    geocodePickupLocation(activeRide.pickup).then((coords) => {
      if (!cancelled) {
        setPickupCoords(coords);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeRide]);

  useEffect(() => {
    if (!activeRide || !liveLocationShared || !pickupCoords) return;
    const rideId = String(activeRide.id || activeRide._id || '');
    const alreadyStarted = Boolean(
      activeRide.otpVerified || activeRide.status === 'ongoing' || activeRide.status === 'started'
    );
    if (alreadyStarted || !rideId || autoOpenedRideIdRef.current === rideId) return;
    const distKm = getDistanceKm(
      location.lat,
      location.lng,
      pickupCoords.lat,
      pickupCoords.lng
    );
    if (distKm <= PICKUP_AUTO_POPUP_RADIUS_KM) {
      autoOpenedRideIdRef.current = rideId;
      setOtpInput('');
      setOtpError('');
      setShowOtpPopup(true);
    }
  }, [activeRide, liveLocationShared, pickupCoords, location]);

  const updateAddressForCoords = useCallback(async (latitude, longitude, force = false) => {
    const now = Date.now();
    if (!force && now - lastGeocodeTimeRef.current < 4000) return;
    lastGeocodeTimeRef.current = now;
    const label = await reverseGeocodeCoords(latitude, longitude);
    setLocationAddress(label);
  }, []);

  const emitDriverCoords = useCallback(
    (latitude, longitude, forceAddress = false) => {
      const latNum = Number(latitude);
      const lngNum = Number(longitude);
      if (Number.isNaN(latNum) || Number.isNaN(lngNum)) return;
      setLocation({ lat: latNum, lng: lngNum });
      setLastLocationUpdatedAt(new Date().toLocaleTimeString('en-IN'));
      setLiveLocationShared(true);
      setShowLocationPrompt(false);
      updateAddressForCoords(latNum, lngNum, forceAddress);
      const drvId = driverIdRef.current;
      const currentRide = activeRideRef.current;
      const custId = currentRide?.customer?._id || currentRide?.customer || currentRide?.customerId;
      if (drvId) {
        socket.emit('updateDriverLocation', {
          driverId: String(drvId),
          lat: latNum,
          lng: lngNum,
          customerId: custId ? String(custId) : null
        });
      }
    },
    [updateAddressForCoords]
  );

  const startWatchingDriverLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationPromptMessage('Geolocation is not supported by your browser.');
      setShowLocationPrompt(true);
      return;
    }
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        emitDriverCoords(position.coords.latitude, position.coords.longitude, false);
      },
      (err) => {
        console.warn('Geolocation watch error:', err);
        setLiveLocationShared(false);
        setLocationPromptMessage(
          'Location access is off or blocked. Enable location so customers near pickup points can see you.'
        );
        setShowLocationPrompt(true);
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );
  }, [emitDriverCoords]);

  const handleEnableLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationPromptMessage('Geolocation is not supported by your browser.');
      setShowLocationPrompt(true);
      return;
    }
    setEnablingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        emitDriverCoords(position.coords.latitude, position.coords.longitude, true);
        startWatchingDriverLocation();
        setEnablingLocation(false);
      },
      (err) => {
        console.warn('Geolocation permission error:', err);
        setLiveLocationShared(false);
        setLocationPromptMessage(
          'Location permission was denied or unavailable. Please allow location access in your browser/device settings to appear near customer pickups.'
        );
        setShowLocationPrompt(true);
        setEnablingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, [emitDriverCoords, startWatchingDriverLocation]);

  const handleEnableLocationRef = useRef(handleEnableLocation);
  useEffect(() => {
    handleEnableLocationRef.current = handleEnableLocation;
  }, [handleEnableLocation]);

  const getDocumentUrl = (path) => {
    if (!path) return 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png';
    if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
      return path;
    }
    const baseUrl = String(API?.defaults?.baseURL || '')
      .replace(/\/api\/?$/, '')
      .replace(/\/+$/, '');
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return baseUrl ? `${baseUrl}${cleanPath}` : cleanPath;
  };

  const triggerTripCompletionView = useCallback((rideData, customMessage, options = {}) => {
    const { forceShow = false } = options;
    const sourceRide = rideData || activeRideRef.current;
    const rideKey = String(sourceRide?._id || sourceRide?.id || '');
    if (!forceShow && rideKey && completedRideKeysRef.current.has(rideKey)) {
      return;
    }
    if (rideKey) {
      completedRideKeysRef.current.add(rideKey);
    }
    const fareVal = computeFallbackFare(sourceRide);
    const modeText =
      sourceRide?.pricingType === 'hourly' ? 'Per Hour (₹90/hr)' : 'Per KM (₹20/km)';
    setCompletedFareAmount(fareVal);
    setCompletedPricingLabel(modeText);
    setCompletionMessage(customMessage || 'Congratulations! Destination reached.');
    setShowCompletionModal(true);
    setShowOtpPopup(false);
    autoOpenedRideIdRef.current = '';
    setActiveRide(null);
    activeRideRef.current = null;
    setOtpInput('');
    setOtpError('');
    setIsAvailable(true);
    isAvailableRef.current = true;
  }, []);

  const fetchInboxMessages = useCallback(async (dId) => {
    const targetDriverId = String(dId || driverIdRef.current || '');
    if (!targetDriverId) return;
    let cachedMessages = [];
    try {
      const saved = localStorage.getItem(`gy_driver_inbox_${targetDriverId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) cachedMessages = parsed;
      }
    } catch {
      // Ignore cache read error
    }
    setLoadingInbox(true);
    try {
      const res = await API.get(`/driver/inbox/${targetDriverId}`);
      const serverList = Array.isArray(res.data) ? res.data : [];
      const merged = [...serverList];
      for (const cached of cachedMessages) {
        const cId = String(cached._id || cached.id || '');
        const exists = merged.some((m) => String(m._id || m.id || '') === cId);
        if (!exists) merged.push(cached);
      }
      setInboxMessages(merged);
      setSelectedInboxIds((prev) =>
        prev.filter((selectedId) => merged.some((m) => String(m._id || m.id) === selectedId))
      );
    } catch (err) {
      console.error('Failed to fetch inbox messages:', err);
      if (cachedMessages.length > 0) {
        setInboxMessages(cachedMessages);
        setSelectedInboxIds((prev) =>
          prev.filter((selectedId) =>
            cachedMessages.some((m) => String(m._id || m.id) === selectedId)
          )
        );
      }
    } finally {
      setLoadingInbox(false);
    }
  }, []);

  const handleOpenInboxMessage = useCallback(
    async (msg) => {
      if (!msg) return;
      const msgId = String(msg._id || msg.id || '');
      const targetDriverId = String(driverIdRef.current || '');
      setInboxMessages((prev) => {
        const updated = prev.map((item) =>
          String(item._id || item.id) === msgId ? { ...item, isRead: true } : item
        );
        if (targetDriverId) {
          persistDriverInboxCache(targetDriverId, updated);
        }
        return updated;
      });
      setOpenedInboxMessage({ ...msg, isRead: true });
      if (!msg.isRead && msgId && !msgId.startsWith('drv-msg-')) {
        try {
          await API.put(`/driver/inbox/${msgId}/read`);
        } catch (err) {
          console.error('Failed to mark inbox message as read:', err);
        }
      }
    },
    [persistDriverInboxCache]
  );

  const handleMarkAllAsRead = async () => {
    const targetDriverId = driverIdRef.current;
    if (!targetDriverId) return;
    setInboxMessages((prev) => {
      const updated = prev.map((item) => ({ ...item, isRead: true }));
      persistDriverInboxCache(String(targetDriverId), updated);
      return updated;
    });
    try {
      await API.put(`/driver/inbox/${targetDriverId}/read-all`);
    } catch (err) {
      console.error('Failed to mark all messages as read:', err);
    }
  };

  const handleDoubleClickInboxMessage = useCallback((e, msgId) => {
    e.stopPropagation();
    const idStr = String(msgId);
    setSelectedInboxIds((prev) =>
      prev.includes(idStr) ? prev.filter((item) => item !== idStr) : [...prev, idStr]
    );
  }, []);

  const handleDriverInboxSingleClick = (msg) => {
    if (inboxClickTimerRef.current) {
      clearTimeout(inboxClickTimerRef.current);
    }
    inboxClickTimerRef.current = setTimeout(() => {
      inboxClickTimerRef.current = null;
      handleOpenInboxMessage(msg);
    }, 220);
  };

  const handleDriverInboxDoubleClick = (e, msgId) => {
    e.stopPropagation();
    if (inboxClickTimerRef.current) {
      clearTimeout(inboxClickTimerRef.current);
      inboxClickTimerRef.current = null;
    }
    handleDoubleClickInboxMessage(e, msgId);
  };

  const handleDeleteSelectedMessages = async () => {
    const targetDriverId = driverIdRef.current;
    if (!targetDriverId || selectedInboxIds.length === 0) return;
    setDeletingInbox(true);
    const remaining = inboxMessages.filter(
      (msg) => !selectedInboxIds.includes(String(msg._id || msg.id))
    );
    try {
      await API.delete(`/driver/inbox/${targetDriverId}`, {
        data: { messageIds: selectedInboxIds }
      });
    } catch (err) {
      console.error('Failed to delete selected driver messages:', err);
    } finally {
      setInboxMessages(remaining);
      persistDriverInboxCache(String(targetDriverId), remaining);
      if (
        openedInboxMessage &&
        selectedInboxIds.includes(String(openedInboxMessage._id || openedInboxMessage.id))
      ) {
        setOpenedInboxMessage(null);
      }
      setSelectedInboxIds([]);
      setDeletingInbox(false);
    }
  };

  const fetchPendingRides = useCallback(async (dId) => {
    const targetDriverId = dId || driverIdRef.current;
    if (!targetDriverId) return;
    setLoadingRides(true);
    try {
      const res = await API.get(`/rides/driver/${targetDriverId}?status=assigned`);
      if (Array.isArray(res.data)) {
        setIncomingRides(res.data);
        if (res.data.length > 0 && !activeRideRef.current && isAvailableRef.current) {
          setCurrentPopupRide((prev) => prev || res.data[0]);
        }
      }
    } catch (err) {
      console.error('Failed to fetch pending rides:', err);
    } finally {
      setLoadingRides(false);
    }
  }, []);

  useEffect(() => {
    setIsMounted(true);
    const storedUser = localStorage.getItem('user');
    if (!storedUser) {
      navigate('/login');
      return;
    }
    let parsedUser;
    try {
      parsedUser = JSON.parse(storedUser);
      setDriver(parsedUser);
      driverRef.current = parsedUser;
      if (parsedUser.name) {
        driverNameRef.current = String(parsedUser.name);
      }
      if (parsedUser.isAvailable !== undefined) {
        const avail = Boolean(parsedUser.isAvailable);
        setIsAvailable(avail);
        isAvailableRef.current = avail;
      }
      const driverId = String(parsedUser.id || parsedUser._id || '');
      driverIdRef.current = driverId;
      if (driverId) {
        API.get(`/users/${driverId}`)
          .then((res) => {
            if (res.data) {
              const serverObj = res.data?.user || res.data;
              const merged = { ...parsedUser, ...serverObj };
              setDriver(merged);
              driverRef.current = merged;
              if (merged.name) {
                driverNameRef.current = String(merged.name);
              }
              if (typeof serverObj?.isAvailable === 'boolean') {
                setIsAvailable(serverObj.isAvailable);
                isAvailableRef.current = serverObj.isAvailable;
              }
              try {
                localStorage.setItem('user', JSON.stringify(merged));
              } catch {
                // Ignore storage error
              }
            }
          })
          .catch((err) => console.warn('Could not fetch full driver profile:', err));

        socket.emit('registerDriver', driverId);
        socket.emit('registerUser', driverId);
        fetchPendingRides(driverId);
        fetchInboxMessages(driverId);
      }

      setShowLocationPrompt(true);
      if (navigator.permissions?.query) {
        navigator.permissions
          .query({ name: 'geolocation' })
          .then((permStatus) => {
            if (permStatus.state === 'granted') {
              handleEnableLocationRef.current();
            } else {
              setShowLocationPrompt(true);
            }
          })
          .catch(() => {
            setShowLocationPrompt(true);
          });
      }
    } catch {
      localStorage.removeItem('user');
      navigate('/login');
      return;
    }

    const addRideNotification = (rideData, explicitOtp) => {
      if (!rideData || !isAvailableRef.current) return;
      const mergedRide = {
        ...rideData,
        otp: cleanOtpCode(explicitOtp || rideData.otp)
      };
      setIncomingRides((prev) => {
        const idToMatch = String(mergedRide.id || mergedRide._id);
        const exists = prev.some((r) => String(r.id || r._id) === idToMatch);
        return exists
          ? prev.map((r) =>
              String(r.id || r._id) === idToMatch
                ? { ...r, ...mergedRide, otp: cleanOtpCode(mergedRide.otp || r.otp) }
                : r
            )
          : [mergedRide, ...prev];
      });
      setCurrentPopupRide(mergedRide);
      if (window.navigator?.vibrate) window.navigator.vibrate([200, 100, 200]);
    };

    const handleConnect = () => {
      const currentDriverId = driverIdRef.current;
      if (currentDriverId) {
        socket.emit('registerDriver', currentDriverId);
        socket.emit('registerUser', currentDriverId);
        fetchPendingRides(currentDriverId);
        fetchInboxMessages(currentDriverId);
      }
    };

    const handleRideAssigned = (data) => {
      const currentDriverId = driverIdRef.current;
      const targetId = String(
        data?.driverId || data?.targetDriverId || data?.ride?.driver?._id || data?.ride?.driver || ''
      );
      if (targetId && currentDriverId && targetId !== currentDriverId) return;
      if (data?.ride) addRideNotification(data.ride, data.otp);
    };

    const handleNewRideRequest = (data) => {
      const currentDriverId = driverIdRef.current;
      const targetId = String(
        data?.targetDriverId || data?.driverId || data?.ride?.driver?._id || data?.ride?.driver || ''
      );
      if (data && (!targetId || targetId === currentDriverId)) {
        addRideNotification(data.ride, data.otp);
      }
    };

    const handleRideBookedEvent = (data) => {
      const currentDriverId = driverIdRef.current;
      const targetId = String(
        data?.targetDriverId || data?.driverId || data?.ride?.driver?._id || data?.ride?.driver || ''
      );
      if (targetId && currentDriverId && targetId !== currentDriverId) return;
      const resolvedOtp = cleanOtpCode(data?.otp || data?.ride?.otp || '1234');
      const generatedMsgs = buildDriverBookingMessages({
        customerName: data?.customerName || data?.ride?.customer?.name || 'Customer',
        customerContact:
          data?.customerContact ||
          data?.ride?.customer?.contactNumber ||
          data?.ride?.customer?.phone ||
          'Not provided',
        driverName: driverNameRef.current || data?.driverName || 'Driver',
        rideObj: data?.ride || data,
        otpCode: resolvedOtp,
        fareAmount: computeFallbackFare(data?.ride || data),
        pricingMode: data?.pricingType || data?.ride?.pricingType || 'km'
      });
      appendDriverMessages(generatedMsgs, currentDriverId);
      setLiveBookingAlert(generatedMsgs[0]);
      if (data?.ride) {
        addRideNotification(data.ride, resolvedOtp);
      }
    };

    const handleDriverInboxMessage = (data) => {
      const currentDriverId = driverIdRef.current;
      const targetId = String(data?.targetDriverId || data?.message?.driverId || '');
      if (data?.message && (!targetId || targetId === currentDriverId)) {
        const incomingMsg = {
          category: 'bookings',
          isRead: false,
          createdAt: new Date().toISOString(),
          ...data.message
        };
        appendDriverMessages([incomingMsg], currentDriverId);
        setLiveBookingAlert(incomingMsg);
        if (window.navigator?.vibrate) window.navigator.vibrate([150, 80, 150]);
      }
    };

    const handleRideCompleted = (data) => {
      const currentDriverId = driverIdRef.current;
      if (data) {
        triggerTripCompletionView(data.ride || activeRideRef.current, data.message);
      }
      fetchPendingRides(currentDriverId);
      fetchInboxMessages(currentDriverId);
    };

    const handleDriverRatingUpdated = (data) => {
      if (!data) return;
      applyDriverRatingUpdate(data.driverId, data.rating, data.ratingCount);
    };

    socket.on('connect', handleConnect);
    socket.on('rideAssigned', handleRideAssigned);
    socket.on('newRideRequest', handleNewRideRequest);
    socket.on('rideBooked', handleRideBookedEvent);
    socket.on('driverInboxMessage', handleDriverInboxMessage);
    socket.on('rideCompleted', handleRideCompleted);
    socket.on('driverRatingUpdated', handleDriverRatingUpdated);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('rideAssigned', handleRideAssigned);
      socket.off('newRideRequest', handleNewRideRequest);
      socket.off('rideBooked', handleRideBookedEvent);
      socket.off('driverInboxMessage', handleDriverInboxMessage);
      socket.off('rideCompleted', handleRideCompleted);
      socket.off('driverRatingUpdated', handleDriverRatingUpdated);
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [
    navigate,
    triggerTripCompletionView,
    fetchPendingRides,
    fetchInboxMessages,
    appendDriverMessages,
    applyDriverRatingUpdate
  ]);

  const handleToggleAvailability = useCallback(
    async (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      setActionError('');

      const nextStatus = !Boolean(isAvailableRef.current);
      setIsAvailable(nextStatus);
      isAvailableRef.current = nextStatus;

      let stored = {};
      try {
        stored = JSON.parse(
          localStorage.getItem('user') || sessionStorage.getItem('user') || '{}'
        );
      } catch {
        stored = {};
      }

      const currentDriver = driverRef.current || {};
      const driverId = String(
        currentDriver.id ||
          currentDriver._id ||
          driverIdRef.current ||
          stored?.id ||
          stored?._id ||
          ''
      ).trim();

      const updatedLocalUser = {
        ...currentDriver,
        ...(stored || {}),
        ...(driverId ? { _id: driverId, id: driverId } : {}),
        isAvailable: nextStatus
      };
      setDriver(updatedLocalUser);
      driverRef.current = updatedLocalUser;

      try {
        localStorage.setItem('user', JSON.stringify(updatedLocalUser));
      } catch {
        // Ignore storage error
      }

      console.log('[DUTY TOGGLE]', { driverId, nextStatus });
      if (!driverId) {
        setActionError('Missing driver ID in session. Please log in again.');
        return;
      }

      setTogglingDuty(true);
      try {
        const res = await API.put(`/users/availability/${driverId}`, {
          isAvailable: nextStatus
        });
        console.log('[DUTY TOGGLE RES]', res.status, res.data);
        const serverUser = res.data?.user || (res.data?._id ? res.data : null);
        const confirmedStatus =
          typeof serverUser?.isAvailable === 'boolean'
            ? serverUser.isAvailable
            : typeof res.data?.isAvailable === 'boolean'
            ? res.data.isAvailable
            : nextStatus;

        setIsAvailable(confirmedStatus);
        isAvailableRef.current = confirmedStatus;

        const finalUser = {
          ...updatedLocalUser,
          ...(serverUser || {}),
          isAvailable: confirmedStatus
        };
        setDriver(finalUser);
        driverRef.current = finalUser;

        try {
          localStorage.setItem('user', JSON.stringify(finalUser));
        } catch {
          // Ignore storage error
        }

        if (confirmedStatus) {
          fetchPendingRides(driverId);
        }
        fetchInboxMessages(driverId);
      } catch (err) {
        console.error('[DUTY TOGGLE FAILED]', err);
        setActionError(
          `Updated locally (${nextStatus ? 'ON DUTY' : 'OFF DUTY'}). Backend sync failed: ${
            err?.response?.data?.message || err?.message || 'Network Error'
          }`
        );
      } finally {
        setTogglingDuty(false);
      }
    },
    [fetchPendingRides, fetchInboxMessages]
  );

  const handleAcceptRide = async (ride) => {
    if (!ride || acceptingRideId) return;
    setActionError('');
    const rideId = String(ride.id || ride._id || '').trim();
    const drvId = String(
      driverRef.current?.id || driverRef.current?._id || driverIdRef.current || ''
    ).trim();
    if (!rideId) {
      setActionError('Unable to accept ride: missing ride ID.');
      return;
    }
    setAcceptingRideId(rideId);
    let serverRide = null;
    let appliedStatus = 'accepted';
    try {
      const res = await API.put(`/rides/${rideId}/status`, {
        status: 'accepted',
        driverId: drvId || undefined
      });
      serverRide = res.data?.ride || res.data?.data || null;
    } catch (err) {
      const errMsg = String(err.response?.data?.message || err.message || '');
      const isEnumMismatch = errMsg.toLowerCase().includes('enum');
      if (isEnumMismatch) {
        for (const fallbackStatus of ['ongoing', 'started']) {
          try {
            const retryRes = await API.put(`/rides/${rideId}/status`, {
              status: fallbackStatus,
              driverId: drvId || undefined
            });
            serverRide = retryRes.data?.ride || retryRes.data?.data || null;
            appliedStatus = fallbackStatus;
            break;
          } catch {
            // Try next candidate status
          }
        }
      }
      if (!serverRide) {
        console.error('Failed to accept ride via API:', err);
        setActionError(
          err.response?.data?.message ||
            'Could not update ride status on the server. Check Ride model status enum.'
        );
      }
    } finally {
      const resolvedOtp = cleanOtpCode(serverRide?.otp || ride?.otp);
      const acceptedRide = {
        ...ride,
        ...(serverRide && typeof serverRide === 'object' ? serverRide : {}),
        otp: resolvedOtp,
        status: serverRide?.status || appliedStatus,
        otpVerified: false
      };
      const generatedMsgs = buildDriverBookingMessages({
        customerName: acceptedRide?.customer?.name || acceptedRide?.customerName || 'Customer',
        customerContact:
          acceptedRide?.customer?.contactNumber ||
          acceptedRide?.customer?.phone ||
          acceptedRide?.customerContact ||
          'Not provided',
        driverName: driverRef.current?.name || driverNameRef.current || 'Driver',
        rideObj: acceptedRide,
        otpCode: resolvedOtp || '1234',
        fareAmount: computeFallbackFare(acceptedRide),
        pricingMode: acceptedRide?.pricingType || 'km'
      });
      appendDriverMessages(generatedMsgs, drvId);
      autoOpenedRideIdRef.current = '';
      setActiveRide(acceptedRide);
      activeRideRef.current = acceptedRide;
      setOtpInput('');
      setOtpError('');
      setShowOtpPopup(false);
      setCurrentPopupRide(null);
      setIncomingRides((prev) =>
        prev.filter((r) => String(r.id || r._id || '') !== rideId)
      );
      setActiveTab('tracking');
      setAcceptingRideId('');
      fetchInboxMessages(drvId);
    }
  };

  const handleOpenPickupOtpPopup = () => {
    if (!activeRide) return;
    setOtpInput('');
    setOtpError('');
    setShowOtpPopup(true);
  };

  const handleVerifyPickupOtp = async (e) => {
    e.preventDefault();
    if (!activeRide || verifyingOtp) return;
    const rideId = activeRide.id || activeRide._id;
    const trimmedOtp = cleanOtpCode(otpInput);
    if (!trimmedOtp) {
      setOtpError('Wrong booking OTP');
      return;
    }
    setVerifyingOtp(true);
    setOtpError('');
    try {
      const res = await API.post(`/rides/${rideId}/verify-otp`, { otp: trimmedOtp });
      if (res.data?.success && res.data?.ride) {
        const verifiedRide = {
          ...activeRide,
          ...res.data.ride,
          otp: cleanOtpCode(res.data.ride.otp || activeRide.otp),
          otpVerified: true,
          status: res.data.ride.status || 'ongoing'
        };
        setActiveRide(verifiedRide);
        activeRideRef.current = verifiedRide;
        socket.emit('rideStarted', { ride: verifiedRide });
        setOtpInput('');
        setOtpError('');
        setShowOtpPopup(false);
        fetchInboxMessages();
        return;
      }
      setOtpError(res.data?.message || 'Wrong booking OTP');
    } catch (err) {
      const localOtp = cleanOtpCode(activeRide?.otp);
      if (localOtp && trimmedOtp === localOtp) {
        try {
          await API.put(`/rides/${rideId}/status`, { status: 'ongoing', otp: trimmedOtp });
        } catch {
          // Ignore if fallback status request fails
        }
        const startedRide = { ...activeRide, status: 'ongoing', otpVerified: true };
        setActiveRide(startedRide);
        activeRideRef.current = startedRide;
        socket.emit('rideStarted', { ride: startedRide });
        setOtpInput('');
        setOtpError('');
        setShowOtpPopup(false);
        fetchInboxMessages();
      } else {
        setOtpError(err.response?.data?.message || 'Wrong booking OTP');
      }
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleRejectRide = async (ride) => {
    try {
      const rideId = ride.id || ride._id;
      await API.put(`/rides/${rideId}/status`, { status: 'rejected' });
      setCurrentPopupRide(null);
      setIncomingRides((prev) => prev.filter((r) => String(r.id || r._id) !== String(rideId)));
      fetchInboxMessages();
    } catch (err) {
      console.error('Failed to reject ride:', err);
    }
  };

  const handleDestinationReached = async () => {
    if (!activeRide || completingRide) return;
    setCompletingRide(true);
    try {
      const rideId = activeRide.id || activeRide._id;
      const res = await API.put(`/rides/${rideId}/status`, { status: 'completed' });
      const completedRideObj = res.data?.ride || { ...activeRide, status: 'completed' };
      socket.emit('rideCompleted', {
        ride: completedRideObj,
        message: 'Congratulations! Destination reached.'
      });
      triggerTripCompletionView(completedRideObj, 'Congratulations! Destination reached.', {
        forceShow: true
      });
      fetchInboxMessages();
    } catch (err) {
      console.error('Failed to mark destination reached:', err);
    } finally {
      setCompletingRide(false);
    }
  };

  const handleShowDirection = () => {
    const pickupDest = activeRide?.pickup || activeRide?.pickupLocation || activeRide?.pickupAddress;
    if (!pickupDest) return;
    const hasValidCoords =
      Number.isFinite(Number(location?.lat)) && Number.isFinite(Number(location?.lng));
    const originParam = hasValidCoords
      ? `&origin=${encodeURIComponent(`${Number(location.lat)},${Number(location.lng)}`)}`
      : '';
    const destinationParam = encodeURIComponent(String(pickupDest).trim());
    const mapsUrl = `https://www.google.com/maps/dir/?api=1${originParam}&destination=${destinationParam}&travelmode=driving`;
    window.open(mapsUrl, '_blank', 'noopener,noreferrer');
  };

  const handleLogout = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    localStorage.clear();
    navigate('/login');
  };

  if (!driver || !isMounted) return null;

  const pictureUrl = getDocumentUrl(driver?.picture);
  const ratingVal = getDriverDisplayRating(driver);
  const ratingCountVal = getDriverRatingCount(driver);
  const nationalityVal = driver?.nationality || 'N/A';
  const experienceVal = driver?.experienceYears ? `${driver.experienceYears} Years` : 'N/A';
  const phoneVal = driver?.contactNumber || driver?.phone || 'Not specified';
  const isRideStarted = Boolean(
    activeRide?.otpVerified || activeRide?.status === 'ongoing' || activeRide?.status === 'started'
  );
  const distanceToPickupKm =
    activeRide && pickupCoords
      ? getDistanceKm(location.lat, location.lng, pickupCoords.lat, pickupCoords.lng)
      : Infinity;
  const unreadCount = inboxMessages.filter((m) => !m.isRead).length;
  const filteredInbox = inboxMessages.filter((m) =>
    inboxFilter === 'all' ? true : m.category === inboxFilter
  );
  const todayMessages = filteredInbox.filter((m) => isTodayMessage(m.createdAt));
  const olderMessages = filteredInbox.filter((m) => !isTodayMessage(m.createdAt));

  const getCategoryIcon = (cat) => {
    if (cat === 'bookings') return '🚖';
    if (cat === 'alerts') return '🔔';
    return '📧';
  };

  const renderInboxRow = (msg, idx) => {
    const msgId = String(msg._id || msg.id || idx);
    const isSelected = selectedInboxIds.includes(msgId);
    return (
      <div
        key={msgId}
        onClick={() => handleDriverInboxSingleClick(msg)}
        onDoubleClick={(e) => handleDriverInboxDoubleClick(e, msgId)}
        title="Single click to view message • Double-click to select or deselect message"
        style={{
          ...inboxItemStyle,
          userSelect: 'none',
          backgroundColor: isSelected
            ? THEME.dangerBg
            : msg.isRead
            ? THEME.cardBg
            : THEME.softSurface,
          borderColor: isSelected
            ? '#ef4444'
            : msg.isRead
            ? THEME.borderLight
            : THEME.borderInput,
          boxShadow: isSelected ? '0 0 0 2px rgba(239, 68, 68, 0.2)' : 'none'
        }}
      >
        <div style={inboxIconCircleStyle}>{getCategoryIcon(msg.category)}</div>
        <div style={{ flex: 1 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <strong style={{ color: THEME.navyText, fontSize: '0.92rem' }}>
              {isSelected && <span style={selectedCheckBadgeStyle}>✓</span>}
              {msg.title}
            </strong>
            <span style={{ fontSize: '0.75rem', color: THEME.mutedText, whiteSpace: 'nowrap' }}>
              {formatInboxTime(msg.createdAt)}
            </span>
          </div>
          <p style={inboxPreviewStyle}>{msg.message}</p>
        </div>
        {!msg.isRead && <span style={unreadDotStyle} title="Unread" />}
      </div>
    );
  };

  return (
    <div style={containerStyle}>
      <header style={headerStyle}>
        <div style={headerLeftStyle}>
          <div style={brandTitleGroupStyle}>
            <img src={logoImg} alt="GetYatra" style={logoStyle} />
            <h2 style={portalTitleHeadingStyle}>
              <span style={{ color: THEME.brandOrange }}>Get</span>
              <span style={{ color: THEME.brandNavy }}>Yatra</span>{' '}
              <span style={{ color: THEME.navyText, fontWeight: '700' }}>Driver Portal</span>
            </h2>
          </div>
          <div style={headerTabContainerStyle}>
            {[
              { id: 'requests', label: `🔔 Trip Requests (${incomingRides.length})` },
              { id: 'inbox', label: `📩 Inbox${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
              { id: 'tracking', label: '📍 Live Navigation' },
              { id: 'profile', label: '🛡️ Account View' }
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id === 'inbox') fetchInboxMessages();
                  }}
                  style={{
                    ...tabButtonStyle,
                    backgroundColor: isActive ? '#0284c7' : '#eef7fd',
                    color: isActive ? '#ffffff' : '#0f2942',
                    border: isActive ? '1px solid #0284c7' : '1px solid #bae6fd'
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggleAvailability}
          aria-pressed={isAvailable}
          style={{
            ...dutyPillStyle,
            opacity: togglingDuty ? 0.85 : 1,
            borderColor: isAvailable ? THEME.primaryGreen : '#cbd5e1',
            backgroundColor: isAvailable ? THEME.greenBadgeBg : THEME.cardBg,
            justifyContent: isAvailable ? 'space-between' : 'flex-start',
            gap: isAvailable ? '10px' : '12px'
          }}
        >
          {isAvailable ? (
            <>
              <span
                style={{
                  color: THEME.greenBadgeText,
                  fontWeight: '800',
                  fontSize: '0.8rem',
                  letterSpacing: '0.4px'
                }}
              >
                ON DUTY
              </span>
              <span style={{ ...dutyKnobStyle, backgroundColor: THEME.primaryGreen }} />
            </>
          ) : (
            <>
              <span style={{ ...dutyKnobStyle, backgroundColor: '#94a3b8' }} />
              <span
                style={{
                  color: THEME.mutedText,
                  fontWeight: '800',
                  fontSize: '0.8rem',
                  letterSpacing: '0.4px'
                }}
              >
                OFF DUTY
              </span>
            </>
          )}
        </button>
      </header>

      {showLocationPrompt && (
        <div style={locationPromptBannerStyle}>
          <div style={{ color: THEME.navyText, fontSize: '0.9rem' }}>
            <strong>📍 Enable Your Location:</strong> {locationPromptMessage}
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              disabled={enablingLocation}
              onClick={handleEnableLocation}
              style={enableLocationButtonStyle}
            >
              {enablingLocation ? '⌛ Enabling...' : '📍 Enable Location'}
            </button>
            <button
              type="button"
              onClick={() => setShowLocationPrompt(false)}
              style={liveAlertDismissButtonStyle}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {liveBookingAlert && (
        <div style={liveAlertBannerStyle}>
          <div style={{ color: THEME.navyText, fontSize: '0.9rem' }}>
            <strong>📩 {liveBookingAlert.title}:</strong> {liveBookingAlert.message}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                setActiveTab('inbox');
                fetchInboxMessages();
                setLiveBookingAlert(null);
              }}
              style={liveAlertActionButtonStyle}
            >
              Open Inbox
            </button>
            <button
              type="button"
              onClick={() => setLiveBookingAlert(null)}
              style={liveAlertDismissButtonStyle}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div style={actionErrorBannerStyle}>
          <span>⚠️ {actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            style={liveAlertDismissButtonStyle}
          >
            ✕
          </button>
        </div>
      )}

      <main style={mainContentStyle}>
        {activeTab === 'requests' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={requestsHeaderRowStyle}>
                <div>
                  <h3 style={sectionHeadingStyle}>Incoming Ride Requests</h3>
                  <div style={gpsStatusRowStyle}>
                    <span style={coordTextStyle}>
                      📍 {Number(location.lat).toFixed(4)}, {Number(location.lng).toFixed(4)}
                    </span>
                    <span
                      style={{
                        ...dutyStatusBadgeStyle,
                        backgroundColor: isAvailable ? THEME.greenBadgeBg : '#f1f5f9',
                        color: isAvailable ? THEME.greenBadgeText : THEME.mutedText
                      }}
                    >
                      ● {isAvailable ? 'On Duty' : 'Off Duty'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fetchPendingRides()}
                  disabled={loadingRides}
                  style={refreshBtnStyle}
                >
                  {loadingRides ? '↻ Refreshing...' : '↻ Refresh'}
                </button>
              </div>
              {incomingRides.length === 0 ? (
                <p style={mutedEmptyStyle}>Waiting for new ride assignments...</p>
              ) : (
                <div
                  style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '14px' }}
                >
                  {incomingRides.map((ride, idx) => {
                    const rId = String(ride.id || ride._id || idx);
                    const fareAmount = computeFallbackFare(ride);
                    const isAccepting = acceptingRideId === rId;
                    return (
                      <div key={rId} style={rideCardStyle}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: '12px',
                            flexWrap: 'wrap'
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: '800', color: THEME.navyText, fontSize: '1rem' }}>
                              {ride.pickup || 'Pickup'} → {ride.destination || 'Destination'}
                            </div>
                            <div
                              style={{
                                fontSize: '0.84rem',
                                color: THEME.mutedText,
                                marginTop: '4px'
                              }}
                            >
                              Customer:{' '}
                              {ride.customer?.name || ride.customer?.email || 'Verified Customer'}
                            </div>
                          </div>
                          <div style={farePillStyle}>₹{fareAmount}</div>
                        </div>
                        <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                          <button
                            type="button"
                            disabled={isAccepting}
                            onClick={() => handleAcceptRide(ride)}
                            style={acceptBtnStyle}
                          >
                            {isAccepting ? 'Accepting...' : 'Accept Ride'}
                          </button>
                          <button
                            type="button"
                            disabled={isAccepting}
                            onClick={() => handleRejectRide(ride)}
                            style={rejectBtnStyle}
                          >
                            Decline
                          </button>
                        </div>
                      </div>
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
              <div style={inboxTopBarStyle}>
                <div>
                  <h3 style={sectionHeadingStyle}>Driver Inbox</h3>
                  <p style={inboxHintStyle}>
                    Single click a message to open it in a window. Double-click to select or deselect
                    for deletion.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {selectedInboxIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={deletingInbox}
                        onClick={handleDeleteSelectedMessages}
                        style={deleteSelectedBtnStyle}
                      >
                        {deletingInbox
                          ? 'Deleting...'
                          : `Delete Selected (${selectedInboxIds.length})`}
                      </button>
                      <button
                        type="button"
                        disabled={deletingInbox}
                        onClick={() => setSelectedInboxIds([])}
                        style={secondaryActionBtnStyle}
                      >
                        Clear Selection
                      </button>
                    </>
                  )}
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllAsRead}
                      style={secondaryActionBtnStyle}
                    >
                      Mark All Read
                    </button>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: 'All' },
                  { id: 'bookings', label: 'Bookings' },
                  { id: 'alerts', label: 'Alerts' },
                  { id: 'updates', label: 'Updates' }
                ].map((f) => {
                  const active = inboxFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setInboxFilter(f.id)}
                      style={{
                        ...filterChipStyle,
                        backgroundColor: active ? THEME.primaryBlue : THEME.softSurface,
                        color: active ? '#ffffff' : THEME.navyText,
                        borderColor: active ? THEME.primaryBlue : THEME.borderLight
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              {loadingInbox ? (
                <p style={mutedEmptyStyle}>Loading inbox messages...</p>
              ) : filteredInbox.length === 0 ? (
                <p style={mutedEmptyStyle}>No inbox messages in this filter.</p>
              ) : (
                <div style={{ marginTop: '14px' }}>
                  {todayMessages.length > 0 && (
                    <>
                      <div style={groupHeaderStyle}>Today</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {todayMessages.map((msg, i) => renderInboxRow(msg, i))}
                      </div>
                    </>
                  )}
                  {olderMessages.length > 0 && (
                    <>
                      <div style={{ ...groupHeaderStyle, marginTop: '16px' }}>Earlier</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {olderMessages.map((msg, i) => renderInboxRow(msg, i))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'tracking' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h3 style={sectionHeadingStyle}>Live Navigation &amp; Trip Control</h3>
              <p style={{ margin: '6px 0 12px 0', fontSize: '0.88rem', color: THEME.mutedText }}>
                <strong>Current GPS:</strong> {locationAddress} ({Number(location.lat).toFixed(4)},{' '}
                {Number(location.lng).toFixed(4)})
                {lastLocationUpdatedAt ? ` • Updated ${lastLocationUpdatedAt}` : ''}
              </p>
              <div style={mapContainerBoxStyle}>
                <MapContainer
                  center={[location.lat, location.lng]}
                  zoom={14}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap contributors"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <RecenterMap center={location} />
                  <Marker position={[location.lat, location.lng]}>
                    <Popup>Your Live GPS Position</Popup>
                  </Marker>
                  {pickupCoords && (
                    <Marker position={[pickupCoords.lat, pickupCoords.lng]}>
                      <Popup>Pickup: {activeRide?.pickup}</Popup>
                    </Marker>
                  )}
                </MapContainer>
              </div>
              {activeRide ? (
                <div style={{ ...rideCardStyle, marginTop: '16px' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '12px',
                      flexWrap: 'wrap'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: '800', color: THEME.navyText, fontSize: '1.02rem' }}>
                        Active Trip: {activeRide.pickup} → {activeRide.destination}
                      </div>
                      <div
                        style={{
                          fontSize: '0.85rem',
                          color: THEME.mutedText,
                          marginTop: '4px'
                        }}
                      >
                        Pickup Location: <strong>{activeRide.pickup || 'Not specified'}</strong> •
                        Status: <strong>{activeRide.status || 'accepted'}</strong>
                        {Number.isFinite(distanceToPickupKm)
                          ? ` • Distance to pickup: ${distanceToPickupKm.toFixed(2)} km`
                          : ''}
                      </div>
                    </div>
                    <div style={farePillStyle}>₹{computeFallbackFare(activeRide)}</div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleShowDirection}
                      style={showDirectionBtnStyle}
                    >
                      🗺️ Show Direction
                    </button>
                    {!isRideStarted ? (
                      <button
                        type="button"
                        onClick={handleOpenPickupOtpPopup}
                        style={verifyOtpBtnStyle}
                      >
                        🔐 Verify Pickup OTP &amp; Start
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleDestinationReached}
                        disabled={completingRide}
                        style={acceptBtnStyle}
                      >
                        {completingRide ? 'Completing...' : '✓ Destination Reached'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p style={mutedEmptyStyle}>
                  No active trip in progress. Accept an incoming ride request to start navigation.
                </p>
              )}
            </div>
          </section>
        )}

        {activeTab === 'profile' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={profileTopRowStyle}>
                <img src={pictureUrl} alt={driver.name || 'Driver'} style={profileAvatarStyle} />
                <div>
                  <h3 style={sectionHeadingStyle}>{driver.name || 'GetYatra Driver'}</h3>
                  <div
                    style={{
                      fontSize: '0.88rem',
                      color: THEME.amberText,
                      fontWeight: '700',
                      marginTop: '4px'
                    }}
                  >
                    ★ {ratingVal} Rating
                    {ratingCountVal > 0 ? ` (${ratingCountVal} reviews)` : ''} • {experienceVal}
                  </div>
                </div>
              </div>
              <div style={profileGridStyle}>
                <p style={profileRowStyle}>
                  <strong>Email:</strong> {driver.email || 'N/A'}
                </p>
                <p style={profileRowStyle}>
                  <strong>Contact:</strong> {phoneVal}
                </p>
                <p style={profileRowStyle}>
                  <strong>Nationality:</strong> {nationalityVal}
                </p>
                <p style={profileRowStyle}>
                  <strong>City:</strong> {driver.city || 'Bangalore'}
                </p>
                <p style={profileRowStyle}>
                  <strong>Languages:</strong> {driver.languages || 'Kannada, English, Hindi'}
                </p>
                <p style={profileRowStyle}>
                  <strong>Rates:</strong> ₹{driver.perKmRate || PER_KM_RATE}/km • ₹
                  {driver.perHourRate || PER_HOUR_RATE}/hr
                </p>
              </div>
              <button type="button" onClick={handleLogout} style={logoutBtnStyle}>
                Logout
              </button>
            </div>
          </section>
        )}
      </main>

      {openedInboxMessage && (
        <div style={modalBackdropStyle} onClick={() => setOpenedInboxMessage(null)}>
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '12px',
                  marginBottom: '12px'
                }}
              >
                <div>
                  <h3 style={sectionHeadingStyle}>
                    {openedInboxMessage.title || 'Received Message'}
                  </h3>
                  <div style={{ fontSize: '0.78rem', color: THEME.mutedText, marginTop: '4px' }}>
                    {formatInboxTime(openedInboxMessage.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenedInboxMessage(null)}
                  style={refreshBtnStyle}
                >
                  ✕
                </button>
              </div>
              <div style={readerMessageBoxStyle}>{openedInboxMessage.message}</div>
              <button
                type="button"
                onClick={() => setOpenedInboxMessage(null)}
                style={{ ...acceptBtnStyle, marginTop: '16px' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {currentPopupRide && (
        <div style={modalBackdropStyle} onClick={() => setCurrentPopupRide(null)}>
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h3 style={sectionHeadingStyle}>New Ride Assignment!</h3>
              <p style={{ margin: '8px 0 4px 0', color: THEME.navyText, fontSize: '0.92rem' }}>
                <strong>Pickup:</strong> {currentPopupRide.pickup}
              </p>
              <p style={{ margin: '4px 0 12px 0', color: THEME.navyText, fontSize: '0.92rem' }}>
                <strong>Destination:</strong> {currentPopupRide.destination}
              </p>
              <div style={fareHighlightBoxStyle}>
                <span style={{ fontWeight: '700', color: THEME.navyText }}>Estimated Fare</span>
                <span style={{ fontWeight: '800', color: THEME.amberText, fontSize: '1.05rem' }}>
                  ₹{computeFallbackFare(currentPopupRide)}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                <button
                  type="button"
                  disabled={
                    acceptingRideId === String(currentPopupRide.id || currentPopupRide._id || '')
                  }
                  onClick={() => handleAcceptRide(currentPopupRide)}
                  style={acceptBtnStyle}
                >
                  {acceptingRideId === String(currentPopupRide.id || currentPopupRide._id || '')
                    ? 'Accepting...'
                    : 'Accept Ride'}
                </button>
                <button
                  type="button"
                  onClick={() => handleRejectRide(currentPopupRide)}
                  style={rejectBtnStyle}
                >
                  Decline
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showOtpPopup && activeRide && (
        <div style={modalBackdropStyle} onClick={() => setShowOtpPopup(false)}>
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h3 style={sectionHeadingStyle}>Verify Pickup OTP</h3>
              <p style={{ margin: '6px 0 12px 0', fontSize: '0.88rem', color: THEME.mutedText }}>
                Ask the customer for their 4-digit booking OTP to start the trip to{' '}
                <strong>{activeRide.destination}</strong>.
              </p>
              <form onSubmit={handleVerifyPickupOtp}>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Enter 4-digit OTP"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  style={otpInputStyle}
                />
                {otpError && <div style={inlineErrorTextStyle}>{otpError}</div>}
                <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                  <button type="submit" disabled={verifyingOtp} style={acceptBtnStyle}>
                    {verifyingOtp ? 'Verifying...' : 'Verify & Start Trip'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOtpPopup(false)}
                    style={secondaryActionBtnStyle}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {showCompletionModal && (
        <div style={modalBackdropStyle} onClick={() => setShowCompletionModal(false)}>
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={congratsBannerStyle}>
                <strong style={{ fontSize: '1.05rem', color: THEME.greenBadgeText }}>
                  🎉 Congratulations! Destination Reached
                </strong>
                <p style={{ margin: '6px 0 0 0', fontSize: '0.88rem', color: THEME.navyText }}>
                  {completionMessage}
                </p>
              </div>
              <div style={{ ...fareHighlightBoxStyle, marginTop: '14px' }}>
                <div>
                  <div style={{ fontWeight: '700', color: THEME.navyText, fontSize: '0.92rem' }}>
                    Total Fare ({completedPricingLabel})
                  </div>
                </div>
                <span style={{ fontWeight: '800', color: THEME.amberText, fontSize: '1.15rem' }}>
                  ₹{completedFareAmount}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCompletionModal(false)}
                style={{ ...acceptBtnStyle, marginTop: '16px' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const containerStyle = {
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
const brandTitleGroupStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '14px'
};
const logoStyle = {
  height: '64px',
  width: 'auto',
  objectFit: 'contain',
  display: 'block',
  flexShrink: 0
};
const portalTitleHeadingStyle = {
  margin: 0,
  fontSize: '1.75rem',
  fontWeight: '800',
  lineHeight: 1.15,
  whiteSpace: 'nowrap',
  letterSpacing: '-0.02em'
};
const headerTabContainerStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexWrap: 'wrap'
};
const tabButtonStyle = {
  padding: '7px 14px',
  borderRadius: '8px',
  fontSize: '0.86rem',
  fontWeight: '700',
  cursor: 'pointer'
};
const dutyPillStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  border: '2px solid',
  borderRadius: '999px',
  padding: '4px 10px',
  minWidth: '96px',
  cursor: 'pointer'
};
const dutyKnobStyle = {
  width: '18px',
  height: '18px',
  borderRadius: '50%',
  display: 'inline-block'
};
const locationPromptBannerStyle = {
  maxWidth: '920px',
  margin: '14px auto 0',
  backgroundColor: THEME.softSurface,
  border: `1px solid ${THEME.borderInput}`,
  borderRadius: '10px',
  padding: '12px 16px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  flexWrap: 'wrap'
};
const enableLocationButtonStyle = {
  backgroundColor: THEME.primaryBlue,
  color: '#ffffff',
  border: 'none',
  borderRadius: '7px',
  padding: '7px 12px',
  fontWeight: '700',
  fontSize: '0.82rem',
  cursor: 'pointer'
};
const liveAlertBannerStyle = {
  maxWidth: '920px',
  margin: '12px auto 0',
  backgroundColor: THEME.amberBg,
  border: `1px solid ${THEME.accentAmber}`,
  borderRadius: '10px',
  padding: '12px 16px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  flexWrap: 'wrap'
};
const actionErrorBannerStyle = {
  maxWidth: '920px',
  margin: '12px auto 0',
  backgroundColor: THEME.dangerBg,
  border: '1px solid #fca5a5',
  color: THEME.dangerRed,
  borderRadius: '10px',
  padding: '10px 16px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  fontSize: '0.86rem',
  fontWeight: '700'
};
const liveAlertActionButtonStyle = {
  backgroundColor: THEME.primaryGreen,
  color: '#ffffff',
  border: 'none',
  borderRadius: '7px',
  padding: '6px 12px',
  fontWeight: '700',
  fontSize: '0.82rem',
  cursor: 'pointer'
};
const liveAlertDismissButtonStyle = {
  backgroundColor: 'transparent',
  color: THEME.mutedText,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '7px',
  padding: '6px 10px',
  fontWeight: '700',
  fontSize: '0.8rem',
  cursor: 'pointer'
};
const mainContentStyle = {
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
const requestsHeaderRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  flexWrap: 'wrap'
};
const sectionHeadingStyle = {
  margin: 0,
  fontSize: '1.25rem',
  fontWeight: '800',
  color: THEME.navyText
};
const gpsStatusRowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  marginTop: '6px',
  flexWrap: 'wrap'
};
const coordTextStyle = {
  fontSize: '0.85rem',
  fontWeight: '700',
  color: THEME.primaryBlue
};
const dutyStatusBadgeStyle = {
  fontSize: '0.8rem',
  fontWeight: '700',
  padding: '3px 10px',
  borderRadius: '999px'
};
const refreshBtnStyle = {
  backgroundColor: THEME.softSurface,
  color: THEME.navyText,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '8px',
  padding: '7px 14px',
  fontWeight: '700',
  fontSize: '0.84rem',
  cursor: 'pointer'
};
const mutedEmptyStyle = {
  color: THEME.mutedText,
  fontSize: '0.9rem',
  marginTop: '14px',
  marginBottom: 0
};
const rideCardStyle = {
  border: `1px solid ${THEME.borderLight}`,
  backgroundColor: THEME.softSurface,
  borderRadius: '10px',
  padding: '14px 16px'
};
const farePillStyle = {
  backgroundColor: THEME.amberBg,
  border: `1px solid ${THEME.accentAmber}`,
  color: THEME.amberText,
  fontWeight: '800',
  fontSize: '0.95rem',
  padding: '5px 12px',
  borderRadius: '8px'
};
const fareHighlightBoxStyle = {
  backgroundColor: THEME.amberBg,
  border: `1px solid ${THEME.accentAmber}`,
  borderRadius: '10px',
  padding: '12px 16px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center'
};
const congratsBannerStyle = {
  backgroundColor: THEME.greenBadgeBg,
  border: '1px solid #86efac',
  borderRadius: '10px',
  padding: '12px 14px'
};
const acceptBtnStyle = {
  backgroundColor: THEME.primaryGreen,
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '9px 16px',
  fontWeight: '700',
  fontSize: '0.88rem',
  cursor: 'pointer'
};
const rejectBtnStyle = {
  backgroundColor: THEME.dangerBg,
  color: THEME.dangerRed,
  border: '1px solid #fecaca',
  borderRadius: '8px',
  padding: '9px 16px',
  fontWeight: '700',
  fontSize: '0.88rem',
  cursor: 'pointer'
};
const showDirectionBtnStyle = {
  backgroundColor: THEME.primaryBlue,
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '9px 16px',
  fontWeight: '700',
  fontSize: '0.88rem',
  cursor: 'pointer'
};
const verifyOtpBtnStyle = {
  backgroundColor: THEME.brandNavy,
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '9px 16px',
  fontWeight: '700',
  fontSize: '0.88rem',
  cursor: 'pointer'
};
const secondaryActionBtnStyle = {
  backgroundColor: THEME.softSurface,
  color: THEME.navyText,
  border: `1px solid ${THEME.borderInput}`,
  borderRadius: '8px',
  padding: '8px 14px',
  fontWeight: '700',
  fontSize: '0.84rem',
  cursor: 'pointer'
};
const inboxTopBarStyle = {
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
const selectedCheckBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '18px',
  height: '18px',
  borderRadius: '50%',
  backgroundColor: THEME.dangerRed,
  color: '#ffffff',
  fontSize: '0.72rem',
  fontWeight: '800',
  marginRight: '6px'
};
const deleteSelectedBtnStyle = {
  backgroundColor: THEME.dangerRed,
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '8px 14px',
  fontWeight: '700',
  fontSize: '0.84rem',
  cursor: 'pointer'
};
const filterChipStyle = {
  border: '1px solid',
  borderRadius: '999px',
  padding: '5px 13px',
  fontSize: '0.82rem',
  fontWeight: '700',
  cursor: 'pointer'
};
const groupHeaderStyle = {
  fontSize: '0.78rem',
  fontWeight: '800',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  color: THEME.mutedText,
  marginBottom: '8px'
};
const inboxItemStyle = {
  border: '1px solid',
  borderRadius: '10px',
  padding: '12px 14px',
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  cursor: 'pointer'
};
const inboxPreviewStyle = {
  margin: '4px 0 0 0',
  fontSize: '0.84rem',
  color: THEME.mutedText,
  whiteSpace: 'pre-line',
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden'
};
const inboxIconCircleStyle = {
  width: '36px',
  height: '36px',
  borderRadius: '50%',
  backgroundColor: THEME.amberBg,
  border: `1px solid ${THEME.accentAmber}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: '1rem',
  flexShrink: 0
};
const unreadDotStyle = {
  width: '9px',
  height: '9px',
  borderRadius: '50%',
  backgroundColor: THEME.primaryBlue,
  flexShrink: 0
};
const readerMessageBoxStyle = {
  backgroundColor: THEME.softSurface,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '10px',
  padding: '14px 16px',
  color: THEME.navyText,
  fontSize: '0.9rem',
  lineHeight: 1.55,
  whiteSpace: 'pre-line',
  wordBreak: 'break-word'
};
const mapContainerBoxStyle = {
  height: '360px',
  width: '100%',
  borderRadius: '10px',
  overflow: 'hidden',
  border: `1px solid ${THEME.borderLight}`
};
const profileTopRowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '14px',
  marginBottom: '16px'
};
const profileAvatarStyle = {
  width: '62px',
  height: '62px',
  borderRadius: '50%',
  objectFit: 'cover',
  border: `2px solid ${THEME.borderLight}`
};
const profileGridStyle = {
  backgroundColor: THEME.softSurface,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '10px',
  padding: '14px 16px'
};
const profileRowStyle = {
  margin: '6px 0',
  color: THEME.navyText,
  fontSize: '0.9rem'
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
const otpInputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '11px 14px',
  borderRadius: '8px',
  border: `1px solid ${THEME.borderInput}`,
  fontSize: '1rem',
  fontWeight: '700',
  letterSpacing: '2px',
  color: THEME.navyText
};
const inlineErrorTextStyle = {
  color: THEME.dangerRed,
  fontSize: '0.84rem',
  fontWeight: '700',
  marginTop: '6px'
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
  maxWidth: '520px',
  backgroundColor: THEME.cardBg,
  borderRadius: '14px',
  border: `1px solid ${THEME.borderLight}`,
  overflow: 'hidden',
  boxShadow: '0 16px 40px rgba(15, 41, 66, 0.18)'
};