import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../services/api';
import socket from '../services/socket';
import logoImg from '../assets/logo.png';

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

export default function AdminDashboard() {
  const [adminUser, setAdminUser] = useState(null);
  const [activeTab, setActiveTab] = useState('drivers');
  const [drivers, setDrivers] = useState([]);
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const [editingDriverId, setEditingDriverId] = useState(null);
  const [name, setName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [nationality, setNationality] = useState('Indian');
  const [email, setEmail] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [languages, setLanguages] = useState('Kannada, English, Hindi');
  const [city, setCity] = useState('Bangalore');
  const [driverType, setDriverType] = useState('Professional Driver');
  const [perKmRate, setPerKmRate] = useState('20');
  const [perHourRate, setPerHourRate] = useState('90');
  const [password, setPassword] = useState('');

  const [pictureFile, setPictureFile] = useState(null);
  const [licenceFile, setLicenceFile] = useState(null);
  const [policeFile, setPoliceFile] = useState(null);

  const [selectedDriver, setSelectedDriver] = useState(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState('');
  const [docPreviewTitle, setDocPreviewTitle] = useState('');
  const [docPreviewIsPdf, setDocPreviewIsPdf] = useState(false);

  const navigate = useNavigate();

  const fetchDrivers = useCallback(async () => {
    try {
      const res = await API.get('/admin/drivers');
      if (Array.isArray(res.data)) {
        setDrivers(res.data);
      }
    } catch (err) {
      console.error('Failed to load drivers:', err);
    }
  }, []);

  const fetchRides = useCallback(async () => {
    try {
      const res = await API.get('/admin/rides');
      if (Array.isArray(res.data)) {
        setRides(res.data);
      }
    } catch (err) {
      console.error('Failed to load rides:', err);
    }
  }, []);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (!storedUser) {
      navigate('/login');
      return;
    }

    try {
      const parsed = JSON.parse(storedUser);
      setAdminUser(parsed);
      fetchDrivers();
      fetchRides();
    } catch {
      localStorage.removeItem('user');
      navigate('/login');
      return;
    }

    const handleRefresh = () => {
      fetchDrivers();
      fetchRides();
    };

    socket.on('driverStatusChanged', handleRefresh);
    socket.on('rideUpdate', handleRefresh);
    socket.on('rideCompleted', handleRefresh);

    return () => {
      socket.off('driverStatusChanged', handleRefresh);
      socket.off('rideUpdate', handleRefresh);
      socket.off('rideCompleted', handleRefresh);
    };
  }, [navigate, fetchDrivers, fetchRides]);

  const resetForm = () => {
    setEditingDriverId(null);
    setName('');
    setContactNumber('');
    setNationality('Indian');
    setEmail('');
    setExperienceYears('');
    setLanguages('Kannada, English, Hindi');
    setCity('Bangalore');
    setDriverType('Professional Driver');
    setPerKmRate('20');
    setPerHourRate('90');
    setPassword('');
    setPictureFile(null);
    setLicenceFile(null);
    setPoliceFile(null);
  };

  const handleStartEdit = (drv) => {
    setEditingDriverId(drv._id || drv.id);
    setName(drv.name || '');
    setContactNumber(drv.contactNumber || '');
    setNationality(drv.nationality || 'Indian');
    setEmail(drv.email || '');
    setExperienceYears(drv.experienceYears || '');
    setLanguages(drv.languages || 'Kannada, English, Hindi');
    setCity(drv.city || 'Bangalore');
    setDriverType(drv.driverType || 'Professional Driver');
    setPerKmRate(drv.perKmRate ? String(drv.perKmRate) : '20');
    setPerHourRate(drv.perHourRate ? String(drv.perHourRate) : '90');
    setPassword('');
    setPictureFile(null);
    setLicenceFile(null);
    setPoliceFile(null);
    setStatusMessage('');
    setErrorMessage('');
    setActiveTab('drivers');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveDriver = async (e) => {
    e.preventDefault();
    setStatusMessage('');
    setErrorMessage('');

    if (!name.trim() || !contactNumber.trim() || !email.trim()) {
      setErrorMessage('Please enter Driver Name, Contact Number, and Email Address.');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('name', name.trim());
      formData.append('contactNumber', contactNumber.trim());
      formData.append('nationality', nationality.trim() || 'Indian');
      formData.append('email', email.trim());
      formData.append('experienceYears', experienceYears);
      formData.append('languages', languages);
      formData.append('city', city);
      formData.append('driverType', driverType);
      formData.append('perKmRate', perKmRate || '20');
      formData.append('perHourRate', perHourRate || '90');
      if (password.trim()) {
        formData.append('password', password.trim());
      }
      if (pictureFile) formData.append('picture', pictureFile);
      if (licenceFile) formData.append('licenceProof', licenceFile);
      if (policeFile) formData.append('policeVerification', policeFile);

      if (editingDriverId) {
        const res = await API.put(`/admin/drivers/${editingDriverId}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        setStatusMessage(res.data?.message || 'Driver updated successfully!');
      } else {
        const res = await API.post('/admin/drivers', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        setStatusMessage(res.data?.message || 'Driver registered successfully!');
      }

      resetForm();
      await fetchDrivers();
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Failed to save driver details.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteDriver = async (drvId) => {
    setStatusMessage('');
    setErrorMessage('');
    try {
      await API.delete(`/admin/drivers/${drvId}`);
      setStatusMessage('Driver deleted successfully.');
      if (editingDriverId === drvId) {
        resetForm();
      }
      if (selectedDriver && (selectedDriver._id || selectedDriver.id) === drvId) {
        setSelectedDriver(null);
      }
      await fetchDrivers();
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Failed to delete driver.');
    }
  };

  const handleOpenDocument = (docPath, label) => {
    if (!docPath) return;
    const fullUrl = docPath.startsWith('http')
      ? docPath
      : `http://localhost:5000${docPath.startsWith('/') ? '' : '/'}${docPath}`;
    setDocPreviewTitle(label);
    setDocPreviewUrl(fullUrl);
    setDocPreviewIsPdf(docPath.toLowerCase().endsWith('.pdf'));
  };

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  const getAvatarUrl = (drv) => {
    if (!drv?.picture) return 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png';
    if (drv.picture.startsWith('http')) return drv.picture;
    return `http://localhost:5000${drv.picture.startsWith('/') ? '' : '/'}${drv.picture}`;
  };

  const totalRides = rides.length;
  const completedRides = rides.filter((r) => r.status === 'completed').length;
  const activeRides = rides.filter((r) =>
    ['assigned', 'accepted', 'ongoing', 'started'].includes(r.status)
  ).length;
  const totalRevenue = rides
    .filter((r) => r.status !== 'rejected')
    .reduce((sum, r) => sum + (Number(r.fare) || 0), 0);
  const activeDutyDrivers = drivers.filter((d) => d.isAvailable !== false).length;

  return (
    <div style={pageWrapperStyle}>
      <header style={headerStyle}>
        <div style={headerLeftStyle}>
          <div style={brandGroupStyle}>
            <img src={logoImg} alt="GetYatra" style={logoImgStyle} />
            <h1 style={brandTitleStyle}>
              <span style={{ color: THEME.brandOrange }}>Get</span>
              <span style={{ color: THEME.brandNavy }}>Yatra</span>{' '}
              <span style={{ color: THEME.navyText, fontWeight: '700' }}>Admin Portal</span>
            </h1>
          </div>

          <nav style={navPillGroupStyle}>
            {[
              { id: 'drivers', label: `Drivers (${drivers.length})` },
              { id: 'insight', label: 'Insight' },
              { id: 'profile', label: 'Profile' }
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setStatusMessage('');
                    setErrorMessage('');
                    if (tab.id === 'drivers') fetchDrivers();
                    if (tab.id === 'insight') fetchRides();
                  }}
                  style={{
                    ...navPillBtnStyle,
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

        <div style={adminChipStyle}>
          <span style={adminDotStyle} />
          <span>{adminUser?.name || adminUser?.email || 'Admin'}</span>
        </div>
      </header>

      <main style={mainContainerStyle}>
        {statusMessage && <div style={successBannerStyle}>{statusMessage}</div>}
        {errorMessage && <div style={errorBannerStyle}>{errorMessage}</div>}

        {activeTab === 'drivers' && (
          <>
            <section style={cardStyle}>
              <div style={cardTopBarStyle} />
              <div style={cardBodyStyle}>
                <div style={cardHeaderRowStyle}>
                  <div>
                    <h2 style={sectionTitleStyle}>
                      {editingDriverId ? 'Edit Driver Details' : 'Add New Driver'}
                    </h2>
                    <p style={sectionSubtitleStyle}>
                      Verified onboarding &amp; rate configuration for GetYatra drivers.
                    </p>
                  </div>
                  {editingDriverId && (
                    <button type="button" onClick={resetForm} style={secondaryBtnStyle}>
                      Cancel Edit
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveDriver} style={formStackStyle}>
                  <input
                    type="text"
                    placeholder="Driver Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    style={inputStyle}
                    required
                  />

                  <input
                    type="text"
                    placeholder="Contact Number"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    style={inputStyle}
                    required
                  />

                  <input
                    type="text"
                    placeholder="Nationality"
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                    style={inputStyle}
                  />

                  <input
                    type="email"
                    placeholder="Email Address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    style={inputStyle}
                    required
                  />

                  <input
                    type="text"
                    placeholder="Experience Years"
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    style={inputStyle}
                  />

                  <input
                    type="text"
                    placeholder="Languages (e.g. Kannada, English, Hindi)"
                    value={languages}
                    onChange={(e) => setLanguages(e.target.value)}
                    style={inputStyle}
                  />

                  <input
                    type="text"
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    style={inputStyle}
                  />

                  <input
                    type="text"
                    placeholder="Driver Type"
                    value={driverType}
                    onChange={(e) => setDriverType(e.target.value)}
                    style={inputStyle}
                  />

                  <div style={twoColGridStyle}>
                    <div>
                      <label style={fieldLabelStyle}>Per KM Rate (₹)</label>
                      <input
                        type="number"
                        value={perKmRate}
                        onChange={(e) => setPerKmRate(e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={fieldLabelStyle}>Per Hour Rate (₹)</label>
                      <input
                        type="number"
                        value={perHourRate}
                        onChange={(e) => setPerHourRate(e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={fieldLabelStyle}>Password</label>
                    <input
                      type="password"
                      placeholder={
                        editingDriverId
                          ? 'Leave blank to keep existing password'
                          : 'Set driver password (default: default123)'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      style={inputStyle}
                    />
                  </div>

                  <div style={fileUploadBlockStyle}>
                    <label style={fieldLabelStyle}>Driver Picture *</label>
                    <label style={filePickerBtnStyle}>
                      <span>{pictureFile ? pictureFile.name : 'Choose Driver Picture *'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setPictureFile(e.target.files?.[0] || null)}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </div>

                  <div style={fileUploadBlockStyle}>
                    <label style={fieldLabelStyle}>Licence Proof Image *</label>
                    <label style={filePickerBtnStyle}>
                      <span>{licenceFile ? licenceFile.name : 'Choose Licence Proof *'}</span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => setLicenceFile(e.target.files?.[0] || null)}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </div>

                  <div style={fileUploadBlockStyle}>
                    <label style={fieldLabelStyle}>Police Verification Report (PDF) *</label>
                    <label style={filePickerBtnStyle}>
                      <span>
                        {policeFile ? policeFile.name : 'Choose Police Verification PDF *'}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        onChange={(e) => setPoliceFile(e.target.files?.[0] || null)}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </div>

                  <div style={fareHighlightBoxStyle}>
                    <span style={fareHighlightLabelStyle}>Default Driver Rates</span>
                    <span style={fareHighlightValueStyle}>
                      ₹{perKmRate || 20}/km • ₹{perHourRate || 90}/hr
                    </span>
                  </div>

                  <button type="submit" disabled={loading} style={submitAmberBtnStyle}>
                    {loading
                      ? 'Saving Driver...'
                      : editingDriverId
                        ? 'Update Driver'
                        : 'Verify & Add Driver'}
                  </button>
                </form>
              </div>
            </section>

            <section style={{ ...cardStyle, marginTop: '22px' }}>
              <div style={cardTopBarStyle} />
              <div style={cardBodyStyle}>
                <h2 style={sectionTitleStyle}>Registered Drivers ({drivers.length})</h2>

                {drivers.length === 0 ? (
                  <p style={emptyStateStyle}>No registered drivers found yet.</p>
                ) : (
                  <div style={driverListStyle}>
                    {drivers.map((drv, idx) => {
                      const drvId = drv._id || drv.id || idx;
                      const isDutyOn = drv.isAvailable !== false;
                      return (
                        <div key={drvId} style={driverRowCardStyle}>
                          <div style={driverRowLeftStyle}>
                            <img
                              src={getAvatarUrl(drv)}
                              alt={drv.name || 'Driver'}
                              style={driverAvatarStyle}
                            />
                            <div>
                              <div style={driverNameBadgeRowStyle}>
                                <strong style={driverNameStyle}>
                                  {drv.name || 'Unnamed Driver'}
                                </strong>
                                <span
                                  style={{
                                    ...verifiedBadgeStyle,
                                    backgroundColor: isDutyOn ? THEME.greenBadgeBg : '#f1f5f9',
                                    color: isDutyOn ? THEME.greenBadgeText : THEME.mutedText
                                  }}
                                >
                                  {isDutyOn ? 'VERIFIED' : 'OFF DUTY'}
                                </span>
                              </div>
                              <div style={ratingSubStyle}>
                                <span style={{ color: THEME.amberText, fontWeight: '700' }}>
                                  ★ {drv.rating || '4.8'} rating
                                </span>
                                {drv.city ? ` • ${drv.city}` : ''}
                              </div>
                              <div style={contactMetaStyle}>
                                {drv.email || 'No email'} |{' '}
                                {drv.contactNumber || drv.phone || 'No phone'}
                              </div>
                            </div>
                          </div>

                          <div style={actionGroupStyle}>
                            <button
                              type="button"
                              onClick={() => setSelectedDriver(drv)}
                              style={viewBtnStyle}
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEdit(drv)}
                              style={editBtnStyle}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDriver(drvId)}
                              style={deleteBtnStyle}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {activeTab === 'insight' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h2 style={sectionTitleStyle}>Platform Insights &amp; Ride Activity</h2>
              <p style={sectionSubtitleStyle}>
                Overview of driver availability, trip volume, and ride fares across GetYatra.
              </p>

              <div style={statsGridStyle}>
                <div style={statCardStyle}>
                  <div style={statLabelStyle}>Total Drivers</div>
                  <div style={statValueStyle}>{drivers.length}</div>
                </div>
                <div style={statCardStyle}>
                  <div style={statLabelStyle}>On Duty Drivers</div>
                  <div style={{ ...statValueStyle, color: THEME.primaryGreen }}>
                    {activeDutyDrivers}
                  </div>
                </div>
                <div style={statCardStyle}>
                  <div style={statLabelStyle}>Active Rides</div>
                  <div style={{ ...statValueStyle, color: THEME.primaryBlue }}>{activeRides}</div>
                </div>
                <div style={fareHighlightBoxStyle}>
                  <span style={fareHighlightLabelStyle}>
                    Completed: {completedRides}/{totalRides} • Gross Fare
                  </span>
                  <span style={fareHighlightValueStyle}>₹{totalRevenue}</span>
                </div>
              </div>

              <h3 style={subHeadingStyle}>Recent Rides ({rides.length})</h3>
              {rides.length === 0 ? (
                <p style={emptyStateStyle}>No ride records available yet.</p>
              ) : (
                <div style={rideListStyle}>
                  {rides.map((ride) => (
                    <div key={ride._id || ride.id} style={rideRowStyle}>
                      <div>
                        <strong style={driverNameStyle}>
                          {ride.pickup || 'Pickup'} → {ride.destination || 'Destination'}
                        </strong>
                        <div style={contactMetaStyle}>
                          Driver: {ride.driver?.name || 'Unassigned'} • Customer:{' '}
                          {ride.customer?.name || ride.customer?.email || 'Guest'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={fareHighlightValueStyle}>₹{ride.fare || 0}</div>
                        <span style={statusTagStyle}>{ride.status || 'assigned'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'profile' && (
          <section style={cardStyle}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <h2 style={sectionTitleStyle}>Admin Account Profile</h2>
              <p style={sectionSubtitleStyle}>
                Signed in administrator session details and security controls.
              </p>

              <div style={profileBoxStyle}>
                <p style={profileLineStyle}>
                  <strong>Name:</strong> {adminUser?.name || 'GetYatra Admin'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Email:</strong> {adminUser?.email || 'soniyasonu2308@gmail.com'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Role:</strong> {adminUser?.role || 'admin'}
                </p>
              </div>

              <button type="button" onClick={handleLogout} style={logoutBtnStyle}>
                Logout
              </button>
            </div>
          </section>
        )}
      </main>

      {selectedDriver && (
        <div style={modalBackdropStyle} onClick={() => setSelectedDriver(null)}>
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={modalHeaderStyle}>
                <h3 style={sectionTitleStyle}>{selectedDriver.name || 'Driver Profile'}</h3>
                <button
                  type="button"
                  onClick={() => setSelectedDriver(null)}
                  style={closeModalBtnStyle}
                >
                  ✕
                </button>
              </div>

              <div style={modalMetaGridStyle}>
                <p style={profileLineStyle}>
                  <strong>Email:</strong> {selectedDriver.email || 'N/A'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Phone:</strong>{' '}
                  {selectedDriver.contactNumber || selectedDriver.phone || 'N/A'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Nationality:</strong> {selectedDriver.nationality || 'Indian'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Experience:</strong>{' '}
                  {selectedDriver.experienceYears ? `${selectedDriver.experienceYears} yrs` : 'N/A'}
                </p>
                <p style={profileLineStyle}>
                  <strong>City:</strong> {selectedDriver.city || 'Bangalore'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Languages:</strong> {selectedDriver.languages || 'N/A'}
                </p>
                <p style={profileLineStyle}>
                  <strong>Rates:</strong> ₹{selectedDriver.perKmRate || 20}/km • ₹
                  {selectedDriver.perHourRate || 90}/hr
                </p>
              </div>

              <div style={docButtonsRowStyle}>
                {selectedDriver.licenceProof && (
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenDocument(selectedDriver.licenceProof, 'Licence Proof Document')
                    }
                    style={secondaryBtnStyle}
                  >
                    View Licence Proof
                  </button>
                )}
                {selectedDriver.policeVerification && (
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenDocument(
                        selectedDriver.policeVerification,
                        'Police Verification Report'
                      )
                    }
                    style={secondaryBtnStyle}
                  >
                    View Police Verification
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {docPreviewUrl && (
        <div style={modalBackdropStyle} onClick={() => setDocPreviewUrl('')}>
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <div style={cardTopBarStyle} />
            <div style={cardBodyStyle}>
              <div style={modalHeaderStyle}>
                <h3 style={sectionTitleStyle}>{docPreviewTitle}</h3>
                <button
                  type="button"
                  onClick={() => setDocPreviewUrl('')}
                  style={closeModalBtnStyle}
                >
                  ✕
                </button>
              </div>

              {docPreviewIsPdf ? (
                <iframe
                  title={docPreviewTitle}
                  src={docPreviewUrl}
                  style={{
                    width: '100%',
                    height: '420px',
                    border: `1px solid ${THEME.borderLight}`,
                    borderRadius: '8px'
                  }}
                />
              ) : (
                <img
                  src={docPreviewUrl}
                  alt={docPreviewTitle}
                  style={{
                    width: '100%',
                    maxHeight: '420px',
                    objectFit: 'contain',
                    borderRadius: '8px'
                  }}
                />
              )}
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

const brandTitleStyle = {
  margin: 0,
  fontSize: '1.75rem',
  fontWeight: '800',
  lineHeight: 1.15,
  whiteSpace: 'nowrap',
  letterSpacing: '-0.02em'
};

const navPillGroupStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexWrap: 'wrap'
};

const navPillBtnStyle = {
  padding: '7px 14px',
  borderRadius: '8px',
  border: '1px solid',
  fontSize: '0.86rem',
  fontWeight: '700',
  cursor: 'pointer'
};

const adminChipStyle = {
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

const adminDotStyle = {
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

const cardHeaderRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: '12px',
  marginBottom: '18px'
};

const sectionTitleStyle = {
  margin: 0,
  fontSize: '1.3rem',
  fontWeight: '800',
  color: THEME.navyText
};

const sectionSubtitleStyle = {
  margin: '4px 0 0 0',
  fontSize: '0.9rem',
  color: THEME.mutedText
};

const subHeadingStyle = {
  margin: '22px 0 12px 0',
  fontSize: '1.05rem',
  fontWeight: '700',
  color: THEME.navyText
};

const formStackStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '12px'
};

const twoColGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: '12px'
};

const fieldLabelStyle = {
  display: 'block',
  fontSize: '0.85rem',
  fontWeight: '700',
  color: THEME.navyText,
  marginBottom: '6px'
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

const fileUploadBlockStyle = {
  display: 'flex',
  flexDirection: 'column'
};

const filePickerBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '12px 14px',
  borderRadius: '8px',
  backgroundColor: THEME.navyText,
  color: '#ffffff',
  fontWeight: '700',
  fontSize: '0.9rem',
  cursor: 'pointer'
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

const fareHighlightLabelStyle = {
  fontWeight: '700',
  color: THEME.navyText,
  fontSize: '0.9rem'
};

const fareHighlightValueStyle = {
  fontWeight: '800',
  color: THEME.amberText,
  fontSize: '1.05rem'
};

const submitAmberBtnStyle = {
  backgroundColor: '#ea580c',
  color: '#ffffff',
  border: 'none',
  borderRadius: '8px',
  padding: '12px 18px',
  fontWeight: '700',
  fontSize: '0.95rem',
  cursor: 'pointer',
  alignSelf: 'flex-start'
};

const secondaryBtnStyle = {
  backgroundColor: THEME.softSurface,
  color: THEME.navyText,
  border: `1px solid ${THEME.borderInput}`,
  borderRadius: '8px',
  padding: '8px 14px',
  fontWeight: '700',
  fontSize: '0.85rem',
  cursor: 'pointer'
};

const driverListStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  marginTop: '14px'
};

const driverRowCardStyle = {
  border: `1px solid ${THEME.borderLight}`,
  backgroundColor: THEME.softSurface,
  borderRadius: '10px',
  padding: '14px 16px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: '12px'
};

const driverRowLeftStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '14px'
};

const driverAvatarStyle = {
  width: '50px',
  height: '50px',
  borderRadius: '50%',
  objectFit: 'cover',
  border: `2px solid ${THEME.borderLight}`
};

const driverNameBadgeRowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexWrap: 'wrap'
};

const driverNameStyle = {
  color: THEME.navyText,
  fontSize: '1rem'
};

const verifiedBadgeStyle = {
  fontSize: '0.72rem',
  fontWeight: '800',
  padding: '2px 8px',
  borderRadius: '6px',
  letterSpacing: '0.3px'
};

const ratingSubStyle = {
  fontSize: '0.82rem',
  color: THEME.mutedText,
  marginTop: '3px'
};

const contactMetaStyle = {
  fontSize: '0.82rem',
  color: THEME.mutedText,
  marginTop: '3px'
};

const actionGroupStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px'
};

const viewBtnStyle = {
  backgroundColor: '#1e293b',
  color: '#ffffff',
  border: 'none',
  borderRadius: '7px',
  padding: '7px 13px',
  fontWeight: '700',
  fontSize: '0.82rem',
  cursor: 'pointer'
};

const editBtnStyle = {
  backgroundColor: THEME.primaryBlue,
  color: '#ffffff',
  border: 'none',
  borderRadius: '7px',
  padding: '7px 13px',
  fontWeight: '700',
  fontSize: '0.82rem',
  cursor: 'pointer'
};

const deleteBtnStyle = {
  backgroundColor: THEME.dangerRed,
  color: '#ffffff',
  border: 'none',
  borderRadius: '7px',
  padding: '7px 13px',
  fontWeight: '700',
  fontSize: '0.82rem',
  cursor: 'pointer'
};

const statsGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
  gap: '12px',
  marginTop: '14px'
};

const statCardStyle = {
  backgroundColor: THEME.softSurface,
  border: `1px solid ${THEME.borderLight}`,
  borderRadius: '10px',
  padding: '14px 16px'
};

const statLabelStyle = {
  fontSize: '0.8rem',
  fontWeight: '700',
  color: THEME.mutedText
};

const statValueStyle = {
  fontSize: '1.4rem',
  fontWeight: '800',
  color: THEME.navyText,
  marginTop: '4px'
};

const rideListStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '10px'
};

const rideRowStyle = {
  border: `1px solid ${THEME.borderLight}`,
  backgroundColor: THEME.softSurface,
  borderRadius: '10px',
  padding: '12px 16px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px'
};

const statusTagStyle = {
  display: 'inline-block',
  marginTop: '4px',
  backgroundColor: THEME.greenBadgeBg,
  color: THEME.greenBadgeText,
  fontSize: '0.75rem',
  fontWeight: '700',
  padding: '2px 8px',
  borderRadius: '999px'
};

const profileBoxStyle = {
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

const successBannerStyle = {
  backgroundColor: THEME.greenBadgeBg,
  color: THEME.greenBadgeText,
  border: '1px solid #86efac',
  borderRadius: '10px',
  padding: '12px 16px',
  fontWeight: '700',
  marginBottom: '16px'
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

const emptyStateStyle = {
  color: THEME.mutedText,
  fontSize: '0.92rem',
  marginTop: '10px'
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
  maxWidth: '560px',
  backgroundColor: THEME.cardBg,
  borderRadius: '14px',
  border: `1px solid ${THEME.borderLight}`,
  overflow: 'hidden',
  boxShadow: '0 16px 40px rgba(15, 41, 66, 0.18)'
};

const modalHeaderStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: '12px'
};

const closeModalBtnStyle = {
  background: 'transparent',
  border: 'none',
  fontSize: '1.1rem',
  fontWeight: '700',
  color: THEME.mutedText,
  cursor: 'pointer'
};

const modalMetaGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: '6px'
};

const docButtonsRowStyle = {
  display: 'flex',
  gap: '10px',
  flexWrap: 'wrap',
  marginTop: '16px'
};