import { BrowserRouter as Router, Routes, Route, Link, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Terms from './pages/Terms';
import CustomerDashboard from './pages/CustomerDashboard';
import AdminDashboard from './pages/AdminDashboard';
import DriverDashboard from './pages/DriverDashboard';
import logoImg from './assets/logo.png';
import './App.css';

function ProtectedRoute({ children, allowedRole }) {
  const token = localStorage.getItem('token');
  const userString = localStorage.getItem('user');

  if (!token || !userString) {
    return <Navigate to="/login" replace />;
  }

  try {
    const user = JSON.parse(userString);
    const activeRole = String(
      localStorage.getItem('loggedInRole') ||
        localStorage.getItem('role') ||
        user?.loggedInRole ||
        user?.role ||
        ''
    )
      .toLowerCase()
      .trim();
    const requiredRole = String(allowedRole || '').toLowerCase().trim();

    if (requiredRole && activeRole !== requiredRole) {
      return <Navigate to="/login" replace />;
    }
  } catch (err) {
    console.error('Invalid user data in localStorage:', err);
    return <Navigate to="/login" replace />;
  }

  return children;
}

function Home() {
  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        <div style={logoContainerStyle}>
          <img src={logoImg} alt="GetYatra Logo" style={logoStyle} />
        </div>

        <h1 style={{ color: '#0f2942', marginBottom: '6px', fontSize: '2.2rem', fontWeight: '800' }}>
          GetYatra
        </h1>
        <p style={{ color: '#475569', fontSize: '0.95rem', marginBottom: '25px' }}>
          Your reliable ride-sharing platform. Please review terms to continue:
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Link to="/terms" style={navButtonStyle}>Get Started & View Terms</Link>
        </div>
      </div>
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
  padding: '36px 30px',
  borderRadius: '20px',
  boxShadow: '0 12px 30px -5px rgba(15, 41, 66, 0.15)',
  width: '100%',
  maxWidth: '400px',
  textAlign: 'center',
  border: '2px solid #0f2942'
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

const navButtonStyle = {
  display: 'block',
  padding: '12px 20px',
  color: 'white',
  textDecoration: 'none',
  borderRadius: '8px',
  fontWeight: '700',
  fontSize: '0.95rem',
  background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
  boxShadow: '0 4px 10px rgba(234, 88, 12, 0.3)'
};

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/login" element={<Login />} />

        <Route
          path="/customer"
          element={
            <ProtectedRoute allowedRole="customer">
              <CustomerDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRole="admin">
              <AdminDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/driver"
          element={
            <ProtectedRoute allowedRole="driver">
              <DriverDashboard />
            </ProtectedRoute>
          }
        />
      </Routes>
    </Router>
  );
}