import React, { useRef, useState, useEffect } from 'react';
import { 
  Upload, 
  Sparkles, 
  Scan,
  Maximize2,
  Move
} from 'lucide-react';
import { renderRealisticTextCanvas } from '../utils/realismFilters';

export default function CanvasStage({
  currentDoc,
  activeOcrItems,
  ocrWords,
  selectionMode = 'words',
  selectedId,
  onSelectWord,
  textLayers,
  onUpdateTextLayer,
  onCommitLayer,
  showOcrBoxes,
  zoom,
  setZoom,
  onUploadClick,
  onLoadSample,
  isProcessing,
  processStatus,
  processProgress
}) {
  const containerRef = useRef(null);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const panMovedRef = useRef(false);
  const [containerSize, setContainerSize] = useState({ width: 900, height: 650 });

  // Layer dragging state
  const [draggingLayerId, setDraggingLayerId] = useState(null);
  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, origLeft: 0, origTop: 0 });

  const itemsToRender = activeOcrItems || ocrWords || [];

  // Update container size on resize
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setContainerSize({
          width: containerRef.current.clientWidth || 900,
          height: containerRef.current.clientHeight || 650
        });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Center fit whenever a new document is loaded
  useEffect(() => {
    if (!currentDoc || !containerRef.current) return;
    const cw = containerRef.current.clientWidth || 900;
    const ch = containerRef.current.clientHeight || 650;

    const scaleX = (cw - 48) / currentDoc.width;
    const scaleY = (ch - 48) / currentDoc.height;
    const fitScale = Math.min(scaleX, scaleY, 1);

    const initialZoom = Math.max(10, Math.round(fitScale * 100));
    setZoom(initialZoom);
    setPanOffset({ x: 0, y: 0 });
  }, [currentDoc?.name, currentDoc?.width, currentDoc?.height, setZoom]);

  // Calculate responsive scale and offsets
  const baseScale = currentDoc ? Math.min(
    (containerSize.width - 48) / currentDoc.width,
    (containerSize.height - 48) / currentDoc.height,
    1
  ) : 1;

  const scale = baseScale * (zoom / 100);
  const renderedW = currentDoc ? Math.round(currentDoc.width * scale) : 0;
  const renderedH = currentDoc ? Math.round(currentDoc.height * scale) : 0;

  const offsetX = currentDoc ? Math.round((containerSize.width - renderedW) / 2) + panOffset.x : 0;
  const offsetY = currentDoc ? Math.round((containerSize.height - renderedH) / 2) + panOffset.y : 0;

  // Layer Drag Initiation
  const handleStartLayerDrag = (e, layerId) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectWord(layerId);
    const layer = textLayers[layerId];
    if (!layer || !layer.bbox) return;

    setDraggingLayerId(layerId);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      origLeft: layer.bbox.left,
      origTop: layer.bbox.top
    };
  };

  // Pan / Drag Handling
  const handleMouseDown = (e) => {
    panMovedRef.current = false;
    if (
      e.button === 1 ||
      e.altKey ||
      (e.button === 0 && (e.target === containerRef.current || e.target.classList?.contains('canvas-frame')))
    ) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
    }
  };

  const handleStageClick = (e) => {
    if (panMovedRef.current) return;
    if (selectedId && currentDoc) {
      onSelectWord(null);
    }
  };

  const handleMouseMove = (e) => {
    // 1. Layer Dragging
    if (draggingLayerId && textLayers[draggingLayerId]) {
      const dx = (e.clientX - dragStartRef.current.mouseX) / scale;
      const dy = (e.clientY - dragStartRef.current.mouseY) / scale;
      const newLeft = Math.round(dragStartRef.current.origLeft + dx);
      const newTop = Math.round(dragStartRef.current.origTop + dy);

      onUpdateTextLayer(draggingLayerId, {
        bbox: {
          ...textLayers[draggingLayerId].bbox,
          left: newLeft,
          top: newTop
        }
      });
      return;
    }

    // 2. Viewport Panning
    if (isPanning) {
      const nextX = e.clientX - panStartRef.current.x;
      const nextY = e.clientY - panStartRef.current.y;
      if (Math.hypot(nextX - panOffset.x, nextY - panOffset.y) > 4) {
        panMovedRef.current = true;
      }
      setPanOffset({
        x: nextX,
        y: nextY
      });
    }
  };

  const handleMouseUp = () => {
    if (draggingLayerId) {
      setDraggingLayerId(null);
      if (onCommitLayer) onCommitLayer();
    }
    setIsPanning(false);
  };

  // Wheel Zoom
  const handleWheel = (e) => {
    if (!currentDoc) return;
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
    setZoom(prev => Math.max(10, Math.min(500, Math.round(prev * zoomFactor))));
  };

  return (
    <div 
      className="canvas-stage"
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onClick={handleStageClick}
      onWheel={handleWheel}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Empty State Card */}
      {!currentDoc ? (
        <div className="empty-state-card">
          <div className="empty-icon-glow">
            <Scan size={36} className="text-rose-500" />
          </div>
          <h2>Upload an image or document</h2>
          <p>
            PhoText will scan the text with OCR, extract the exact typography attributes, 
            and let you replace content in-place with photorealistic print quality.
          </p>
          <div className="empty-actions">
            <button 
              type="button" 
              className="btn btn-primary rainbow-btn"
              onClick={onUploadClick}
              disabled={isProcessing}
            >
              <Upload size={17} />
              <span>Upload Image</span>
            </button>
            <button 
              type="button" 
              className="btn btn-secondary"
              onClick={onLoadSample}
              disabled={isProcessing}
            >
              <Sparkles size={16} className="text-rose-500" />
              <span>Try Sample Document</span>
            </button>
          </div>
          <div className="empty-formats">
            <span>Supports PNG, JPG, JPEG, and WebP images</span>
          </div>
        </div>
      ) : (
        /* Workspace Canvas Frame */
        <div className="canvas-frame" style={{ width: '100%', height: '100%', position: 'relative' }}>
          <div 
            className="canvas-viewport"
            style={{
              position: 'absolute',
              left: `${offsetX}px`,
              top: `${offsetY}px`,
              width: `${renderedW}px`,
              height: `${renderedH}px`,
              boxShadow: '0 12px 36px rgba(0, 0, 0, 0.45)',
              borderRadius: '3px',
              backgroundColor: '#ffffff',
              overflow: 'visible',
            }}
          >
            {/* 1. Base Photo / Scanned Document (Hardware Accelerated) */}
            <img 
              src={currentDoc.dataUrl} 
              alt="Source Document"
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                userSelect: 'none',
                pointerEvents: 'none',
                borderRadius: '3px',
              }}
            />

            {/* 1.5. Seamless Inpainted Background Patches (erases original text naturally) */}
            {Object.values(textLayers).map((layer) => {
              const replacement = layer.style?.replacement !== undefined ? layer.style.replacement : layer.text;
              const isModified = replacement !== layer.text || layer.style?.isCustomized;
              if (!isModified || !layer.cleanPatch?.dataUrl) return null;
              return (
                <img
                  key={`patch-${layer.id}`}
                  src={layer.cleanPatch.dataUrl}
                  alt=""
                  style={{
                    position: 'absolute',
                    left: `${Math.round(layer.cleanPatch.left * scale)}px`,
                    top: `${Math.round(layer.cleanPatch.top * scale)}px`,
                    width: `${Math.round(layer.cleanPatch.width * scale)}px`,
                    height: `${Math.round(layer.cleanPatch.height * scale)}px`,
                    pointerEvents: 'none',
                    userSelect: 'none',
                    zIndex: 10,
                  }}
                />
              );
            })}

            {/* 2. Editable Text Replacement Layers */}
            {Object.values(textLayers).map((layer) => (
              <EditableTextLayer
                key={layer.id}
                layer={layer}
                scale={scale}
                isSelected={selectedId === layer.id}
                isDragging={draggingLayerId === layer.id}
                onSelect={() => onSelectWord(layer.id)}
                onStartDrag={(e) => handleStartLayerDrag(e, layer.id)}
              />
            ))}

            {/* 3. OCR Bounding Box Overlays (hidden for edited items so text looks 100% natural) */}
            {showOcrBoxes && itemsToRender && itemsToRender.map((item) => {
              const isSelected = selectedId === item.id;
              const layer = textLayers[item.id];
              const isEdited = layer && (layer.style.replacement !== layer.text || layer.style.isCustomized);
              if (isEdited) return null;

              const boxLeft = Math.round(item.bbox.left * scale);
              const boxTop = Math.round(item.bbox.top * scale);
              const boxWidth = Math.max(6, Math.round(item.bbox.width * scale));
              const boxHeight = Math.max(6, Math.round(item.bbox.height * scale));

              return (
                <div
                  key={item.id}
                  className={`ocr-box-overlay ${isSelected ? 'selected' : ''} ${isEdited ? 'edited' : ''}`}
                  style={{
                    position: 'absolute',
                    left: `${boxLeft}px`,
                    top: `${boxTop}px`,
                    width: `${boxWidth}px`,
                    height: `${boxHeight}px`,
                    cursor: 'pointer',
                    zIndex: 20,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectWord(item.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectWord(item.id);
                    setTimeout(() => {
                      const el = document.getElementById('text-replacement');
                      if (el) { el.focus(); el.select(); }
                    }, 40);
                  }}
                  title={`Click to edit: "${item.text}" (${Math.round(item.confidence || 95)}% conf)`}
                >
                  <span className="ocr-box-badge">
                    {item.text.slice(0, 16)}{item.text.length > 16 ? '…' : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Processing Overlay */}
      {isProcessing && (
        <div className="processing-overlay">
          <div className="processing-card">
            <div className="scan-laser-animation" />
            <div className="processing-spinner" />
            <h4>{processStatus || 'Processing...'}</h4>
            <div className="progress-bar-track">
              <div 
                className="progress-bar-fill" 
                style={{ width: `${processProgress || 45}%` }} 
              />
            </div>
            <span className="progress-text">{processProgress || 45}%</span>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent: Live Editable Text Layer with Realism Shaders & Background Cover Patch
function EditableTextLayer({ layer, scale, isSelected, isDragging, onSelect, onStartDrag }) {
  const { bbox, style, text } = layer;
  if (!bbox) return null;

  const replacement = style.replacement !== undefined ? style.replacement : text;
  const isCustomText = layer.id.startsWith('custom-text-');
  const isModified = (replacement !== text) || style.isCustomized || isCustomText;

  // Unmodified text preserves the pristine high-resolution scan pixels underneath
  if (!isModified) {
    return null;
  }

  const renderedShader = renderRealisticTextCanvas({
    text: replacement,
    fontFamily: style.fontFamily || 'Inter',
    fontSize: style.fontSize || 24,
    fontWeight: style.fontWeight || 400,
    color: style.color || '#111827',
    backgroundColor: style.backgroundColor || 'transparent',
    coverOriginal: style.coverOriginal === true,
    italic: style.italic || false,
    letterSpacing: style.letterSpacing || 0,
    lineHeight: style.lineHeight || 105,
    opacity: style.opacity !== undefined ? style.opacity : 100,
    anchorBaselineY: style.anchorBaselineY,
    baselineOffset: style.baselineOffset || 0,
    inkSpreadEffect: style.inkSpreadEffect || 0,
    opacityJitterEffect: style.opacityJitterEffect || 0,
    jpegCompressionEffect: style.jpegCompressionEffect || 0,
    noiseGrainEffect: style.noiseGrainEffect || 0,
    blurSoftnessEffect: style.blurSoftnessEffect || 0,
    documentQualityEffect: style.documentQualityEffect || 0,
    width: bbox.width,
    height: bbox.height,
  });

  const pad = renderedShader.padding;
  const leftPx = Math.round((bbox.left - pad) * scale);
  const topPx = Math.round((bbox.top - pad) * scale);
  const widthPx = Math.round(renderedShader.width * scale);
  const heightPx = Math.round(renderedShader.height * scale);

  return (
    <div
      className={`editable-text-layer ${isSelected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
      style={{
        position: 'absolute',
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${widthPx}px`,
        height: `${heightPx}px`,
        cursor: isSelected ? 'grab' : 'pointer',
        zIndex: isSelected ? 35 : 25,
      }}
      onMouseDown={onStartDrag}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      title="Click to select; drag to reposition anywhere on the canvas"
    >
      <img
        src={renderedShader.canvas.toDataURL()}
        alt="Edited Text Layer"
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          userSelect: 'none',
          pointerEvents: 'none',
        }}
      />
      {isSelected && (
        <>
          <div 
            style={{
              position: 'absolute',
              inset: `${Math.round(pad * scale) - 2}px`,
              border: '2px solid #f43f5e',
              borderRadius: '2px',
              pointerEvents: 'none',
              boxShadow: '0 0 10px rgba(244, 63, 94, 0.4)',
            }}
          />
          {/* Drag & Move Handle */}
          <div
            className="layer-drag-handle"
            onMouseDown={onStartDrag}
            title="Drag to move text layer"
            style={{
              position: 'absolute',
              left: `${Math.round(pad * scale) - 10}px`,
              top: `${Math.round(pad * scale) - 10}px`,
              width: '20px',
              height: '20px',
              backgroundColor: '#f43f5e',
              color: '#ffffff',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'grab',
              zIndex: 40,
              boxShadow: '0 2px 6px rgba(0, 0, 0, 0.4)',
            }}
          >
            <Move size={11} />
          </div>
        </>
      )}
    </div>
  );
}
