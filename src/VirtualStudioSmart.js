import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import '@tensorflow/tfjs';
import { SelfieSegmentation } from '@mediapipe/selfie_segmentation';
import { Camera } from '@mediapipe/camera_utils';
import './VirtualStudioSmart.css';

let modelInstance = null;
let selfieSegmentation = null;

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

const loadSelfieSegmentation = async () => {
  if (!selfieSegmentation) {
    try {
      selfieSegmentation = new SelfieSegmentation({
        locateFile: (file) => {
          return `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${file}`;
        }
      });
      selfieSegmentation.setOptions({
        modelSelection: 1, // 0 for general, 1 for landscape (better for upper body)
      });
      await selfieSegmentation.initialize();
      console.log('MediaPipe Selfie Segmentation loaded successfully');
    } catch (error) {
      console.error('Error loading MediaPipe:', error);
      throw error;
    }
  }
  return selfieSegmentation;
};

const VirtualStudioSmart = () => {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const backgroundImageRef = useRef(null);
  const ledVideoRef = useRef(null);
  const ledImageRef = useRef(null);
  const animationFrameRef = useRef(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [backgroundImage, setBackgroundImage] = useState(null);
  const [detections, setDetections] = useState({ table: false, chair: false });
  const [position, setPosition] = useState({ x: 50, y: 50, scale: 100 });
  const [ledContent, setLedContent] = useState(null); // 'video' | 'image' | null
  const [ledVideoFile, setLedVideoFile] = useState(null);
  const [ledImageFile, setLedImageFile] = useState(null);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [mediaPipeLoaded, setMediaPipeLoaded] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [ledScreenConfig, setLedScreenConfig] = useState({
    x: 60,
    y: 20,
    width: 35,
    height: 40,
  });
  const segmentationMaskRef = useRef(null);
  const boundingBoxRef = useRef(null);

  // Load AI models on mount
  useEffect(() => {
    loadModel()
      .then(() => {
        setModelLoaded(true);
      })
      .catch((error) => {
        console.error('Failed to load COCO-SSD model:', error);
      });

    loadSelfieSegmentation()
      .then(() => {
        setMediaPipeLoaded(true);
      })
      .catch((error) => {
        console.error('Failed to load MediaPipe:', error);
      });
  }, []);

  // Setup MediaPipe callback once
  useEffect(() => {
    if (mediaPipeLoaded && selfieSegmentation) {
      selfieSegmentation.onResults((results) => {
        if (!results.segmentationMask) return;

        const canvas = canvasRef.current;
        const video = videoRef.current;

        if (!canvas || !video) return;

        const sourceWidth = video.videoWidth;
        const sourceHeight = video.videoHeight;

        // Create mask canvas
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = sourceWidth;
        maskCanvas.height = sourceHeight;
        const maskCtx = maskCanvas.getContext('2d');
        maskCtx.drawImage(results.segmentationMask, 0, 0, sourceWidth, sourceHeight);

        // Get mask image data
        const maskImageData = maskCtx.getImageData(0, 0, sourceWidth, sourceHeight);
        // Use balanced dilation for clean edges while keeping person visible
        const refinedMask = dilateMask(maskImageData, 3, 140);
        segmentationMaskRef.current = refinedMask;

        // Calculate bounding box for auto-crop - only update if significant change
        const bbox = calculateBoundingBox(refinedMask);
        if (bbox) {
          // Only update if there's a significant change (prevents balloon effect)
          if (shouldUpdateBoundingBox(boundingBoxRef.current, bbox)) {
            // Use very stable smoothing to prevent jitter
            boundingBoxRef.current = smoothBoundingBox(boundingBoxRef.current, bbox, 0.98);
          }
          // If no significant change, keep the existing bounding box (stable)
        }
      });
    }
  }, [mediaPipeLoaded]);

  // Auto-start webcam immediately on mount - no delay
  useEffect(() => {
    // Start camera immediately without waiting
    const initCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user'
          },
          audio: false
        });

        if (videoRef.current) {
          const video = videoRef.current;

          // Stop any existing stream first
          if (video.srcObject) {
            const oldStream = video.srcObject;
            const tracks = oldStream.getTracks();
            tracks.forEach(track => track.stop());
          }

          // Set new stream immediately
          video.srcObject = stream;
          video.muted = true;
          video.playsInline = true;

          // Try to play immediately
          const playPromise = video.play();
          if (playPromise !== undefined) {
            playPromise.catch(err => {
              // If autoplay fails, wait for metadata
              video.onloadedmetadata = () => {
                video.play().catch(console.error);
              };
            });
          }

          // Also set up metadata listener as backup
          video.onloadedmetadata = () => {
            video.play().catch(console.error);
          };

          setIsStreaming(true);
        }
      } catch (error) {
        console.error('Error accessing webcam:', error);
        // Don't show alert immediately, might be permission prompt
      }
    };

    // Start immediately
    initCamera();

    return () => {
      stopWebcam();
    };
  }, []);

  // Start webcam stream (kept for manual start if needed)
  const startWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user'
        },
        audio: false
      });

      if (videoRef.current) {
        const video = videoRef.current;

        // Stop any existing stream first
        if (video.srcObject) {
          const oldStream = video.srcObject;
          const tracks = oldStream.getTracks();
          tracks.forEach(track => track.stop());
        }

        // Set new stream
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;

        // Try to play immediately
        const playPromise = video.play();
        if (playPromise !== undefined) {
          playPromise.catch(err => {
            video.onloadedmetadata = () => {
              video.play().catch(console.error);
            };
          });
        }

        video.onloadedmetadata = () => {
          video.play().catch(console.error);
        };

        setIsStreaming(true);
      }
    } catch (error) {
      console.error('Error accessing webcam:', error);
      alert('Unable to access webcam. Please check permissions.');
    }
  };

  // Stop webcam stream
  const stopWebcam = () => {
    if (videoRef.current) {
      const video = videoRef.current;

      // Pause video first
      video.pause();

      // Stop all tracks
      if (video.srcObject) {
        const stream = video.srcObject;
        const tracks = stream.getTracks();
        tracks.forEach(track => track.stop());
        video.srcObject = null;
      }

      // Remove event listeners
      video.onloadedmetadata = null;

      setIsStreaming(false);
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
  };

  // Handle background image upload
  const handleBackgroundUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          setBackgroundImage(img);
          backgroundImageRef.current = img;
          // Detect objects in background
          detectObjectsInBackground(img);
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    }
  };

  // Detect objects in background image
  const detectObjectsInBackground = async (img) => {
    if (!modelLoaded || !modelInstance) return;

    setDetecting(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const predictions = await modelInstance.detect(canvas);

      const hasTable = predictions.some(
        p => (p.class.toLowerCase().includes('table') || p.class.toLowerCase().includes('desk')) && p.score > 0.5
      );
      const hasChair = predictions.some(
        p => p.class.toLowerCase().includes('chair') && p.score > 0.5
      );

      setDetections({ table: hasTable, chair: hasChair });

      // Auto-position based on detections
      if (hasChair && hasTable) {
        // Person should sit on chair with table in front
        setPosition({ x: 50, y: 60, scale: 80 });
      } else if (hasTable) {
        // Person should be behind table
        setPosition({ x: 50, y: 55, scale: 85 });
      } else {
        // Default center position
        setPosition({ x: 50, y: 50, scale: 100 });
      }
    } catch (error) {
      console.error('Detection error:', error);
    } finally {
      setDetecting(false);
    }
  };

  const dilateMask = (maskImageData, radius = 4, threshold = 80) => {
    if (!maskImageData) return maskImageData;
    const { width, height, data } = maskImageData;
    const resultData = new Uint8ClampedArray(data.length);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let maxValue = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              const idx = (ny * width + nx) * 4;
              maxValue = Math.max(maxValue, data[idx]);
            }
          }
        }
        const outIdx = (y * width + x) * 4;
        const val = maxValue >= threshold ? 255 : 0;
        resultData[outIdx] = val;
        resultData[outIdx + 1] = val;
        resultData[outIdx + 2] = val;
        resultData[outIdx + 3] = 255;
      }
    }

    return new ImageData(resultData, width, height);
  };

  const shouldUpdateBoundingBox = (previousBox, nextBox) => {
    if (!nextBox) return false;
    if (!previousBox) return true;

    // Much stricter threshold - only update if there's a significant change
    // This prevents the "balloon" effect of constant small movements
    const epsilon = 0.3; // Increased from 0.1 to 0.3 - requires bigger change
    const minPixelChange = 20; // Minimum pixel change required

    const deltaX = Math.abs(previousBox.x - nextBox.x);
    const deltaY = Math.abs(previousBox.y - nextBox.y);
    const deltaW = Math.abs(previousBox.width - nextBox.width);
    const deltaH = Math.abs(previousBox.height - nextBox.height);

    // Check both percentage and absolute pixel changes
    const percentX = deltaX / Math.max(nextBox.width, 1);
    const percentY = deltaY / Math.max(nextBox.height, 1);
    const percentW = deltaW / Math.max(nextBox.width, 1);
    const percentH = deltaH / Math.max(nextBox.height, 1);

    // Only update if change is significant (both percentage and pixels)
    return (percentX > epsilon && deltaX > minPixelChange) ||
      (percentY > epsilon && deltaY > minPixelChange) ||
      (percentW > epsilon && deltaW > minPixelChange) ||
      (percentH > epsilon && deltaH > minPixelChange);
  };

  // Apply MediaPipe segmentation mask to remove background - Google Meet level aggressive
  const applySegmentationMask = (imageData, mask) => {
    const data = imageData.data;
    const width = imageData.width;
    const height = imageData.height;

    if (!mask || mask.width !== width || mask.height !== height) {
      return imageData;
    }

    const maskData = mask.data;

    // Google Meet level aggressive thresholds - remove background but keep person visible
    const strictThreshold = 160; // High threshold to remove background
    const edgeThreshold = 200; // Edge pixels threshold

    // First pass: Apply threshold - remove background, keep person
    for (let i = 0; i < data.length; i += 4) {
      const pixelIndex = i / 4;
      const maskX = Math.floor(pixelIndex % width);
      const maskY = Math.floor(pixelIndex / width);
      const maskIdx = (maskY * width + maskX) * 4;

      // MediaPipe mask is grayscale, check red channel
      const maskValue = maskData[maskIdx];

      // Remove background, keep person with smart edge handling
      if (maskValue < strictThreshold) {
        // Background - make completely transparent
        data[i + 3] = 0;
      } else if (maskValue < edgeThreshold) {
        // Edge area - use very conservative transparency to prevent background bleed
        const confidence = (maskValue - strictThreshold) / (edgeThreshold - strictThreshold);
        data[i + 3] = Math.floor(255 * Math.min(1, confidence * 0.5)); // Very conservative
      } else {
        // Solid person area - fully opaque
        data[i + 3] = 255;
      }
    }

    // Second pass: Smart edge cleanup - remove background pixels near edges
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        const alpha = data[idx + 3];

        // Only check semi-transparent pixels (potential background at edges)
        if (alpha > 0 && alpha < 200) {
          let transparentNeighbors = 0;
          let solidNeighbors = 0;

          // Check 8 neighbors
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nIdx = ((y + dy) * width + (x + dx)) * 4;
              if (data[nIdx + 3] === 0) {
                transparentNeighbors++;
              } else if (data[nIdx + 3] > 200) {
                solidNeighbors++;
              }
            }
          }

          // Get original mask value for this pixel
          const pixelIndex = idx / 4;
          const maskX = Math.floor(pixelIndex % width);
          const maskY = Math.floor(pixelIndex / width);
          const maskIdx = (maskY * width + maskX) * 4;
          const maskValue = maskData[maskIdx];

          // Remove if: many transparent neighbors AND low mask confidence
          // But keep if: has solid neighbors (likely person edge)
          if (transparentNeighbors >= 6) {
            // Too many transparent neighbors = definitely background
            data[idx + 3] = 0;
          } else if (transparentNeighbors >= 4 && maskValue < 180 && solidNeighbors < 2) {
            // Many transparent + low confidence + few solid = background
            data[idx + 3] = 0;
          } else if (transparentNeighbors >= 5 && maskValue < 170) {
            // Many transparent + very low confidence = background
            data[idx + 3] = 0;
          }
        }
      }
    }

    // Third pass: Remove very low alpha pixels (background noise only)
    for (let i = 0; i < data.length; i += 4) {
      // Only remove very low alpha pixels (likely background noise)
      if (data[i + 3] < 80) {
        data[i + 3] = 0;
      }
    }

    return imageData;
  };

  // Calculate bounding box from segmentation mask with tighter crop
  const calculateBoundingBox = (maskImageData) => {
    if (!maskImageData) return null;

    const width = maskImageData.width;
    const height = maskImageData.height;
    const data = maskImageData.data;

    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let hasPerson = false;

    // Use threshold matching the background removal threshold
    const threshold = 160; // Match the threshold for consistency

    // ImageData is RGBA format
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        // MediaPipe mask: white = person, black = background
        const grayValue = data[index]; // R channel (grayscale mask)
        if (grayValue > threshold) {
          hasPerson = true;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    if (!hasPerson) return null;

    // Add minimal padding - crop slightly inside to ensure no background
    const padding = 5; // Small padding
    const cropX = Math.max(0, minX + padding); // Crop inside
    const cropY = Math.max(0, minY + padding);
    const cropWidth = Math.min(width - cropX, maxX - minX - (padding * 2));
    const cropHeight = Math.min(height - cropY, maxY - minY - (padding * 2));

    // Ensure minimum size
    if (cropWidth < 10 || cropHeight < 10) return null;

    return {
      x: cropX,
      y: cropY,
      width: cropWidth,
      height: cropHeight
    };
  };

  const smoothBoundingBox = (previousBox, nextBox, alpha = 0.98) => {
    if (!nextBox) return previousBox || null;
    if (!previousBox) return nextBox;

    // Much more stable smoothing - alpha increased from 0.95 to 0.98
    // This makes the bounding box much less "bouncy"
    return {
      x: previousBox.x * alpha + nextBox.x * (1 - alpha),
      y: previousBox.y * alpha + nextBox.y * (1 - alpha),
      width: previousBox.width * alpha + nextBox.width * (1 - alpha),
      height: previousBox.height * alpha + nextBox.height * (1 - alpha)
    };
  };

  const clampValue = (value, min, max) => Math.max(min, Math.min(max, value));

  const enforceLedBounds = (config) => {
    const minSize = 10;
    let next = { ...config };
    next.width = clampValue(next.width, minSize, 100);
    next.height = clampValue(next.height, minSize, 100);
    next.x = clampValue(next.x, 0, 100 - next.width);
    next.y = clampValue(next.y, 0, 100 - next.height);
    return next;
  };

  const updateLedScreen = useCallback((key, value) => {
    setLedScreenConfig((prev) => {
      const next = enforceLedBounds({
        ...prev,
        [key]: value,
      });
      // Only update if value actually changed (prevents unnecessary re-renders)
      if (prev[key] === next[key]) return prev;
      return next;
    });
  }, []);

  const nudgeLedScreen = (key, delta) => {
    setLedScreenConfig((prev) => enforceLedBounds({
      ...prev,
      [key]: prev[key] + delta,
    }));
  };

  // Main rendering function
  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const background = backgroundImageRef.current;

    if (!canvas || !video) return;

    const ctx = canvas.getContext('2d');

    // Set canvas size - use background if available, otherwise use video size
    const maxWidth = 1920;
    const maxHeight = 1080;
    let canvasWidth, canvasHeight;

    if (background) {
      canvasWidth = background.width;
      canvasHeight = background.height;
    } else {
      // Use video dimensions if no background
      canvasWidth = video.videoWidth || 1280;
      canvasHeight = video.videoHeight || 720;
    }

    // Scale down if too large
    if (canvasWidth > maxWidth || canvasHeight > maxHeight) {
      const scale = Math.min(maxWidth / canvasWidth, maxHeight / canvasHeight);
      canvasWidth = canvasWidth * scale;
      canvasHeight = canvasHeight * scale;
    }

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    // Draw background if available, otherwise draw black background
    if (background) {
      // Draw background with cover behavior
      const canvasAspect = canvas.width / canvas.height;
      const bgAspect = background.width / background.height;
      let sourceX = 0;
      let sourceY = 0;
      let sourceWidth = background.width;
      let sourceHeight = background.height;

      if (bgAspect > canvasAspect) {
        // Background is wider than canvas
        const newWidth = background.height * canvasAspect;
        sourceX = (background.width - newWidth) / 2;
        sourceWidth = newWidth;
      } else {
        // Background is taller than canvas
        const newHeight = background.width / canvasAspect;
        sourceY = (background.height - newHeight) / 2;
        sourceHeight = newHeight;
      }

      ctx.drawImage(
        background,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        canvas.width,
        canvas.height
      );
    } else {
      // Draw black background
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Draw LED screen content if available
    const ledX = canvas.width * (ledScreenConfig.x / 100);
    const ledY = canvas.height * (ledScreenConfig.y / 100);
    const ledWidth = canvas.width * (ledScreenConfig.width / 100);
    const ledHeight = canvas.height * (ledScreenConfig.height / 100);

    if (ledContent === 'video' && ledVideoRef.current && ledVideoRef.current.readyState >= 2) {

      ctx.save();
      ctx.beginPath();
      ctx.rect(ledX, ledY, ledWidth, ledHeight);
      ctx.clip();
      ctx.drawImage(ledVideoRef.current, ledX, ledY, ledWidth, ledHeight);
      ctx.restore();
    } else if (ledContent === 'image' && ledImageRef.current) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ledX, ledY, ledWidth, ledHeight);
      ctx.clip();
      ctx.drawImage(ledImageRef.current, ledX, ledY, ledWidth, ledHeight);
      ctx.restore();
    }

    // Draw webcam video with MediaPipe segmentation
    if (video.readyState >= 2 && mediaPipeLoaded && selfieSegmentation) {
      // Send frame to MediaPipe for processing
      selfieSegmentation.send({ image: video });

      // Use the mask from MediaPipe callback
      const mask = segmentationMaskRef.current;

      if (mask) {
        const tempCanvas = document.createElement('canvas');
        const sourceWidth = video.videoWidth;
        const sourceHeight = video.videoHeight;

        tempCanvas.width = sourceWidth;
        tempCanvas.height = sourceHeight;
        const tempCtx = tempCanvas.getContext('2d');

        // Draw video frame
        tempCtx.drawImage(video, 0, 0, sourceWidth, sourceHeight);

        // Apply segmentation mask
        const imageData = tempCtx.getImageData(0, 0, sourceWidth, sourceHeight);
        const maskedData = applySegmentationMask(imageData, mask);
        tempCtx.putImageData(maskedData, 0, 0);

        // Apply auto-crop - use stable bounding box (only updated in MediaPipe callback)
        let finalCanvas = tempCanvas;
        let finalX = 0;
        let finalY = 0;
        let finalWidth = sourceWidth;
        let finalHeight = sourceHeight;

        // Use the bounding box from MediaPipe callback (stable, not recalculated here)
        let bbox = boundingBoxRef.current;

        // Only calculate initial box if we don't have one (first frame)
        if (!bbox) {
          const initialBox = calculateBoundingBox(mask);
          if (initialBox) {
            boundingBoxRef.current = initialBox;
            bbox = initialBox;
          }
        }

        // Use the stable bounding box (don't recalculate during rendering)
        if (bbox && bbox.width > 0 && bbox.height > 0) {
          finalX = Math.floor(bbox.x);
          finalY = Math.floor(bbox.y);
          finalWidth = Math.floor(bbox.width);
          finalHeight = Math.floor(bbox.height);

          // Create cropped canvas
          const croppedCanvas = document.createElement('canvas');
          croppedCanvas.width = finalWidth;
          croppedCanvas.height = finalHeight;
          const croppedCtx = croppedCanvas.getContext('2d');

          // Clear canvas first to ensure transparency
          croppedCtx.clearRect(0, 0, finalWidth, finalHeight);

          // Draw only the cropped region
          croppedCtx.drawImage(tempCanvas, finalX, finalY, finalWidth, finalHeight, 0, 0, finalWidth, finalHeight);

          // Final cleanup: Remove background pixels but keep person visible
          const croppedImageData = croppedCtx.getImageData(0, 0, finalWidth, finalHeight);
          const croppedData = croppedImageData.data;

          // Remove very low alpha pixels (background noise only)
          for (let i = 0; i < croppedData.length; i += 4) {
            if (croppedData[i + 3] < 80) {
              croppedData[i + 3] = 0; // Make completely transparent
            }
          }

          // Additional pass: Smart edge cleanup - only remove background at edges
          for (let y = 1; y < finalHeight - 1; y++) {
            for (let x = 1; x < finalWidth - 1; x++) {
              const idx = (y * finalWidth + x) * 4;
              const alpha = croppedData[idx + 3];

              // Only check semi-transparent pixels (potential background)
              if (alpha > 0 && alpha < 150) {
                let transparentNeighbors = 0;
                for (let dy = -1; dy <= 1; dy++) {
                  for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nIdx = ((y + dy) * finalWidth + (x + dx)) * 4;
                    if (croppedData[nIdx + 3] === 0) {
                      transparentNeighbors++;
                    }
                  }
                }
                // Remove if many transparent neighbors (likely background at edge)
                if (transparentNeighbors >= 5) {
                  croppedData[idx + 3] = 0;
                }
              }
            }
          }

          croppedCtx.putImageData(croppedImageData, 0, 0);
          finalCanvas = croppedCanvas;
        }

        // Calculate position and scale
        const scale = position.scale / 100;
        const x = (position.x / 100) * canvas.width - (finalWidth * scale) / 2;
        const y = (position.y / 100) * canvas.height - (finalHeight * scale) / 2;
        const width = finalWidth * scale;
        const height = finalHeight * scale;

        ctx.drawImage(finalCanvas, x, y, width, height);
      }
    } else if (video.readyState >= 2) {
      // Fallback: draw video without processing if MediaPipe not ready
      const scale = position.scale / 100;
      const x = (position.x / 100) * canvas.width - (video.videoWidth * scale) / 2;
      const y = (position.y / 100) * canvas.height - (video.videoHeight * scale) / 2;
      const width = video.videoWidth * scale;
      const height = video.videoHeight * scale;
      ctx.drawImage(video, x, y, width, height);
    }

    animationFrameRef.current = requestAnimationFrame(renderFrame);
  }, [position, ledContent, ledImageFile, mediaPipeLoaded, ledScreenConfig]);

  // Start rendering loop when ready
  useEffect(() => {
    if (isStreaming && videoRef.current) {
      // Wait for video to be ready
      const video = videoRef.current;
      const checkVideoReady = () => {
        if (video.readyState >= 2) {
          renderFrame();
        } else {
          video.addEventListener('loadeddata', () => {
            renderFrame();
          }, { once: true });
        }
      };
      checkVideoReady();
    }
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isStreaming, renderFrame]);

  // Handle LED video upload
  const handleLedVideoUpload = (e) => {
    const file = e.target.files[0];
    if (file && file.type.startsWith('video/')) {
      setLedVideoFile(file);
      setLedContent('video');
      if (ledVideoRef.current) {
        ledVideoRef.current.src = URL.createObjectURL(file);
        ledVideoRef.current.play();
        ledVideoRef.current.loop = true;
      }
    }
  };

  // Handle LED image upload
  const handleLedImageUpload = (e) => {
    const file = e.target.files[0];
    if (file && file.type.startsWith('image/')) {
      setLedImageFile(file);
      setLedContent('image');
      const img = new Image();
      img.onload = () => {
        ledImageRef.current = img;
      };
      img.src = URL.createObjectURL(file);
    }
  };

  // Update position - optimized for smooth slider interaction
  const updatePosition = useCallback((axis, value) => {
    setPosition(prev => {
      const maxValue = axis === 'scale' ? 200 : 100;
      const minValue = axis === 'scale' ? 20 : 0;
      const clampedValue = Math.max(minValue, Math.min(maxValue, value));

      // Only update if value actually changed (prevents unnecessary re-renders)
      if (prev[axis] === clampedValue) return prev;

      return {
        ...prev,
        [axis]: clampedValue
      };
    });
  }, []);

  const adjustPosition = (axis, delta) => {
    setPosition(prev => {
      const maxValue = axis === 'scale' ? 200 : 100;
      const minValue = axis === 'scale' ? 20 : 0;
      return {
        ...prev,
        [axis]: Math.max(minValue, Math.min(maxValue, prev[axis] + delta))
      };
    });
  };

  return (
    <div className="virtual-studio-container">
      <div className="virtual-studio-header">
        <h2>Virtual Studio Smart</h2>
        <div style={{ width: '36px' }}></div>
      </div>

      <div className="virtual-studio-content">
        <div className="virtual-studio-sidebar">
          {/* Thumbnail Preview */}
          {backgroundImage && (
            <div className="thumbnail-preview">
              <img
                src={backgroundImage.src}
                alt="Background preview"
                style={{ width: '100%', height: 'auto', borderRadius: '8px' }}
              />
            </div>
          )}



          {/* Position Controls */}
          <div className="position-controls">
            <h3>Position Controls</h3>

            <div className="control-group">
              <label>Horizontal Position (X)</label>
              <div className="slider-container">
                <button
                  className="control-btn minus"
                  onClick={() => adjustPosition('x', -5)}
                >
                  −
                </button>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={position.x}
                  onChange={(e) => updatePosition('x', parseFloat(e.target.value))}
                  className="slider"
                />
                <button
                  className="control-btn plus"
                  onClick={() => adjustPosition('x', 5)}
                >
                  +
                </button>
              </div>
              <div className="value-display">{Math.round(position.x)}%</div>
            </div>

            <div className="control-group">
              <label>Vertical Position (Y)</label>
              <div className="slider-container">
                <button
                  className="control-btn minus"
                  onClick={() => adjustPosition('y', -5)}
                >
                  −
                </button>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={position.y}
                  onChange={(e) => updatePosition('y', parseFloat(e.target.value))}
                  className="slider"
                />
                <button
                  className="control-btn plus"
                  onClick={() => adjustPosition('y', 5)}
                >
                  +
                </button>
              </div>
              <div className="value-display">{Math.round(position.y)}%</div>
            </div>

            <div className="control-group">
              <label>Scale</label>
              <div className="slider-container">
                <button
                  className="control-btn minus"
                  onClick={() => adjustPosition('scale', -5)}
                >
                  −
                </button>
                <input
                  type="range"
                  min="20"
                  max="200"
                  value={position.scale}
                  onChange={(e) => updatePosition('scale', parseFloat(e.target.value))}
                  className="slider"
                />
                <button
                  className="control-btn plus"
                  onClick={() => adjustPosition('scale', 5)}
                >
                  +
                </button>
              </div>
              <div className="value-display">{Math.round(position.scale)}%</div>
            </div>
          </div>

          {/* Media Upload Controls */}
          <div className="media-controls">
            <h3>Media Controls</h3>

            <div className="upload-group">
              <label>Background Image</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleBackgroundUpload}
                className="file-input"
              />
            </div>

            <div className="upload-group">
              <label>LED Screen Video</label>
              <input
                type="file"
                accept="video/*"
                onChange={handleLedVideoUpload}
                className="file-input"
              />
              {ledContent === 'video' && (
                <button
                  className="remove-btn"
                  onClick={() => {
                    setLedContent(null);
                    setLedVideoFile(null);
                    if (ledVideoRef.current) {
                      ledVideoRef.current.src = '';
                    }
                  }}
                >
                  Remove Video
                </button>
              )}
            </div>

            <div className="upload-group">
              <label>LED Screen Image</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleLedImageUpload}
                className="file-input"
              />
              {ledContent === 'image' && (
                <button
                  className="remove-btn"
                  onClick={() => {
                    setLedContent(null);
                    setLedImageFile(null);
                    ledImageRef.current = null;
                  }}
                >
                  Remove Image
                </button>
              )}
            </div>
          </div>

          {/* LED Screen Placement */}
          <div className="led-screen-controls">
            <h3>LED Screen Placement</h3>

            <div className="control-group">
              <label>Horizontal Position (%)</label>
              <div className="slider-container">
                <button
                  className="control-btn minus"
                  onClick={() => nudgeLedScreen('x', -2)}
                >
                  −
                </button>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={ledScreenConfig.x}
                  onChange={(e) => updateLedScreen('x', parseFloat(e.target.value))}
                  className="slider"
                />
                <button
                  className="control-btn plus"
                  onClick={() => nudgeLedScreen('x', 2)}
                >
                  +
                </button>
              </div>
              <div className="value-display">{Math.round(ledScreenConfig.x)}%</div>
            </div>

            <div className="control-group">
              <label>Vertical Position (%)</label>
              <div className="slider-container">
                <button
                  className="control-btn minus"
                  onClick={() => nudgeLedScreen('y', -2)}
                >
                  −
                </button>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={ledScreenConfig.y}
                  onChange={(e) => updateLedScreen('y', parseFloat(e.target.value))}
                  className="slider"
                />
                <button
                  className="control-btn plus"
                  onClick={() => nudgeLedScreen('y', 2)}
                >
                  +
                </button>
              </div>
              <div className="value-display">{Math.round(ledScreenConfig.y)}%</div>
            </div>

            <div className="control-group">
              <label>LED Width (%)</label>
              <div className="slider-container">
                <button
                  className="control-btn minus"
                  onClick={() => nudgeLedScreen('width', -2)}
                >
                  −
                </button>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={ledScreenConfig.width}
                  onChange={(e) => updateLedScreen('width', parseFloat(e.target.value))}
                  className="slider"
                />
                <button
                  className="control-btn plus"
                  onClick={() => nudgeLedScreen('width', 2)}
                >
                  +
                </button>
              </div>
              <div className="value-display">{Math.round(ledScreenConfig.width)}%</div>
            </div>

            <div className="control-group">
              <label>LED Height (%)</label>
              <div className="slider-container">
                <button
                  className="control-btn minus"
                  onClick={() => nudgeLedScreen('height', -2)}
                >
                  −
                </button>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={ledScreenConfig.height}
                  onChange={(e) => updateLedScreen('height', parseFloat(e.target.value))}
                  className="slider"
                />
                <button
                  className="control-btn plus"
                  onClick={() => nudgeLedScreen('height', 2)}
                >
                  +
                </button>
              </div>
              <div className="value-display">{Math.round(ledScreenConfig.height)}%</div>
            </div>
          </div>
        </div>

        <div className="virtual-studio-display">
          <canvas ref={canvasRef} className="studio-canvas" />
          {!backgroundImage && (
            <div className="placeholder-message">
              <p>No background image - using black background. Upload a background image to customize.</p>
            </div>
          )}
        </div>
      </div>

      {/* Hidden video element for webcam */}
      <video
        ref={videoRef}
        style={{ display: 'none' }}
        autoPlay
        playsInline
        muted
      />

      {/* Hidden video element for LED screen */}
      <video
        ref={ledVideoRef}
        style={{ display: 'none' }}
        loop
        muted
        playsInline
      />
    </div>
  );
};

export default VirtualStudioSmart;

