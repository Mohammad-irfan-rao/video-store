import React, { useMemo, useRef, useState, useEffect } from 'react';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import '@tensorflow/tfjs';
import storeVideo1 from './Video/cctv4.mp4';
import storeVideo2 from './Video/mixkit-grocery-store-products-on-shelves-6102-hd-ready.mp4';
import storeVideo3 from './Video/watermarked_preview.mp4';
import storeVideo4 from './Video/video_preview_h264 (2).mp4';
import storeVideo5 from './Video/watermarked_preview (1).mp4';
 
// Create generic hover zones covering the entire video
const createHoverZones = () => {
  const zones = [];
  const gridCols = 10;
  const gridRows = 8;
  const zoneWidth = 100 / gridCols;
  const zoneHeight = 100 / gridRows;

  for (let row = 0; row < gridRows; row++) {
    for (let col = 0; col < gridCols; col++) {
      zones.push({
        id: `zone-${row}-${col}`,
        bbox: {
          x: col * zoneWidth,
          y: row * zoneHeight,
          w: zoneWidth,
          h: zoneHeight,
        },
      });
    }
  }
  return zones;
};

// Dummy prices - these will be shown
const DUMMY_PRICES = {
  'cold-drink': 35,
  'chips': 20,
  'biscuit': 15,
  'clips': 25,
  'candy': 10,
  'chocolate': 50,
};

// Map COCO-SSD class names to product names
const mapCocoClassToProduct = (className, score) => {
  const classMap = {
    'person': { name: 'Person', category: 'Person', details: 'Person detected in store', isPerson: true },
    'bottle': { name: 'Cold Drink Bottle', category: 'Beverages', details: 'Beverage bottle' },
    'cup': { name: 'Cup', category: 'Beverages', details: 'Drinking cup' },
    'bowl': { name: 'Bowl', category: 'General', details: 'Bowl item' },
    'banana': { name: 'Banana', category: 'Fruits', details: 'Fresh banana' },
    'apple': { name: 'Apple', category: 'Fruits', details: 'Fresh apple' },
    'sandwich': { name: 'Sandwich', category: 'Food', details: 'Sandwich item' },
    'orange': { name: 'Orange', category: 'Fruits', details: 'Fresh orange' },
    'broccoli': { name: 'Broccoli', category: 'Vegetables', details: 'Fresh broccoli' },
    'carrot': { name: 'Carrot', category: 'Vegetables', details: 'Fresh carrot' },
     'pizza': { name: 'Pizza', category: 'Food', details: 'Pizza slice' },
     'cake': { name: 'Cake', category: 'Confectionery', details: 'Cake item' },
    'chair': { name: 'Chair', category: 'Furniture', details: 'Chair item' },
    'couch': { name: 'Couch', category: 'Furniture', details: 'Couch item' },
    'potted plant': { name: 'Plant', category: 'General', details: 'Potted plant' },
    'bed': { name: 'Bed', category: 'Furniture', details: 'Bed item' },
    'dining table': { name: 'Table', category: 'Furniture', details: 'Dining table' },
      'microwave': { name: 'Microwave', category: 'Electronics', details: 'Microwave oven' },
    'oven': { name: 'Oven', category: 'Electronics', details: 'Oven appliance' },
    'toaster': { name: 'Toaster', category: 'Electronics', details: 'Toaster appliance' },
    'sink': { name: 'Sink', category: 'Furniture', details: 'Sink fixture' },
    'refrigerator': { name: 'Refrigerator', category: 'Electronics', details: 'Refrigerator' },
    'book': { name: 'Book', category: 'Stationery', details: 'Book item' },
    'clock': { name: 'Clock', category: 'Electronics', details: 'Clock item' },
    'vase': { name: 'Vase', category: 'General', details: 'Vase item' },
    'scissors': { name: 'Scissors', category: 'Stationery', details: 'Scissors' },
    'teddy bear': { name: 'Teddy Bear', category: 'Toys', details: 'Teddy bear toy' },
    'hair drier': { name: 'Hair Dryer', category: 'Electronics', details: 'Hair dryer' },
    'toothbrush': { name: 'Toothbrush', category: 'Personal Care', details: 'Toothbrush' },
    'handbag': { name: 'Handbag', category: 'Accessories', details: 'Fashion handbag' },
    'tie': { name: 'Tie', category: 'Accessories', details: 'Neck tie' },
    'backpack': { name: 'Backpack', category: 'Accessories', details: 'Backpack bag' },
    'suitcase': { name: 'Suitcase', category: 'Accessories', details: 'Travel suitcase' },
  };

  const mapped = classMap[className.toLowerCase()];
  if (mapped) {
    return { ...mapped, confidence: score };
  }

  // Default mapping for unknown classes
  return {
    name: className.charAt(0).toUpperCase() + className.slice(1),
    category: 'General',
    details: `${className} detected`,
    isPerson: false,
    confidence: score,
  };
};

// AI Detection using COCO-SSD model
let modelInstance = null;

const loadModel = async () => {
  if (!modelInstance) {
    try {
      modelInstance = await cocoSsd.load();
      console.log('COCO-SSD model loaded successfully');
    } catch (error) {
      console.error('Error loading COCO-SSD model:', error);
      throw error;
    }
  }
  return modelInstance;
};

const detectProductFromFrame = async (video, bbox) => {
  try {
    // Load model if not already loaded
    const model = await loadModel();

    // Create canvas and draw video frame
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    // Draw video frame to canvas
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Calculate region of interest
    const x = Math.max(0, Math.floor((bbox.x / 100) * canvas.width));
    const y = Math.max(0, Math.floor((bbox.y / 100) * canvas.height));
    const w = Math.min(canvas.width - x, Math.floor((bbox.w / 100) * canvas.width));
    const h = Math.min(canvas.height - y, Math.floor((bbox.h / 100) * canvas.height));

    // Extract region of interest
    const regionCanvas = document.createElement('canvas');
    const regionCtx = regionCanvas.getContext('2d');
    regionCanvas.width = w;
    regionCanvas.height = h;
    regionCtx.drawImage(canvas, x, y, w, h, 0, 0, w, h);

    // Run COCO-SSD detection on the region
    const predictions = await model.detect(regionCanvas);

    if (predictions && predictions.length > 0) {
      // Filter predictions with higher confidence threshold to avoid false positives
      // Only accept detections with confidence > 0.5 for better accuracy
      const validPredictions = predictions.filter(p => p.score > 0.5);
      
      if (validPredictions.length > 0) {
        // Get the highest confidence detection
        const bestDetection = validPredictions.reduce((best, current) => 
          current.score > best.score ? current : best
        );

        // Additional validation: Only accept if confidence is really high
        // For clothing shop context, be more strict
        if (bestDetection.score < 0.6) {
          // If confidence is between 0.5-0.6, only accept person or common store items
          const acceptableClasses = ['person', 'bottle', 'handbag', 'backpack', 'tie'];
          if (!acceptableClasses.includes(bestDetection.class.toLowerCase())) {
            return {
              name: 'No Detection',
              category: 'General',
              details: 'Low confidence detection - please try again',
              isPerson: false,
              confidence: bestDetection.score,
            };
          }
        }

        // Map COCO class to product
        const mapped = mapCocoClassToProduct(bestDetection.class, bestDetection.score);

        return {
          ...mapped,
          confidence: bestDetection.score,
        };
      } else {
        // Check if there are any predictions with lower confidence but still reasonable
        const mediumConfidence = predictions.filter(p => p.score > 0.35 && p.score <= 0.5);
        if (mediumConfidence.length > 0) {
          const best = mediumConfidence.reduce((best, current) => 
            current.score > best.score ? current : best
          );
          // Only show if it's a person (most reliable detection)
          if (best.class.toLowerCase() === 'person' && best.score > 0.4) {
            const mapped = mapCocoClassToProduct(best.class, best.score);
            return {
              ...mapped,
              confidence: best.score,
            };
          }
        }
      }
    }

    // If no AI detection, return null to show "No detection" message
    return {
      name: 'No Detection',
      category: 'General',
      details: 'AI could not detect any object in this area',
      isPerson: false,
      confidence: 0,
    };
  } catch (error) {
    console.error('COCO-SSD detection error:', error);
    return {
      name: 'Analyzing...',
      category: 'General',
      details: 'Processing frame',
      isPerson: false,
      confidence: 0,
    };
  }
};

const currencyFormat = (value, currency) => {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(value);
  } catch {
    return `₹${value}`;
  }
};

const AIDetectDemo = () => {
  const [hovered, setHovered] = useState(null);
  const [detecting, setDetecting] = useState(false);
  const [detectedProducts, setDetectedProducts] = useState({});
  const [modelLoading, setModelLoading] = useState(true);
  const [selectedVideo, setSelectedVideo] = useState(1); // 1 or 2
  const [isPlaying, setIsPlaying] = useState(true);
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  const regions = useMemo(() => createHoverZones(), []);
  
  const videos = {
    1: { src: storeVideo1, name: 'Kirana Store - CCTV4' },
    2: { src: storeVideo2, name: 'Grocery Store - Shelves' },
    3: { src: storeVideo3, name: 'Electronics Store' },
    4: { src: storeVideo4, name: 'Furniture Store' },
    5: { src: storeVideo5, name: 'Pet Store' },
  };
  
  const currentVideo = videos[selectedVideo];

  // Load COCO-SSD model on component mount
  useEffect(() => {
    loadModel()
      .then(() => {
        setModelLoading(false);
      })
      .catch((error) => {
        console.error('Failed to load model:', error);
        setModelLoading(false);
      });
  }, []);

  const performDetection = React.useCallback(async (video, region) => {
    setDetecting(true);
    
    // Simulate AI processing time
    await new Promise((resolve) => setTimeout(resolve, 300));

    try {
      const detection = await detectProductFromFrame(video, region.bbox);
      
      // Determine price based on category (dummy prices)
      let price = 20; // default
      if (detection.isPerson) {
        price = null; // No price for persons
      } else if (detection.category === 'Beverages') {
        price = DUMMY_PRICES['cold-drink'];
      } else if (detection.category === 'Snacks') {
        price = detection.name.toLowerCase().includes('biscuit') 
          ? DUMMY_PRICES['biscuit'] 
          : DUMMY_PRICES['chips'];
      } else if (detection.category === 'Confectionery') {
        price = detection.name.toLowerCase().includes('chocolate') 
          ? DUMMY_PRICES['chocolate'] 
          : DUMMY_PRICES['candy'];
      } else if (detection.category === 'Accessories') {
        price = DUMMY_PRICES['clips'];
      }

      setDetectedProducts((prev) => ({
        ...prev,
        [region.id]: {
          ...detection,
          price,
          currency: 'INR',
        },
      }));
    } catch (error) {
      console.error('Detection error:', error);
    } finally {
      setDetecting(false);
    }
  }, []);

  // Reset detections when video changes
  useEffect(() => {
    setDetectedProducts({});
    setHovered(null);
    setIsPlaying(true); // Auto-play when video changes
  }, [selectedVideo]);

  // Handle play/pause
  const togglePlayPause = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        videoRef.current.play();
        setIsPlaying(true);
      }
    }
  };

  // Sync isPlaying state with video
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);

    return () => {
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
    };
  }, [selectedVideo]);

  // AI Detection when hovering
  useEffect(() => {
    if (!hovered || !videoRef.current) return;

    const video = videoRef.current;
    if (video.readyState < 2) {
      // Wait for video to be ready
      const onLoaded = () => {
        performDetection(video, hovered);
      };
      video.addEventListener('loadeddata', onLoaded);
      return () => video.removeEventListener('loadeddata', onLoaded);
    }

    performDetection(video, hovered);
  }, [hovered, performDetection, selectedVideo]);

  return (
    <div className="ai-demo">
      <div className="ai-header">
        <h2>AI Detect — Store Video</h2>
        <p>Hover over products in the video to see AI-detected names and details.</p>
        
        {/* Video Selection */}
        <div className="video-selector" style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {Object.entries(videos).map(([key, video]) => (
            <button
              key={key}
              className={`video-btn ${selectedVideo === parseInt(key) ? 'active' : ''}`}
              onClick={() => setSelectedVideo(parseInt(key))}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: '2px solid',
                borderColor: selectedVideo === parseInt(key) ? '#667eea' : '#e2e8f0',
                background: selectedVideo === parseInt(key) ? '#667eea' : 'white',
                color: selectedVideo === parseInt(key) ? 'white' : '#2d3748',
                cursor: 'pointer',
                fontWeight: '600',
                transition: 'all 0.2s',
                fontSize: '13px',
              }}
            >
              Video {key}: {video.name}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`video-stage ${hovered ? 'video-zoom' : ''}`}
        ref={containerRef}
      >
        <video
          ref={videoRef}
          className="store-video"
          src={currentVideo.src}
          key={selectedVideo} // Force re-render on video change
          muted
          autoPlay
          loop
          playsInline
          controls={false}
          onError={(e) => {
            // eslint-disable-next-line no-console
            console.error('Error loading video:', e);
          }}
        />

        {/* Play/Pause Button */}
        <button
          onClick={togglePlayPause}
          className="video-control-btn"
          style={{
            position: 'absolute',
            bottom: '20px',
            left: '20px',
            zIndex: 10,
            width: '50px',
            height: '50px',
            borderRadius: '50%',
            border: 'none',
            background: 'rgba(0, 0, 0, 0.7)',
            color: 'white',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.3s ease',
            backdropFilter: 'blur(10px)',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0, 0, 0, 0.9)';
            e.currentTarget.style.transform = 'scale(1.1)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(0, 0, 0, 0.7)';
            e.currentTarget.style.transform = 'scale(1)';
          }}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
        >
          {isPlaying ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z"/>
            </svg>
          ) : (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z"/>
            </svg>
          )}
        </button>

        {/* Invisible hover zones - no visible boxes */}
        {regions.map((region) => (
          <div
            key={region.id}
            className="bbox-invisible"
            style={{
              left: `${region.bbox.x}%`,
              top: `${region.bbox.y}%`,
              width: `${region.bbox.w}%`,
              height: `${region.bbox.h}%`,
            }}
            onMouseEnter={() => setHovered(region)}
            onMouseLeave={() => setHovered((h) => (h && h.id === region.id ? null : h))}
          />
        ))}

        {/* Hidden canvas for AI detection */}
        <canvas ref={canvasRef} style={{ display: 'none' }} />

        {hovered && (
          <div
            className="product-tooltip"
            style={{
              left: `${Math.min(hovered.bbox.x + hovered.bbox.w + 2, 78)}%`,
              top: `${Math.max(hovered.bbox.y - 2, 2)}%`,
            }}
          >
            {detecting ? (
              <div className="tooltip-body">
                <div className="searching">🔍 AI analyzing frame...</div>
              </div>
            ) : detectedProducts[hovered.id] ? (
              detectedProducts[hovered.id].name === 'No Detection' ? (
                <div className="tooltip-body">
                  <div className="searching">❌ No object detected by AI</div>
                  <div style={{ marginTop: '8px', fontSize: '12px', color: '#718096' }}>
                    Try hovering over a different area with visible objects
                  </div>
                </div>
              ) : (
                <>
                  <div className="tooltip-header">
                    <div className="title">{detectedProducts[hovered.id].name}</div>
                    {detectedProducts[hovered.id].price && (
                      <div className="price">
                        {currencyFormat(detectedProducts[hovered.id].price, detectedProducts[hovered.id].currency)}
                      </div>
                    )}
                  </div>
                  <div className="tooltip-body">
                    <div className="detail-row">
                      <span className="label">Category</span>
                      <span className="value">{detectedProducts[hovered.id].category}</span>
                    </div>
                    {detectedProducts[hovered.id].isPerson ? (
                      <div className="variants" style={{ marginTop: '8px' }}>
                        <span className="badge ok">Person Detected</span>
                        {detectedProducts[hovered.id].confidence && (
                          <span className="chip">Confidence: {Math.round(detectedProducts[hovered.id].confidence * 100)}%</span>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="detail-row">
                          <span className="label">Details</span>
                          <span className="value">{detectedProducts[hovered.id].details}</span>
                        </div>
                        <div className="variants" style={{ marginTop: '8px' }}>
                          <span className="badge ok">In Stock</span>
                          {detectedProducts[hovered.id].price && (
                            <span className="chip">Price: Dummy</span>
                          )}
                          {detectedProducts[hovered.id].confidence && (
                            <span className="chip">AI: {Math.round(detectedProducts[hovered.id].confidence * 100)}%</span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </>
              )
            ) : (
              <div className="tooltip-body">
                <div className="searching">Analyzing video frame...</div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="note">
        <strong>Kirana Store POC:</strong> Pure AI detection using COCO-SSD model. Hover anywhere on the video to detect objects. {modelLoading && 'Loading AI model...'} Prices are dummy data.
      </div>
    </div>
  );
};

export default AIDetectDemo;


