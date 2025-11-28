import React, { useRef, useEffect, useState } from 'react';

const CameraPlayer = ({ rtspUrl }) => {
  const canvasRef = useRef(null);
  const playerRef = useRef(null);
  const [status, setStatus] = useState('connecting'); // connecting, playing, error

  useEffect(() => {
    if (!window.JSMpeg) {
      console.error('JSMpeg not loaded. Add script in index.html');
      setStatus('error');
      return;
    }
    if (!rtspUrl) return;

    setStatus('connecting');
    const host = window.location.hostname || 'localhost';
    const port = process.env.REACT_APP_WS_PORT || 9999;
    const wsUrl = `ws://${host}:${port}/stream?url=${encodeURIComponent(rtspUrl)}`;

    try {
      const player = new window.JSMpeg.Player(wsUrl, {
        canvas: canvasRef.current,
        autoplay: true,
        audio: false,
        videoBufferSize: 512 * 1024,
        onSourceEstablished: () => {
          setStatus('playing');
        },
        onSourceCompleted: () => {
          setStatus('error');
        },
      });

      playerRef.current = player;

      // Handle connection errors
      const ws = player.source;
      if (ws) {
        ws.addEventListener('error', () => {
          setStatus('error');
        });
        ws.addEventListener('close', () => {
          setStatus('error');
        });
      }

      // Timeout for connection
      const timeout = setTimeout(() => {
        setStatus((currentStatus) => {
          if (currentStatus === 'connecting') {
            return 'error';
          }
          return currentStatus;
        });
      }, 10000);

      return () => {
        clearTimeout(timeout);
        if (playerRef.current) {
          try {
            playerRef.current.destroy();
          } catch (e) {
            console.error('Error destroying player:', e);
          }
        }
      };
    } catch (error) {
      console.error('Error creating player:', error);
      setStatus('error');
    }
  }, [rtspUrl]);

  return (
    <div className="camera-player-wrapper">
      <canvas 
        ref={canvasRef} 
        style={{ 
          width: '100%', 
          maxWidth: '100%', 
          background: '#000',
          display: status === 'playing' ? 'block' : 'none'
        }} 
      />
      {status === 'connecting' && (
        <div className="loading-state">
          <div className="loading-spinner"></div>
          <p>Connecting to camera...</p>
        </div>
      )}
      {status === 'error' && (
        <div className="error-state">
          <div className="error-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </div>
          <p>Unable to connect to camera</p>
          <p style={{ fontSize: '12px', marginTop: '8px', color: '#a0aec0' }}>
            Please check the RTSP URL and server connection
          </p>
        </div>
      )}
    </div>
  );
};

export default CameraPlayer;