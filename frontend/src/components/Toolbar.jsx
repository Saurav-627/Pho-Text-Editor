import React from 'react';
import { 
  ZoomIn, 
  ZoomOut, 
  Maximize2, 
  RotateCcw, 
  RotateCw, 
  Plus, 
  Eye, 
  EyeOff, 
  Wand2, 
  Layers,
  Type,
  AlignLeft,
  Image as ImageIcon
} from 'lucide-react';

export default function Toolbar({
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onZoom100,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onAddText,
  showOcrBoxes,
  onToggleOcrBoxes,
  selectionMode = 'words',
  onSelectionModeChange,
  detectedCount,
  imageDimensions,
  hasImage,
  isProcessing
}) {
  return (
    <div className="toolbar">
      <div className="toolbar-left">
        {/* Add Text Object */}
        <button
          type="button"
          className="btn btn-secondary toolbar-action-btn"
          onClick={onAddText}
          disabled={!hasImage || isProcessing}
          title="Add a custom text box to the image"
        >
          <Plus size={16} />
          <span>Add Text</span>
        </button>

        {/* Selection Mode: Words vs. Lines */}
        {hasImage && detectedCount > 0 && onSelectionModeChange && (
          <div className="selection-mode-toggle" title="Switch text selection mode">
            <button
              type="button"
              className={`mode-btn ${selectionMode === 'words' ? 'active' : ''}`}
              onClick={() => onSelectionModeChange('words')}
              title="Word Mode: Select and edit individual words (e.g. Subesh)"
            >
              <Type size={13} />
              <span>Words</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${selectionMode === 'lines' ? 'active' : ''}`}
              onClick={() => onSelectionModeChange('lines')}
              title="Line Mode: Select and edit whole statements / lines"
            >
              <AlignLeft size={13} />
              <span>Lines</span>
            </button>
          </div>
        )}

        {/* Toggle OCR Bounding Box Highlights */}
        {hasImage && detectedCount > 0 && (
          <button
            type="button"
            className={`btn ${showOcrBoxes ? 'btn-active' : 'btn-secondary'} toolbar-action-btn`}
            onClick={onToggleOcrBoxes}
            title={showOcrBoxes ? "Hide detected text boxes" : "Show detected text boxes"}
          >
            {showOcrBoxes ? <Eye size={16} /> : <EyeOff size={16} />}
            <span>Boxes ({detectedCount})</span>
          </button>
        )}

        {/* Undo / Redo */}
        <div className="toolbar-divider" />
        <button
          type="button"
          className="btn btn-icon"
          onClick={onUndo}
          disabled={!canUndo || isProcessing}
          title="Undo canvas action"
        >
          <RotateCcw size={16} />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onRedo}
          disabled={!canRedo || isProcessing}
          title="Redo canvas action"
        >
          <RotateCw size={16} />
        </button>
      </div>

      <div className="toolbar-right">
        {/* Image Dimensions Info */}
        {hasImage && imageDimensions && (
          <div className="toolbar-info-chip" title="Original Image Dimensions">
            <ImageIcon size={14} />
            <span>{imageDimensions.width} × {imageDimensions.height} px</span>
          </div>
        )}

        {/* Zoom Controls */}
        <div className="zoom-controls">
          <button
            type="button"
            className="btn btn-icon"
            onClick={onZoomOut}
            disabled={!hasImage}
            title="Zoom Out (-)"
          >
            <ZoomOut size={16} />
          </button>

          <button
            type="button"
            className="zoom-level-btn"
            onClick={onZoom100}
            disabled={!hasImage}
            title="Click to reset to 100%"
          >
            {Math.round(zoom)}%
          </button>

          <button
            type="button"
            className="btn btn-icon"
            onClick={onZoomIn}
            disabled={!hasImage}
            title="Zoom In (+)"
          >
            <ZoomIn size={16} />
          </button>

          <button
            type="button"
            className="btn btn-icon"
            onClick={onZoomFit}
            disabled={!hasImage}
            title="Fit to Screen"
          >
            <Maximize2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
