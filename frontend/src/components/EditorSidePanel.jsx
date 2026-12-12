import React, { useState } from 'react';
import { 
  Type, 
  Bold, 
  Italic, 
  Trash2, 
  Wand2, 
  Sliders, 
  Info, 
  Palette, 
  CheckCircle2, 
  Sparkles,
  Layers,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Square,
  Move
} from 'lucide-react';

const FONT_OPTIONS = [
  { value: 'Courier Prime', label: 'Courier Prime (Terminal Monospace)', category: 'Monospace' },
  { value: 'Inter', label: 'Inter (Modern Sans)', category: 'Sans-Serif' },
  { value: 'Arial', label: 'Arial (Universal Standard)', category: 'Sans-Serif' },
  { value: 'Roboto', label: 'Roboto (Clean Neo-Grotesque)', category: 'Sans-Serif' },
  { value: 'Poppins', label: 'Poppins (Geometric Rounded)', category: 'Sans-Serif' },
  { value: 'Montserrat', label: 'Montserrat (Editorial Sans)', category: 'Sans-Serif' },
  { value: 'Outfit', label: 'Outfit (Modern Display)', category: 'Sans-Serif' },
  { value: 'Lato', label: 'Lato (Humanist Sans)', category: 'Sans-Serif' },
  { value: 'Georgia', label: 'Georgia (Classic Serif)', category: 'Serif' },
  { value: 'Times New Roman', label: 'Times New Roman (Formal Serif)', category: 'Serif' },
  { value: 'Playfair Display', label: 'Playfair Display (High-Contrast Serif)', category: 'Serif' },
  { value: 'Merriweather', label: 'Merriweather (Literary Serif)', category: 'Serif' },
];

export default function EditorSidePanel({
  selectedItem,
  selectionMode = 'words',
  onUpdateStyle,
  onUpdateBbox,
  onInpaintOriginal,
  onDeleteSelected,
  onDeselect,
  detectedCount,
  imageDimensions,
  hasImage,
  isProcessing
}) {
  const [showRealismEffects, setShowRealismEffects] = useState(false);

  if (!hasImage) {
    return (
      <aside className="editor-panel">
        <div className="panel-empty-guide">
          <div className="panel-empty-icon">
            <Layers size={32} />
          </div>
          <h3>Document Studio</h3>
          <p>Upload a photo, screenshot, or PDF document to scan text regions and edit typography in-place.</p>
        </div>
      </aside>
    );
  }

  if (!selectedItem) {
    return (
      <aside className="editor-panel">
        <div className="panel-overview">
          <div className="panel-section-title">
            <Info size={16} />
            <span>Document Overview</span>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-value">{detectedCount}</span>
              <span className="stat-label">
                {selectionMode === 'words' ? 'Detected Words' : 'Detected Lines'}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-value">{imageDimensions?.width || 0}×{imageDimensions?.height || 0}</span>
              <span className="stat-label">Canvas Resolution</span>
            </div>
          </div>

          <div className="hint-card">
            <div className="hint-header">
              <Sparkles size={16} className="text-rose-500" />
              <span className="font-semibold">Selection Mode</span>
            </div>
            <p>
              Current mode: <strong>{selectionMode === 'words' ? 'Word Mode (Granular)' : 'Line Mode (Whole Statements)'}</strong>.
              Use the toolbar toggle above to switch between editing individual words (e.g. username) or entire command lines.
            </p>
          </div>

          <div className="hint-card">
            <div className="hint-header">
              <Move size={16} className="text-cyan-500" />
              <span className="font-semibold">Drag & Reposition</span>
            </div>
            <p>
              Click any text block or added text and <strong>drag it anywhere on the canvas</strong>. You can also fine-tune coordinates pixel-by-pixel using the position controls.
            </p>
          </div>
        </div>
      </aside>
    );
  }

  // Properties of the selected item
  const style = selectedItem.style || {};
  const originalText = selectedItem.text || '';
  const currentReplacement = style.replacement !== undefined ? style.replacement : originalText;
  const isEdited = currentReplacement !== originalText || style.isCustomized;

  const handleTextChange = (e) => {
    onUpdateStyle({ replacement: e.target.value });
  };

  const handleRevertText = () => {
    onUpdateStyle({ replacement: originalText, isCustomized: false });
  };

  return (
    <aside className="editor-panel active-editor">
      <div className="panel-header">
        <div className="panel-header-title">
          <Type size={18} className="text-rose-500" />
          <span>{selectedItem.id?.startsWith('custom-text-') ? 'Custom Text Layer' : (selectionMode === 'words' ? 'Edit Word' : 'Edit Line')}</span>
        </div>
        <div className="flex items-center gap-2">
          {selectedItem.confidence && (
            <span className="confidence-badge" title="OCR neural confidence score">
              <CheckCircle2 size={12} />
              {Math.round(selectedItem.confidence)}% OCR
            </span>
          )}
        </div>
      </div>

      <div className="panel-content">
        {/* Original Text Badge & Revert Button */}
        {originalText && !selectedItem.id?.startsWith('custom-text-') && (
          <div className="original-text-banner">
            <span className="original-label">Original:</span>
            <span className="original-val font-mono">{originalText}</span>
            {isEdited && (
              <button
                type="button"
                className="revert-btn"
                onClick={handleRevertText}
                title="Reset replacement to original OCR text"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {/* Replacement Text Area */}
        <div className="control-group">
          <label className="control-label" htmlFor="text-replacement">
            Replacement Text
          </label>
          <textarea
            id="text-replacement"
            className="text-input-area"
            rows={2}
            value={currentReplacement}
            onChange={handleTextChange}
            placeholder="Type replacement text here..."
            autoFocus
          />
        </div>

        {/* Position & Movement Controls (Drag & Pixel Nudge) */}
        <div className="control-group">
          <div className="slider-label-row">
            <span className="control-label flex items-center gap-1">
              <Move size={12} className="text-rose-500" />
              <span>Position & Movement</span>
            </span>
            <span className="slider-val font-mono">
              X: {Math.round(selectedItem.bbox?.left || 0)}, Y: {Math.round(selectedItem.bbox?.top || 0)} px
            </span>
          </div>

          <div className="control-row items-center">
            <div className="flex-1 flex items-center gap-1">
              <span className="coord-label">X:</span>
              <input
                type="number"
                className="number-input flex-1"
                value={Math.round(selectedItem.bbox?.left || 0)}
                onChange={(e) => onUpdateBbox && onUpdateBbox({ left: parseInt(e.target.value) || 0 })}
                title="X Coordinate in pixels"
              />
              <button 
                type="button" 
                className="nudge-btn" 
                onClick={() => onUpdateBbox && onUpdateBbox({ left: (selectedItem.bbox?.left || 0) - 1 })}
                title="Nudge Left 1px"
              >
                <ChevronLeft size={14} />
              </button>
              <button 
                type="button" 
                className="nudge-btn" 
                onClick={() => onUpdateBbox && onUpdateBbox({ left: (selectedItem.bbox?.left || 0) + 1 })}
                title="Nudge Right 1px"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="flex-1 flex items-center gap-1">
              <span className="coord-label">Y:</span>
              <input
                type="number"
                className="number-input flex-1"
                value={Math.round(selectedItem.bbox?.top || 0)}
                onChange={(e) => onUpdateBbox && onUpdateBbox({ top: parseInt(e.target.value) || 0 })}
                title="Y Coordinate in pixels"
              />
              <button 
                type="button" 
                className="nudge-btn" 
                onClick={() => onUpdateBbox && onUpdateBbox({ top: (selectedItem.bbox?.top || 0) - 1 })}
                title="Nudge Up 1px"
              >
                <ChevronUp size={14} />
              </button>
              <button 
                type="button" 
                className="nudge-btn" 
                onClick={() => onUpdateBbox && onUpdateBbox({ top: (selectedItem.bbox?.top || 0) + 1 })}
                title="Nudge Down 1px"
              >
                <ChevronDown size={14} />
              </button>
            </div>
          </div>
          <span className="helper-hint">💡 Tip: You can also drag the text directly on the canvas to move it anywhere!</span>
        </div>

        {/* Font Family */}
        <div className="control-group">
          <label className="control-label" htmlFor="font-family-select">
            Font Family
          </label>
          <select
            id="font-family-select"
            className="select-input"
            value={style.fontFamily || 'Inter'}
            onChange={(e) => onUpdateStyle({ fontFamily: e.target.value })}
          >
            <optgroup label="Monospace (Code & Terminal)">
              <option value="Courier Prime" style={{ fontFamily: 'Courier Prime, monospace' }}>
                Courier Prime (Terminal Monospace)
              </option>
            </optgroup>
            <optgroup label="Sans-Serif">
              <option value="Inter" style={{ fontFamily: 'Inter, sans-serif' }}>Inter (Clean Modern Sans)</option>
              <option value="Arial" style={{ fontFamily: 'Arial, sans-serif' }}>Arial (Universal Standard)</option>
              <option value="Roboto" style={{ fontFamily: 'Roboto, sans-serif' }}>Roboto (Clean Neo-Grotesque)</option>
              <option value="Poppins" style={{ fontFamily: 'Poppins, sans-serif' }}>Poppins (Geometric Rounded)</option>
              <option value="Montserrat" style={{ fontFamily: 'Montserrat, sans-serif' }}>Montserrat (Editorial Sans)</option>
              <option value="Outfit" style={{ fontFamily: 'Outfit, sans-serif' }}>Outfit (Modern Display)</option>
              <option value="Lato" style={{ fontFamily: 'Lato, sans-serif' }}>Lato (Humanist Sans)</option>
            </optgroup>
            <optgroup label="Serif">
              <option value="Georgia" style={{ fontFamily: 'Georgia, serif' }}>Georgia (Classic Serif)</option>
              <option value="Times New Roman" style={{ fontFamily: 'Times New Roman, serif' }}>Times New Roman (Formal Serif)</option>
              <option value="Playfair Display" style={{ fontFamily: 'Playfair Display, serif' }}>Playfair Display (High-Contrast Serif)</option>
              <option value="Merriweather" style={{ fontFamily: 'Merriweather, serif' }}>Merriweather (Literary Serif)</option>
            </optgroup>
          </select>
        </div>

        {/* Font Size & Weight Row */}
        <div className="control-row">
          <div className="control-group flex-1">
            <label className="control-label">Font Size (px)</label>
            <div className="number-slider-group">
              <input
                type="number"
                min="8"
                max="180"
                className="number-input"
                value={style.fontSize || 24}
                onChange={(e) => onUpdateStyle({ fontSize: Math.max(8, parseInt(e.target.value) || 12) })}
              />
              <input
                type="range"
                min="8"
                max="120"
                className="slider-input"
                value={style.fontSize || 24}
                onChange={(e) => onUpdateStyle({ fontSize: parseInt(e.target.value) })}
              />
            </div>
          </div>

          <div className="control-group flex-1">
            <label className="control-label">Font Weight</label>
            <select
              className="select-input"
              value={style.fontWeight || 400}
              onChange={(e) => onUpdateStyle({ fontWeight: parseInt(e.target.value) })}
            >
              <option value="300">300 (Light)</option>
              <option value="400">400 (Regular)</option>
              <option value="500">500 (Medium)</option>
              <option value="600">600 (Semi Bold)</option>
              <option value="700">700 (Bold)</option>
              <option value="800">800 (Extra Bold)</option>
            </select>
          </div>
        </div>

        {/* Typography Formatting & Color Swatches */}
        <div className="control-row items-center">
          <div className="format-toggles">
            <button
              type="button"
              className={`toggle-btn ${style.bold ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ bold: !style.bold, fontWeight: !style.bold ? 700 : 400 })}
              title="Bold"
            >
              <Bold size={16} />
            </button>
            <button
              type="button"
              className={`toggle-btn ${style.italic ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ italic: !style.italic })}
              title="Italic"
            >
              <Italic size={16} />
            </button>
          </div>

          {/* Text Color Picker */}
          <div className="color-picker-group flex-1" title="Text Color">
            <div className="color-swatch-wrapper">
              <input
                type="color"
                className="color-picker-native"
                value={style.color || '#111827'}
                onChange={(e) => onUpdateStyle({ color: e.target.value })}
              />
              <div 
                className="color-swatch-preview" 
                style={{ backgroundColor: style.color || '#111827' }} 
              />
            </div>
            <input
              type="text"
              className="color-hex-input"
              value={style.color || '#111827'}
              onChange={(e) => onUpdateStyle({ color: e.target.value })}
              title="Text Hex Color"
            />
          </div>
        </div>

        {/* Background Cover Patch Settings */}
        <div className="control-group">
          <div className="slider-label-row">
            <span className="control-label">Background Cover Patch</span>
            <span className="slider-val font-mono">{style.backgroundColor || '#ffffff'}</span>
          </div>
          <div className="color-picker-group">
            <div className="color-swatch-wrapper">
              <input
                type="color"
                className="color-picker-native"
                value={style.backgroundColor || '#ffffff'}
                onChange={(e) => onUpdateStyle({ backgroundColor: e.target.value })}
              />
              <div 
                className="color-swatch-preview" 
                style={{ backgroundColor: style.backgroundColor || '#ffffff' }} 
              />
            </div>
            <input
              type="text"
              className="color-hex-input flex-1"
              value={style.backgroundColor || '#ffffff'}
              onChange={(e) => onUpdateStyle({ backgroundColor: e.target.value })}
              title="Background Patch Hex Color"
            />
            <label className="cover-toggle-label" title="Cover original text beneath replacement">
              <input
                type="checkbox"
                checked={style.coverOriginal === true}
                onChange={(e) => onUpdateStyle({ coverOriginal: e.target.checked })}
              />
              <span>Cover Original</span>
            </label>
          </div>
        </div>

        {/* Baseline Alignment & Spacing */}
        <div className="control-group">
          <div className="slider-label-row">
            <span className="control-label">Baseline Vertical Align</span>
            <span className="slider-val">{style.baselineOffset || 0}px</span>
          </div>
          <input
            type="range"
            min="-10"
            max="10"
            step="0.5"
            className="slider-input"
            value={style.baselineOffset || 0}
            onChange={(e) => onUpdateStyle({ baselineOffset: parseFloat(e.target.value) })}
          />
        </div>

        <div className="control-group">
          <div className="slider-label-row">
            <span className="control-label">Letter Spacing</span>
            <span className="slider-val">{style.letterSpacing || 0}px</span>
          </div>
          <input
            type="range"
            min="-3"
            max="25"
            step="0.5"
            className="slider-input"
            value={style.letterSpacing || 0}
            onChange={(e) => onUpdateStyle({ letterSpacing: parseFloat(e.target.value) })}
          />
        </div>

        <div className="control-group">
          <div className="slider-label-row">
            <span className="control-label">Text Opacity</span>
            <span className="slider-val">{style.opacity !== undefined ? style.opacity : 100}%</span>
          </div>
          <input
            type="range"
            min="10"
            max="100"
            className="slider-input"
            value={style.opacity !== undefined ? style.opacity : 100}
            onChange={(e) => onUpdateStyle({ opacity: parseInt(e.target.value) })}
          />
        </div>

        {/* Realistic Effects Accordion */}
        <div className="accordion-section">
          <button
            type="button"
            className="accordion-header"
            onClick={() => setShowRealismEffects(prev => !prev)}
          >
            <div className="flex items-center gap-2">
              <Sliders size={16} className="text-rose-500" />
              <span className="font-bold text-sm">Realism & Aging Filters</span>
            </div>
            {showRealismEffects ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showRealismEffects && (
            <div className="accordion-body">
              {/* 1. Ink Spread */}
              <div className="control-group">
                <div className="slider-label-row">
                  <span className="control-label" title="Simulates paper ink capillary bleed">Ink Bleed & Spread</span>
                  <span className="slider-val">{style.inkSpreadEffect || 0}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="slider-input"
                  value={style.inkSpreadEffect || 0}
                  onChange={(e) => onUpdateStyle({ inkSpreadEffect: parseInt(e.target.value) })}
                />
              </div>

              {/* 2. Noise & Film Grain */}
              <div className="control-group">
                <div className="slider-label-row">
                  <span className="control-label" title="Simulates camera sensor ISO noise">Noise / Film Grain</span>
                  <span className="slider-val">{style.noiseGrainEffect || 0}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="slider-input"
                  value={style.noiseGrainEffect || 0}
                  onChange={(e) => onUpdateStyle({ noiseGrainEffect: parseInt(e.target.value) })}
                />
              </div>

              {/* 3. JPEG Compression */}
              <div className="control-group">
                <div className="slider-label-row">
                  <span className="control-label" title="Emulates 8x8 DCT compression blockiness">JPEG DCT Artifacts</span>
                  <span className="slider-val">{style.jpegCompressionEffect || 0}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="slider-input"
                  value={style.jpegCompressionEffect || 0}
                  onChange={(e) => onUpdateStyle({ jpegCompressionEffect: parseInt(e.target.value) })}
                />
              </div>

              {/* 4. Opacity Jitter */}
              <div className="control-group">
                <div className="slider-label-row">
                  <span className="control-label" title="Micro-variations in ink/toner opacity">Opacity Jitter</span>
                  <span className="slider-val">{style.opacityJitterEffect || 0}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="slider-input"
                  value={style.opacityJitterEffect || 0}
                  onChange={(e) => onUpdateStyle({ opacityJitterEffect: parseInt(e.target.value) })}
                />
              </div>

              {/* 5. Blur / Softness */}
              <div className="control-group">
                <div className="slider-label-row">
                  <span className="control-label" title="Removes digital vector sharpness to blend with photo">Optical Blur / Softness</span>
                  <span className="slider-val">{style.blurSoftnessEffect || 0}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="slider-input"
                  value={style.blurSoftnessEffect || 0}
                  onChange={(e) => onUpdateStyle({ blurSoftnessEffect: parseInt(e.target.value) })}
                />
              </div>

              {/* 6. Document Quality */}
              <div className="control-group">
                <div className="slider-label-row">
                  <span className="control-label" title="Paper tone aging and scanner curve">Document Aging</span>
                  <span className="slider-val">{style.documentQualityEffect || 0}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="slider-input"
                  value={style.documentQualityEffect || 0}
                  onChange={(e) => onUpdateStyle({ documentQualityEffect: parseInt(e.target.value) })}
                />
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="panel-actions-wrapper">
          {/* AI Inpaint & Erase */}
          <button
            type="button"
            className="btn btn-primary inpaint-btn"
            onClick={onInpaintOriginal}
            disabled={isProcessing}
            title="Erase the original text from the photo background using AI inpainting"
          >
            <Wand2 size={16} />
            <span>AI Inpaint & Erase Original</span>
          </button>

          {/* Delete Layer */}
          <button
            type="button"
            className="btn btn-danger delete-btn"
            onClick={onDeleteSelected}
            disabled={isProcessing}
            title="Delete this text layer"
          >
            <Trash2 size={16} />
            <span>Delete Text</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
