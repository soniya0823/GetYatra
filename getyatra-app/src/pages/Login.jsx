import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../services/api';
import logoImg from '../assets/logo.png';

function normalizeRole(value, fallback = 'customer') {
  const cleaned = String(value ?? '')
    .toLowerCase()
    .trim();
  if (cleaned === 'admin' || cleaned === 'driver' || cleaned === 'customer') {
    return cleaned;
  }
  return fallback;
}

export default function Login() {
  const [mode, setMode] = useState('login'); // 'login' | 'register'

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState(() =>
    normalizeRole(localStorage.getItem('loggedInRole') || localStorage.getItem('role'), 'customer')
  );
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Customer Registration States
  const [regName, setRegName] = useState('');
  const [regGender, setRegGender] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRetypePassword, setRegRetypePassword] = useState('');
  const [regError, setRegError] = useState('');
  const [regSuccess, setRegSuccess] = useState('');
  const [registering, setRegistering] = useState(false);

  // Forgot Password States
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [loading, setLoading] = useState(false);

  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  const roles = [
    { label: 'Customer', value: 'customer' },
    { label: 'Driver', value: 'driver' },
    { label: 'Admin', value: 'admin' }
  ];

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const persistSessionAndNavigate = (rawUser, token, activeRole, fallbackEmail = '') => {
    const userId = rawUser?.id || rawUser?._id || '';
    const normalizedUser = {
      ...(rawUser || {}),
      ...(userId ? { id: userId, _id: userId } : {}),
      email: rawUser?.email || fallbackEmail,
      role: activeRole,
      loggedInRole: activeRole
    };

    localStorage.removeItem('user');
    localStorage.removeItem('role');
    localStorage.removeItem('loggedInRole');
    localStorage.removeItem('userId');

    if (token) {
      localStorage.setItem('token', token);
    }
    if (userId) {
      localStorage.setItem('userId', String(userId));
    }
    localStorage.setItem('user', JSON.stringify(normalizedUser));
    localStorage.setItem('role', activeRole);
    localStorage.setItem('loggedInRole', activeRole);

    if (activeRole === 'admin') {
      navigate('/admin', { replace: true });
    } else if (activeRole === 'driver') {
      navigate('/driver', { replace: true });
    } else {
      navigate('/customer', { replace: true });
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setRegSuccess('');
    setSubmitting(true);

    const chosenRole = normalizeRole(role, 'customer');

    try {
      const res = await API.post('/auth/login', {
        email: email.trim(),
        password,
        role: chosenRole,
        loginAs: chosenRole
      });

      const rawUser = res.data?.user || res.data?.data?.user || null;
      const token = res.data?.token || res.data?.data?.token || '';
      const activeRole = chosenRole;

      persistSessionAndNavigate(rawUser, token, activeRole, email.trim());
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (registering) return;
    setRegError('');
    setRegSuccess('');

    const trimmedName = regName.trim();
    const trimmedGender = regGender.trim();
    const trimmedEmail = regEmail.trim();
    const trimmedPhone = regPhone.trim();

    if (!trimmedName) {
      setRegError('Please enter your name.');
      return;
    }
    if (!trimmedGender) {
      setRegError('Please select your gender.');
      return;
    }
    if (!trimmedEmail) {
      setRegError('Please enter your email address.');
      return;
    }
    if (!trimmedPhone) {
      setRegError('Please enter your phone number.');
      return;
    }
    if (!regPassword) {
      setRegError('Please enter a password.');
      return;
    }
    if (regPassword !== regRetypePassword) {
      setRegError('Passwords do not match. Please retype the same password.');
      return;
    }

    setRegistering(true);
    const payload = {
      name: trimmedName,
      gender: trimmedGender,
      email: trimmedEmail,
      phone: trimmedPhone,
      phoneNumber: trimmedPhone,
      password: regPassword,
      role: 'customer'
    };

    try {
      let res = null;
      const endpoints = ['/auth/register', '/users/register', '/customers/register'];
      let lastErr = null;

      for (const endpoint of endpoints) {
        try {
          res = await API.post(endpoint, payload);
          if (res?.data) break;
        } catch (err) {
          lastErr = err;
          const status = err?.response?.status;
          if (status && status !== 404 && status !== 405) {
            throw err;
          }
        }
      }

      if (!res?.data && lastErr) {
        throw lastErr;
      }

      const rawUser = res?.data?.user || res?.data?.data?.user || {
        name: trimmedName,
        gender: trimmedGender,
        email: trimmedEmail,
        phone: trimmedPhone,
        phoneNumber: trimmedPhone
      };
      const token = res?.data?.token || res?.data?.data?.token || '';

      setRegSuccess('✅ Customer registered successfully! Redirecting...');
      persistSessionAndNavigate(rawUser, token, 'customer', trimmedEmail);
    } catch (err) {
      setRegError(err.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setRegistering(false);
    }
  };

  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotMessage('');
    setLoading(true);

    try {
      const res = await API.post('/auth/forgot-password', { email: forgotEmail.trim() });
      if (res.data.success) {
        setForgotMessage('✅ Temporary password sent to your email! Please check your inbox.');
        setTimeout(() => {
          setShowForgotModal(false);
          setForgotMessage('');
          setForgotEmail('');
        }, 3000);
      }
    } catch (err) {
      setForgotError(err.response?.data?.message || 'Failed to send reset email.');
    } finally {
      setLoading(false);
    }
  };

  const openCustomerRegister = () => {
    setRole('customer');
    setError('');
    setRegError('');
    setRegSuccess('');
    setRegEmail((prev) => prev || email.trim());
    setMode('register');
  };

  const switchToLogin = () => {
    setRegError('');
    setError('');
    setMode('login');
  };

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        <div style={logoContainerStyle}>
          <img
            src={logoImg}
            alt="GetYatra Logo"
            style={logoStyle}
          />
        </div>

        {mode === 'login' ? (
          <>
            <h2 style={{ color: '#0f2942', marginBottom: '6px', fontSize: '1.6rem', fontWeight: '800' }}>
              GetYatra Login
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: '20px' }}>
              Sign in to continue your journey
            </p>

            {regSuccess && <div style={successStyle}>{regSuccess}</div>}
            {error && <div style={errorStyle}>{error}</div>}

            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '12px', textAlign: 'left' }}>
              <div style={{ position: 'relative' }} ref={dropdownRef}>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Select Role
                </label>
                <div
                  onClick={() => setIsOpen(!isOpen)}
                  style={selectHeaderStyle}
                >
                  <span style={{ fontWeight: '600', color: '#0f2942' }}>
                    {roles.find((r) => r.value === role)?.label}
                  </span>
                  <span
                    style={{
                      color: '#0f2942',
                      fontSize: '0.75rem',
                      transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 0.2s'
                    }}
                  >
                    ▼
                  </span>
                </div>

                {isOpen && (
                  <div style={dropdownListStyle}>
                    {roles.map((r) => (
                      <div
                        key={r.value}
                        onClick={() => {
                          setRole(r.value);
                          setIsOpen(false);
                        }}
                        style={{
                          ...dropdownItemStyle,
                          backgroundColor: role === r.value ? '#e0f2fe' : 'transparent',
                          color: role === r.value ? '#0f2942' : '#334155',
                          fontWeight: role === r.value ? '700' : '500'
                        }}
                      >
                        {r.label}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Password
                </label>
                <input
                  type="password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div style={{ textAlign: 'right', marginTop: '-2px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setForgotError('');
                    setForgotMessage('');
                    setForgotEmail(email);
                    setShowForgotModal(true);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#0284c7',
                    fontSize: '0.8rem',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    padding: 0
                  }}
                >
                  Forgot Password?
                </button>
              </div>

              <button type="submit" disabled={submitting} style={buttonStyle}>
                {submitting ? 'Logging in...' : 'Login'}
              </button>
            </form>

            {role === 'customer' && (
              <div style={newCustomerPromptStyle}>
                <span style={{ color: '#475569', fontSize: '0.82rem' }}>
                  New customer? Please register to create an account.
                </span>
                <button
                  type="button"
                  onClick={openCustomerRegister}
                  style={registerLinkBtnStyle}
                >
                  Register
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <h2 style={{ color: '#0f2942', marginBottom: '6px', fontSize: '1.5rem', fontWeight: '800' }}>
              Customer Registration
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: '18px' }}>
              New user? Fill in your details to register as a customer
            </p>

            {regError && <div style={errorStyle}>{regError}</div>}
            {regSuccess && <div style={successStyle}>{regSuccess}</div>}

            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '12px', textAlign: 'left' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Name
                </label>
                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Gender
                </label>
                <select
                  value={regGender}
                  onChange={(e) => setRegGender(e.target.value)}
                  required
                  style={inputStyle}
                >
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Email
                </label>
                <input
                  type="email"
                  placeholder="Enter your email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Phone Number
                </label>
                <input
                  type="tel"
                  placeholder="Enter your phone number"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Password
                </label>
                <input
                  type="password"
                  placeholder="Enter your password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Retype Password
                </label>
                <input
                  type="password"
                  placeholder="Retype password to confirm"
                  value={regRetypePassword}
                  onChange={(e) => setRegRetypePassword(e.target.value)}
                  required
                  style={inputStyle}
                />
                {regRetypePassword && regPassword !== regRetypePassword && (
                  <span style={{ color: '#991b1b', fontSize: '0.75rem', display: 'block', marginTop: '4px' }}>
                    Passwords do not match
                  </span>
                )}
              </div>

              <button type="submit" disabled={registering} style={registerButtonStyle}>
                {registering ? 'Registering...' : 'Register'}
              </button>
            </form>

            <div style={newCustomerPromptStyle}>
              <span style={{ color: '#475569', fontSize: '0.82rem' }}>
                Already registered?
              </span>
              <button
                type="button"
                onClick={switchToLogin}
                style={registerLinkBtnStyle}
              >
                Back to Login
              </button>
            </div>
          </>
        )}
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div style={modalOverlayStyle}>
          <div style={modalContentStyle}>
            <h3 style={{ color: '#0f2942', marginTop: 0 }}>Reset Password</h3>
            <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: '16px' }}>
              Enter your registered email address. We will send you temporary recovery credentials.
            </p>

            {forgotError && <div style={errorStyle}>{forgotError}</div>}
            {forgotMessage && <div style={successStyle}>{forgotMessage}</div>}

            <form onSubmit={handleForgotPasswordSubmit}>
              <div style={{ marginBottom: '14px', textAlign: 'left' }}>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="Enter your registered email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  style={cancelModalButtonStyle}
                >
                  Cancel
                </button>
                <button type="submit" disabled={loading} style={submitModalButtonStyle}>
                  {loading ? 'Sending...' : 'Send Reset Mail'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const containerStyle = {
  minHeight: '100vh',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  background: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
  fontFamily: 'Inter, system-ui, sans-serif',
  padding: '20px'
};
const cardStyle = {
  background: '#ffffff',
  padding: '28px',
  borderRadius: '20px',
  boxShadow: '0 12px 30px -5px rgba(15, 41, 66, 0.15)',
  width: '100%',
  maxWidth: '400px',
  border: '2px solid #0f2942',
  textAlign: 'center'
};
const logoContainerStyle = {
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  width: '130px',
  height: '130px',
  margin: '0 auto 10px auto',
  overflow: 'hidden',
  borderRadius: '50%'
};
const logoStyle = {
  width: '150px',
  height: '150px',
  objectFit: 'cover',
  transform: 'scale(1.15)'
};
const inputStyle = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid #cbd5e1',
  borderRadius: '8px',
  fontSize: '0.85rem',
  boxSizing: 'border-box',
  outline: 'none',
  backgroundColor: '#f8fafc'
};
const selectHeaderStyle = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid #0f2942',
  borderRadius: '8px',
  fontSize: '0.85rem',
  boxSizing: 'border-box',
  backgroundColor: '#f8fafc',
  cursor: 'pointer',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center'
};
const dropdownListStyle = {
  position: 'absolute',
  top: 'calc(100% + 4px)',
  left: 0,
  right: 0,
  backgroundColor: '#ffffff',
  border: '1px solid #0f2942',
  borderRadius: '8px',
  boxShadow: '0 8px 20px rgba(15, 41, 66, 0.15)',
  zIndex: 10,
  overflow: 'hidden'
};
const dropdownItemStyle = {
  padding: '10px 12px',
  fontSize: '0.85rem',
  cursor: 'pointer',
  textAlign: 'left',
  transition: 'background-color 0.15s ease'
};
const buttonStyle = {
  width: '100%',
  padding: '11px',
  background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  fontSize: '0.95rem',
  fontWeight: '700',
  cursor: 'pointer',
  marginTop: '6px'
};
const registerButtonStyle = {
  width: '100%',
  padding: '11px',
  background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  fontSize: '0.95rem',
  fontWeight: '700',
  cursor: 'pointer',
  marginTop: '6px'
};
const newCustomerPromptStyle = {
  marginTop: '16px',
  paddingTop: '14px',
  borderTop: '1px solid #e2e8f0',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '6px'
};
const registerLinkBtnStyle = {
  background: 'none',
  border: 'none',
  color: '#0284c7',
  fontSize: '0.85rem',
  fontWeight: '800',
  cursor: 'pointer',
  padding: 0,
  textDecoration: 'underline'
};
const errorStyle = {
  backgroundColor: '#fee2e2',
  color: '#991b1b',
  padding: '8px',
  borderRadius: '6px',
  fontSize: '0.8rem',
  marginBottom: '12px',
  textAlign: 'left'
};
const successStyle = {
  backgroundColor: '#f0fdf4',
  color: '#166534',
  padding: '8px',
  borderRadius: '6px',
  fontSize: '0.8rem',
  marginBottom: '12px',
  textAlign: 'left'
};
const modalOverlayStyle = {
  position: 'fixed',
  top: 0,
  left: 0,
  width: '100vw',
  height: '100vh',
  backgroundColor: 'rgba(15, 23, 42, 0.6)',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  zIndex: 2000,
  backdropFilter: 'blur(2px)'
};
const modalContentStyle = {
  backgroundColor: '#ffffff',
  padding: '24px',
  borderRadius: '16px',
  width: '100%',
  maxWidth: '400px',
  boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)',
  border: '1px solid #cbd5e1',
  textAlign: 'center'
};
const submitModalButtonStyle = {
  padding: '8px 16px',
  backgroundColor: '#16a34a',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  fontWeight: '700',
  fontSize: '0.85rem',
  cursor: 'pointer'
};
const cancelModalButtonStyle = {
  padding: '8px 16px',
  backgroundColor: '#e2e8f0',
  color: '#475569',
  border: 'none',
  borderRadius: '8px',
  fontWeight: '700',
  fontSize: '0.85rem',
  cursor: 'pointer'
};