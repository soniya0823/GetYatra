import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import logoImg from '../assets/logo.png';

export default function Terms() {
  const [accepted, setAccepted] = useState(false);
  const navigate = useNavigate();

  const handleProceed = () => {
    if (accepted) {
      navigate('/login');
    }
  };

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        {/* Logo Container */}
        <div style={logoContainerStyle}>
          <img src={logoImg} alt="GetYatra Logo" style={logoStyle} />
        </div>

        <h2 style={{ color: '#0f2942', marginBottom: '4px', fontSize: '1.4rem', fontWeight: '800' }}>
          Terms & Platform Guidelines
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.8rem', marginBottom: '14px', lineHeight: '1.5' }}>
          Please review GetYatra rules, encryption standards, and policies below:
        </p>

        {/* Scrollable Terms Content Box */}
        <div style={termsBoxStyle}>
          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>1. Platform Overview & Scope</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>GetYatra operates as an advanced, full-stack temporary driver-on-demand and ride-sharing ecosystem.</li>
            <li>The platform bridges customers, verified professional/commercial drivers, and system administrators via robust MERN architecture.</li>
            <li>Real-time Socket.io event streams and secure Node.js backend pipelines connect all participants.</li>
            <li>Accessing or registering on GetYatra signifies explicit agreement to comply with these terms, security protocols, and operational guidelines.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>2. User Roles, Profiles & Responsibilities</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li><strong>Customers:</strong> Authorized to book rides instantly, specify pickup and destination milestones, view driver details (languages spoken, operating city, driver type, ratings), track trips live, and rate completed journeys.</li>
            <li><strong>Drivers:</strong> Required to maintain accurate profile data, manage availability toggles, accept live ride requests via Socket.io channels, coordinate milestone tracking, and maintain professional conduct.</li>
            <li><strong>Administrators (Super Admins):</strong> Empowered to oversee driver onboarding, review operational analytics and ride insights via the admin dashboard, and perform rigorous credential validation.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>3. Advanced Security & AES-256-CBC Document Encryption</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>All uploaded legal documents—specifically driver pictures, driving license proofs, and mandatory police verification PDF documents—are processed via multer middleware.</li>
            <li>Files are securely encrypted using military-grade AES-256-CBC encryption algorithms prior to persistent server storage.</li>
            <li>Encrypted documents are strictly protected behind authorization middleware (`verifyAdminMobile`).</li>
            <li>Decryption occurs exclusively on-the-fly when requested by authenticated, verified administrators through secure API endpoints.</li>
            <li>Unauthorized extraction, tampering, or bypassing of encryption protocols constitutes a material breach of platform security.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>4. Mandatory Police Verification & Background Audits</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>Safety and transparency form the bedrock of the GetYatra ecosystem.</li>
            <li>Every prospective driver must undergo comprehensive background checks and submit an official, authentic Police Verification Report in PDF format.</li>
            <li>Administrators verify these background reports against legal identifiers during onboarding.</li>
            <li>Submission of forged, altered, or fraudulent police records or driving credentials results in instant account termination and permanent blacklisting.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>5. Dynamic Pricing, Rates & Financial Transactions</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>GetYatra implements flexible, transparent dynamic pricing models configured per driver or trip parameters.</li>
            <li>Fares are calculated based on specialized per-kilometer rates (e.g., standard baseline ₹20/km) or hourly engagement rates (e.g., ₹150/hour).</li>
            <li>Customers agree to pay calculated fares upon trip completion through supported payment integrations (such as UPI).</li>
            <li>Drivers acknowledge that fare structures and platform commissions are regulated by administrative oversight.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>6. Universal Password Recovery & Authentication Security</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>Authentication across all roles (Customer, Driver, Admin) is secured via JWT sessions, rate-limiting rules, and input sanitization layers.</li>
            <li>Lost credentials trigger a universal forgot-password recovery endpoint.</li>
            <li>The system generates a secure, randomized temporary password (prefixed with 'Reset@') dispatched dynamically via Nodemailer SMTP integration to the user's registered email address.</li>
            <li>Users are strictly advised to immediately modify temporary passwords upon initial login via profile settings.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>7. Real-Time Tracking, Geolocation & Socket.io Data</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>Active location permissions, GPS telemetry, and Socket.io tracking streams are mandatory during ongoing and active trips.</li>
            <li>These data exchanges ensure accurate vehicle dispatching and live coordinate synchronization between driver and customer devices.</li>
            <li>Users consent to the collection and real-time broadcast of transactional location coordinates solely for transportation fulfillment.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>8. Prohibited Conduct, Restrictions & Termination</h4>
          <ul style={{ margin: '0 0 10px 0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>Users are strictly prohibited from engaging in abusive behavior, harassment, discrimination, or credential sharing.</li>
            <li>Unauthorized data scraping, reverse-engineering encryption mechanisms, or compromising server rate limiters is forbidden.</li>
            <li>Violations lead to immediate account suspension, revocation of access rights, and forfeiture of pending balances.</li>
          </ul>

          <h4 style={{ color: '#0f2942', margin: '0 0 4px 0', fontSize: '0.9rem' }}>9. Limitation of Liability & Dispute Resolution</h4>
          <ul style={{ margin: '0', paddingLeft: '16px', fontSize: '0.78rem', color: '#334155', textAlign: 'left', lineHeight: '1.5' }}>
            <li>GetYatra acts as an intermediary technology platform connecting independent users and drivers.</li>
            <li>While rigorous police verification and AES-256-CBC encryption are enforced, the platform disclaims liability for unforeseen third-party transit incidents or force majeure events.</li>
            <li>Disputes shall be governed under local jurisdictional frameworks centered around the platform's operational base.</li>
          </ul>
        </div>

        {/* Checkbox Agreement */}
        <div style={checkboxContainerStyle}>
          <input
            type="checkbox"
            id="acceptTerms"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#ea580c' }}
          />
          <label htmlFor="acceptTerms" style={{ fontSize: '0.8rem', color: '#0f2942', fontWeight: '600', cursor: 'pointer', lineHeight: '1.5' }}>
            I accept the Terms and Conditions agreement
          </label>
        </div>

        {/* Proceed Button */}
        <button
          onClick={handleProceed}
          disabled={!accepted}
          style={{
            ...buttonStyle,
            opacity: accepted ? 1 : 0.6,
            cursor: accepted ? 'pointer' : 'not-allowed'
          }}
        >
          Proceed to Login Portal
        </button>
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
  padding: '24px 26px',
  borderRadius: '20px',
  boxShadow: '0 12px 30px -5px rgba(15, 41, 66, 0.15)',
  width: '100%',
  maxWidth: '460px',
  border: '2px solid #0f2942',
  textAlign: 'center'
};

const logoContainerStyle = {
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  width: '100px',
  height: '100px',
  margin: '0 auto 6px auto',
  overflow: 'hidden',
  borderRadius: '50%'
};

const logoStyle = {
  width: '120px',
  height: '120px',
  objectFit: 'cover',
  transform: 'scale(1.15)'
};

const termsBoxStyle = {
  maxHeight: '220px',
  overflowY: 'auto',
  backgroundColor: '#f8fafc',
  border: '1px solid #cbd5e1',
  borderRadius: '8px',
  padding: '12px 14px',
  textAlign: 'left',
  marginBottom: '12px',
  lineHeight: '1.5'
};

const checkboxContainerStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  marginBottom: '14px',
  textAlign: 'left'
};

const buttonStyle = {
  width: '100%',
  padding: '11px',
  background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  fontSize: '0.9rem',
  fontWeight: '700'
};