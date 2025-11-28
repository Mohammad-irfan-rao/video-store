import React, { useState } from 'react';
import CameraPlayer from './CameraPlayer';
import AIDetectDemo from './AIDetectDemo';
import VirtualStudioSmart from './VirtualStudioSmart';
import './App.css';

function App() {
  const [activeTab, setActiveTab] = useState('live'); // 'live' | 'ai' | 'virtual-studio'
  const [rtspInput, setRtspInput] = useState('');
  const [cameras, setCameras] = useState([]);

  const addCamera = (e) => {
    e.preventDefault();
    if (!rtspInput.trim()) return;
    setCameras((prev) => [...prev, rtspInput.trim()]);
    setRtspInput('');
  };

  const removeCamera = (index) => {
    setCameras((prev) => prev.filter((_, idx) => idx !== index));
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-content">
          <div className="header-title">
            <h1>
              {activeTab === 'live' 
                ? 'Live Camera Stream' 
                : activeTab === 'ai' 
                ? 'AI Product Identification (POC)' 
                : 'Virtual Studio Smart'}
            </h1>
            <p className="subtitle">
              {activeTab === 'live'
                ? 'Real-time RTSP Camera Monitoring System'
                : activeTab === 'ai'
                ? 'Hover to magnify products and see AI-driven details'
                : 'Virtual studio with smart object detection and positioning'}
            </p>
          </div>
          <div className="header-badge">
            <span className="status-dot"></span>
            <span>{activeTab === 'live' ? 'Live' : activeTab === 'ai' ? 'POC' : 'Virtual Studio'}</span>
          </div>
        </div>
        <div className="tabs">
          <button
            className={`tab ${activeTab === 'live' ? 'active' : ''}`}
            onClick={() => setActiveTab('live')}
          >
            1) Current — Live Camera Stream
          </button>
          <button
            className={`tab ${activeTab === 'ai' ? 'active' : ''}`}
            onClick={() => setActiveTab('ai')}
          >
            2) AI Detect (Hover for price & details)
          </button>
          <button
            className={`tab ${activeTab === 'virtual-studio' ? 'active' : ''}`}
            onClick={() => setActiveTab('virtual-studio')}
          >
            3) Virtual Studio Smart
          </button>
        </div>
      </header>

      <main className={`app-main ${activeTab === 'virtual-studio' ? 'fullscreen' : ''}`}>
        {activeTab === 'live' ? (
          <>
            <div className="add-camera-section">
              <form onSubmit={addCamera} className="camera-form">
                <div className="input-group">
                  <input
                    type="text"
                    value={rtspInput}
                    onChange={(e) => setRtspInput(e.target.value)}
                    className="rtsp-input"
                    placeholder="Enter RTSP URL (e.g., rtsp://user:pass@192.168.1.64:554/stream)"
                  />
                  <button type="submit" className="add-button">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="12" y1="5" x2="12" y2="19"></line>
                      <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                    Add Camera
                  </button>
                </div>
              </form>
            </div>

            {cameras.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">
                  <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                  </svg>
                </div>
                <h3>No cameras added yet</h3>
                <p>Add an RTSP camera URL above to start streaming</p>
              </div>
            ) : (
              <div className="cameras-grid">
                {cameras.map((rtsp, idx) => (
                  <div key={idx} className="camera-card">
                    <div className="camera-card-header">
                      <div className="camera-info">
                        <h3 className="camera-title">Camera {idx + 1}</h3>
                        <p className="camera-url" title={rtsp}>{rtsp}</p>
                      </div>
                      <button 
                        className="remove-button"
                        onClick={() => removeCamera(idx)}
                        aria-label="Remove camera"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                    </div>
                    <div className="camera-player-wrapper">
                      <CameraPlayer rtspUrl={rtsp} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : activeTab === 'ai' ? (
          <AIDetectDemo />
        ) : (
          <VirtualStudioSmart />
        )}
      </main>
    </div>
  );
}

export default App;