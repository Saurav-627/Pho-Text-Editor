import React, { useState, useRef, useEffect } from 'react';
import { 
  Upload, 
  Download, 
  Share2, 
  Sun, 
  Moon, 
  Smartphone, 
  Sparkles, 
  FileText,
  ChevronDown,
  Check
} from 'lucide-react';

export default function Navbar({ 
  onUploadFile, 
  onLoadSample, 
  onExport, 
  onOpenShare, 
  theme, 
  onToggleTheme,
  hasImage,
  isProcessing
}) {
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const fileInputRef = useRef(null);
  const exportMenuRef = useRef(null);

  // Listen for PWA beforeinstallprompt
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    const handleClickOutside = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      alert('To install PhoText on your device: open your browser menu and tap "Add to Home Screen" or "Install App".');
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
      e.target.value = ''; // Reset
    }
  };

  return (
    <header className="navbar">
      <div className="navbar-container">
        {/* Brand / Logo */}
        <div className="navbar-brand">
          <div className="brand-icon-wrapper">
            <img src="/icon.svg" alt="PhoText" className="brand-logo" />
            <span className="brand-badge">PWA</span>
          </div>
          <div className="brand-text">
            <span className="brand-name">PhoText</span>
            <span className="brand-tagline">AI Image & Text Inpainting Editor</span>
          </div>
        </div>

        {/* Center / Action Buttons */}
        <div className="navbar-actions">
          {/* File Upload Button */}
          <button 
            type="button" 
            className="btn btn-primary rainbow-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            title="Upload photo, screenshot, or PDF"
          >
            <Upload size={17} />
            <span>Upload Image / PDF</span>
          </button>
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileChange} 
            accept="image/png,image/jpeg,image/webp,image/jpg,application/pdf"
            style={{ display: 'none' }} 
          />

          {/* Sample Document Button */}
          <button 
            type="button" 
            className="btn btn-secondary"
            onClick={onLoadSample}
            disabled={isProcessing}
            title="Load sample receipt/invoice to test"
          >
            <Sparkles size={16} className="text-rose-500" />
            <span className="hidden-mobile">Try Sample</span>
          </button>

          {/* Export Dropdown */}
          <div className="dropdown-wrapper" ref={exportMenuRef}>
            <button 
              type="button" 
              className={`btn btn-secondary ${!hasImage ? 'btn-disabled' : ''}`}
              onClick={() => hasImage && setShowExportMenu(prev => !prev)}
              disabled={!hasImage || isProcessing}
              title="Export edited image without loss of quality"
            >
              <Download size={16} />
              <span>Export</span>
              <ChevronDown size={14} />
            </button>

            {showExportMenu && (
              <div className="dropdown-menu">
                <div className="dropdown-header">Export Format</div>
                <button 
                  type="button" 
                  className="dropdown-item" 
                  onClick={() => { onExport('png'); setShowExportMenu(false); }}
                >
                  <span className="font-semibold">PNG</span> (Lossless, High Quality)
                </button>
                <button 
                  type="button" 
                  className="dropdown-item" 
                  onClick={() => { onExport('jpeg'); setShowExportMenu(false); }}
                >
                  <span className="font-semibold">JPEG</span> (Standard Photo Quality)
                </button>
                <button 
                  type="button" 
                  className="dropdown-item" 
                  onClick={() => { onExport('webp'); setShowExportMenu(false); }}
                >
                  <span className="font-semibold">WebP</span> (Modern Compressed)
                </button>
                <button 
                  type="button" 
                  className="dropdown-item" 
                  onClick={() => { onExport('pdf'); setShowExportMenu(false); }}
                >
                  <span className="font-semibold">PDF Document</span> (Vector Page)
                </button>
              </div>
            )}
          </div>

          {/* Share Modal Trigger */}
          <button 
            type="button" 
            className="btn btn-ghost"
            onClick={onOpenShare}
            title="Share PhoText"
          >
            <Share2 size={16} />
            <span className="hidden-mobile">Share</span>
          </button>

          {/* PWA Install Button */}
          {!isInstalled && (
            <button 
              type="button" 
              className="btn btn-install"
              onClick={handleInstallClick}
              title="Install PhoText Progressive Web App"
            >
              <Smartphone size={16} />
              <span className="hidden-mobile">Install App</span>
            </button>
          )}

          {/* Theme Toggle (Dark / Light) */}
          <button 
            type="button" 
            className="btn btn-icon theme-toggle-btn"
            onClick={onToggleTheme}
            aria-label="Toggle Dark/Light Mode"
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </div>
    </header>
  );
}
