import React, { useState, useEffect, useRef } from 'react';
import { jsPDF } from 'jspdf';
import Navbar from './components/Navbar';
import Toolbar from './components/Toolbar';
import EditorSidePanel from './components/EditorSidePanel';
import CanvasStage from './components/CanvasStage';
import ShareModal from './components/ShareModal';

import { loadDocumentOrImage } from './utils/fileLoader';
import { requestOcr, requestCleanupText } from './utils/apiClient';
import { generateSampleDocument } from './utils/sampleImage';
import { 
  sampleBackgroundAndContrast, 
  refineTightBoundingBox, 
  getInkBounds,
  extractTextColor, 
  estimateFontSize, 
  estimateFontWeight, 
  estimateItalic,
  estimateFontFamily,
  refineFontWeightByIoU,
  computeAnchorBaselineY,
  computeBaselineOffset,
  estimateAutoRealism,
  createSeamlessClientPatch,
  measureRenderedTextWidth
} from './utils/imageAnalysis';
import { renderRealisticTextCanvas } from './utils/realismFilters';

export default function App() {
  // Theme state
  const [theme, setTheme] = useState(() => localStorage.getItem('photext_theme') || 'dark');
  
  // Document and OCR state
  const [currentDoc, setCurrentDoc] = useState(null);
  const [ocrWords, setOcrWords] = useState([]);
  const [ocrLines, setOcrLines] = useState([]);
  const [selectionMode, setSelectionMode] = useState('words'); // 'words' | 'lines'
  const [selectedId, setSelectedId] = useState(null);
  const [textLayers, setTextLayers] = useState({});
  const [showOcrBoxes, setShowOcrBoxes] = useState(true);

  // Active OCR items based on selection mode
  const activeOcrItems = selectionMode === 'words' ? ocrWords : ocrLines;

  // Zoom & Viewport state
  const [zoom, setZoom] = useState(100);

  // History for Undo / Redo
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Processing & Loading
  const [isProcessing, setIsProcessing] = useState(false);
  const [processStatus, setProcessStatus] = useState('');
  const [processProgress, setProcessProgress] = useState(0);

  // Modals
  const [showShareModal, setShowShareModal] = useState(false);

  // Cached ImageData for fast typography & patch extraction
  const cachedImgDataRef = useRef({ docUrl: null, imageData: null });

  const getCachedImageData = (doc = currentDoc) => {
    if (!doc?.image) return null;
    if (cachedImgDataRef.current.docUrl === doc.dataUrl && cachedImgDataRef.current.imageData) {
      return cachedImgDataRef.current.imageData;
    }
    const offscreen = document.createElement('canvas');
    offscreen.width = doc.width;
    offscreen.height = doc.height;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(doc.image, 0, 0);
    const imageData = ctx.getImageData(0, 0, doc.width, doc.height);
    cachedImgDataRef.current = { docUrl: doc.dataUrl, imageData };
    return imageData;
  };

  // Generate an OpenCV-inpainted background patch for a bbox (cropped for speed)
  const generateBackendCleanPatch = async (boxId, origBbox, doc = currentDoc) => {
    if (!doc?.image || !origBbox) return;
    try {
      const margin = 24;
      const cx = Math.max(0, Math.floor(origBbox.left) - margin);
      const cy = Math.max(0, Math.floor(origBbox.top) - margin);
      const cx2 = Math.min(doc.width, Math.ceil(origBbox.left + origBbox.width) + margin);
      const cy2 = Math.min(doc.height, Math.ceil(origBbox.top + origBbox.height) + margin);
      const cw = Math.max(1, cx2 - cx);
      const ch = Math.max(1, cy2 - cy);

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cw;
      cropCanvas.height = ch;
      const cropCtx = cropCanvas.getContext('2d');
      cropCtx.drawImage(doc.image, cx, cy, cw, ch, 0, 0, cw, ch);

      const relBounds = {
        left: origBbox.left - cx,
        top: origBbox.top - cy,
        width: origBbox.width,
        height: origBbox.height
      };

      const cleanedCropUrl = await requestCleanupText(cropCanvas.toDataURL('image/png'), relBounds);

      // Slice out only origBbox + small pad (3px X, 22% Y) so the patch never overlaps/re-draws neighboring words
      const padX = 3;
      const padY = Math.max(4, Math.round(origBbox.height * 0.22));
      const px1 = Math.max(0, Math.floor(origBbox.left) - padX);
      const py1 = Math.max(0, Math.floor(origBbox.top) - padY);
      const px2 = Math.min(doc.width, Math.ceil(origBbox.left + origBbox.width) + padX);
      const py2 = Math.min(doc.height, Math.ceil(origBbox.top + origBbox.height) + padY);
      const pw = Math.max(1, px2 - px1);
      const ph = Math.max(1, py2 - py1);

      const cleanedImg = new Image();
      await new Promise((res, rej) => {
        cleanedImg.onload = res;
        cleanedImg.onerror = rej;
        cleanedImg.src = cleanedCropUrl;
      });

      const tightCanvas = document.createElement('canvas');
      tightCanvas.width = pw;
      tightCanvas.height = ph;
      const tightCtx = tightCanvas.getContext('2d');
      tightCtx.drawImage(cleanedImg, px1 - cx, py1 - cy, pw, ph, 0, 0, pw, ph);
      const tightPatchUrl = tightCanvas.toDataURL('image/png');

      setTextLayers(prev => {
        const existing = prev[boxId];
        if (!existing) return prev;
        return {
          ...prev,
          [boxId]: {
            ...existing,
            cleanPatch: {
              dataUrl: tightPatchUrl,
              left: px1,
              top: py1,
              width: pw,
              height: ph
            }
          }
        };
      });
    } catch (err) {
      // Keep the seamless client-side patch fallback if backend is unavailable
      console.warn('Auto-inpaint fallback kept:', err?.message || err);
    }
  };

  // Save theme to localStorage and body attribute
  useEffect(() => {
    localStorage.setItem('photext_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  // Helper to push state to history
  const pushHistory = (newLayers, newDocUrl) => {
    const nextHistory = history.slice(0, historyIndex + 1);
    nextHistory.push({
      layers: JSON.parse(JSON.stringify(newLayers)),
      docUrl: newDocUrl || currentDoc?.dataUrl
    });
    setHistory(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevState = history[historyIndex - 1];
      setTextLayers(prevState.layers);
      if (prevState.docUrl && currentDoc && prevState.docUrl !== currentDoc.dataUrl) {
        setCurrentDoc(prev => ({ ...prev, dataUrl: prevState.docUrl }));
      }
      setHistoryIndex(historyIndex - 1);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const nextState = history[historyIndex + 1];
      setTextLayers(nextState.layers);
      if (nextState.docUrl && currentDoc && nextState.docUrl !== currentDoc.dataUrl) {
        setCurrentDoc(prev => ({ ...prev, dataUrl: nextState.docUrl }));
      }
      setHistoryIndex(historyIndex + 1);
    }
  };

  // Process File Upload and OCR Ingestion
  const handleUploadFile = async (file) => {
    try {
      setIsProcessing(true);
      setProcessStatus('Loading document...');
      setProcessProgress(20);

      const doc = await loadDocumentOrImage(file);
      setCurrentDoc(doc);
      setTextLayers({});
      setSelectedId(null);
      setHistory([]);
      setHistoryIndex(-1);

      // Perform OCR
      setProcessStatus('Scanning text with RapidOCR...');
      setProcessProgress(45);

      try {
        const ocrData = await requestOcr(doc.file, (prog, msg) => {
          setProcessProgress(prog);
          setProcessStatus(msg);
        });

        const rawWords = ocrData.words || [];
        const rawLines = ocrData.lines || [];

        const refinedWords = refineWordsWithCanvas(rawWords, doc.image);
        const refinedLines = refineWordsWithCanvas(rawLines, doc.image);

        setOcrWords(refinedWords);
        setOcrLines(refinedLines);
      } catch (ocrErr) {
        console.warn('Backend OCR call failed, falling back to client mode:', ocrErr);
        const demoWord = {
          id: 'sample-box-1',
          text: 'Editable Text',
          lineText: 'Editable Text',
          confidence: 98,
          bbox: { left: Math.round(doc.width * 0.1), top: Math.round(doc.height * 0.1), width: 220, height: 35 }
        };
        setOcrWords([demoWord]);
        setOcrLines([demoWord]);
      }

      setIsProcessing(false);
    } catch (err) {
      console.error('File load failed:', err);
      alert('Could not process document: ' + err.message);
      setIsProcessing(false);
    }
  };

  // Load Built-in Sample Document
  const handleLoadSample = async () => {
    const sample = generateSampleDocument();
    const blob = await (await fetch(sample.dataUrl)).blob();
    const sampleFile = new File([blob], sample.name, { type: 'image/png' });
    handleUploadFile(sampleFile);
  };

  // Refine detected words against image pixels
  const refineWordsWithCanvas = (words, img) => {
    const offscreen = document.createElement('canvas');
    offscreen.width = img.naturalWidth || img.width;
    offscreen.height = img.naturalHeight || img.height;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) return words;

    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, offscreen.width, offscreen.height);

    return words.map(w => {
      const refinedBbox = refineTightBoundingBox(w.bbox, imgData);
      return {
        ...w,
        bbox: refinedBbox
      };
    });
  };

  // Helper to ensure a layer exists with extracted typography
  const getOrCreateLayer = (boxId) => {
    if (textLayers[boxId]) return textLayers[boxId];

    const item = activeOcrItems.find(w => w.id === boxId) || ocrWords.find(w => w.id === boxId) || ocrLines.find(l => l.id === boxId);
    let fontFamily = 'Inter';
    let fontSize = item ? Math.max(10, Math.round(item.bbox.height * 0.85)) : 24;
    let color = '#111827';
    let fontWeight = 400;
    let italic = false;
    let anchorBaselineY = null;
    let baselineOffset = 0;
    let blurSoftnessEffect = 0;
    let noiseGrainEffect = 0;
    let cleanPatch = null;

    if (currentDoc && item) {
      try {
        const imgData = getCachedImageData(currentDoc);
        if (imgData) {
          const inkBounds = getInkBounds(item.bbox, imgData);
          fontWeight = estimateFontWeight(item.bbox, imgData);
          italic = estimateItalic(item.bbox, imgData);
          fontFamily = estimateFontFamily(item.text, item.lineText || '', item.bbox, imgData, fontWeight);
          fontSize = estimateFontSize(item.text, item.bbox, fontFamily, fontWeight, italic, imgData);
          // Refine weight by pixel IoU with the matched fontFamily & fontSize
          fontWeight = refineFontWeightByIoU(item.text, item.bbox, imgData, fontFamily, fontSize, italic, fontWeight);
          // Re-align fontSize after weight refinement
          fontSize = estimateFontSize(item.text, item.bbox, fontFamily, fontWeight, italic, imgData);
          anchorBaselineY = computeAnchorBaselineY(item.text, fontFamily, fontSize, fontWeight, italic, item.bbox, inkBounds);
          baselineOffset = computeBaselineOffset(item.text, fontFamily, fontSize, fontWeight, italic, item.bbox, inkBounds);
          color = extractTextColor(item.bbox, imgData);
          const realism = estimateAutoRealism(item.bbox, imgData);
          blurSoftnessEffect = realism.blurSoftnessEffect;
          noiseGrainEffect = realism.noiseGrainEffect;
          cleanPatch = createSeamlessClientPatch(item.bbox, imgData);
        }
      } catch (e) {
        console.warn('Typography extraction fallback:', e);
      }
    }

    return {
      id: boxId,
      lineId: item?.lineId || '',
      text: item?.text || '',
      lineText: item?.lineText || '',
      confidence: item?.confidence || 95,
      bbox: item ? { ...item.bbox } : { left: 50, top: 50, width: 200, height: 40 },
      origBbox: item ? { ...item.bbox } : null,
      cleanPatch,
      style: {
        replacement: item?.text || '',
        isCustomized: false,
        fontFamily,
        fontSize,
        fontWeight,
        color,
        backgroundColor: 'transparent',
        coverOriginal: false,
        bold: fontWeight >= 600,
        italic,
        letterSpacing: 0,
        lineHeight: 105,
        opacity: 100,
        anchorBaselineY,
        baselineOffset,
        inkSpreadEffect: 0,
        noiseGrainEffect,
        jpegCompressionEffect: 0,
        opacityJitterEffect: 0,
        blurSoftnessEffect,
        documentQualityEffect: 0
      }
    };
  };

  // Select Word and Auto-Extract Typography
  const handleSelectWord = (boxId) => {
    setSelectedId(boxId);
    if (!boxId) return;

    if (!textLayers[boxId]) {
      const newLayer = getOrCreateLayer(boxId);
      setTextLayers(prev => ({
        ...prev,
        [boxId]: newLayer
      }));
      if (newLayer.origBbox && !boxId.startsWith('custom-text-')) {
        generateBackendCleanPatch(boxId, newLayer.origBbox, currentDoc);
      }
    }
  };

  // Update style or replacement text of selected layer (with same-line word reflow)
  const handleUpdateStyle = (styleUpdates) => {
    if (!selectedId) return;

    const pendingPatches = [];

    setTextLayers(prev => {
      const currentLayer = prev[selectedId] || getOrCreateLayer(selectedId);
      const nextStyle = {
        ...currentLayer.style,
        ...styleUpdates,
        isCustomized: styleUpdates.isCustomized !== undefined ? styleUpdates.isCustomized : true
      };
      const updatedLayer = {
        ...currentLayer,
        style: nextStyle
      };

      const nextLayers = {
        ...prev,
        [selectedId]: updatedLayer
      };

      // Reflow sibling words to the right on the same line so longer edits never overlap
      if (
        selectionMode === 'words' &&
        !selectedId.startsWith('custom-text-') &&
        currentLayer.lineId &&
        currentLayer.origBbox &&
        (styleUpdates.replacement !== undefined || styleUpdates.fontSize !== undefined || styleUpdates.fontFamily !== undefined || styleUpdates.letterSpacing !== undefined)
      ) {
        const repText = nextStyle.replacement !== undefined ? nextStyle.replacement : currentLayer.text;
        const measuredW = measureRenderedTextWidth(repText, nextStyle);
        const shift = repText === currentLayer.text && !nextStyle.isCustomized
          ? 0
          : Math.max(0, Math.ceil(measuredW - currentLayer.origBbox.width));

        const siblings = ocrWords.filter(
          w => w.id !== selectedId && w.lineId === currentLayer.lineId && w.bbox.left > currentLayer.origBbox.left
        );

        siblings.forEach(sib => {
          const hadLayer = !!nextLayers[sib.id];
          const sibLayer = nextLayers[sib.id] || getOrCreateLayer(sib.id);
          const origLeft = sibLayer.origBbox ? sibLayer.origBbox.left : sib.bbox.left;

          if (shift > 0) {
            nextLayers[sib.id] = {
              ...sibLayer,
              bbox: { ...sibLayer.bbox, left: origLeft + shift },
              style: { ...sibLayer.style, isCustomized: true }
            };
            if (!hadLayer && sibLayer.origBbox) {
              pendingPatches.push({ id: sib.id, bbox: sibLayer.origBbox });
            }
          } else if (hadLayer) {
            const sibRep = sibLayer.style.replacement !== undefined ? sibLayer.style.replacement : sibLayer.text;
            nextLayers[sib.id] = {
              ...sibLayer,
              bbox: { ...sibLayer.bbox, left: origLeft },
              style: {
                ...sibLayer.style,
                isCustomized: sibRep !== sibLayer.text
              }
            };
          }
        });
      }

      return nextLayers;
    });

    pendingPatches.forEach(({ id, bbox }) => {
      generateBackendCleanPatch(id, bbox, currentDoc);
    });
  };

  // Update layer geometry in real-time (e.g. while dragging)
  const handleUpdateLayer = (layerId, updates) => {
    setTextLayers(prev => {
      const current = prev[layerId] || getOrCreateLayer(layerId);
      return {
        ...prev,
        [layerId]: {
          ...current,
          ...updates
        }
      };
    });
  };

  // Commit layer state to history (when drag ends or input changes)
  const handleCommitLayer = () => {
    setTextLayers(latest => {
      pushHistory(latest);
      return latest;
    });
  };

  // Update layer position / dimensions (X, Y, width, height)
  const handleUpdateBbox = (bboxUpdates) => {
    if (!selectedId) return;
    const currentLayer = textLayers[selectedId] || getOrCreateLayer(selectedId);
    const updatedBbox = {
      ...currentLayer.bbox,
      ...bboxUpdates
    };
    handleUpdateLayer(selectedId, { bbox: updatedBbox });
    handleCommitLayer();
  };

  // Add Custom Text Layer
  const handleAddText = () => {
    if (!currentDoc) return;
    const id = `custom-text-${Date.now()}`;
    const left = Math.round(currentDoc.width * 0.35);
    const top = Math.round(currentDoc.height * 0.35);
    const width = 180;
    const height = 40;

    const newLayer = {
      id,
      text: 'New Text',
      bbox: { left, top, width, height },
      style: {
        replacement: 'New Text',
        isCustomized: true,
        fontFamily: 'Inter',
        fontSize: 28,
        fontWeight: 600,
        color: '#f43f5e',
        backgroundColor: 'transparent',
        coverOriginal: false,
        bold: true,
        italic: false,
        letterSpacing: 0,
        lineHeight: 105,
        opacity: 100,
        baselineOffset: 0,
        inkSpreadEffect: 0,
        noiseGrainEffect: 0,
        jpegCompressionEffect: 0,
        opacityJitterEffect: 0,
        blurSoftnessEffect: 0,
        documentQualityEffect: 0
      }
    };

    const nextLayers = { ...textLayers, [id]: newLayer };
    setTextLayers(nextLayers);
    setSelectedId(id);
    pushHistory(nextLayers);
  };

  // Delete Selected Layer
  const handleDeleteSelected = () => {
    if (!selectedId) return;
    const nextLayers = { ...textLayers };
    delete nextLayers[selectedId];
    setTextLayers(nextLayers);
    setSelectedId(null);
    pushHistory(nextLayers);
  };

  // AI Inpaint & Erase Original Text
  const handleInpaintOriginal = async () => {
    if (!selectedId || !currentDoc) return;
    const layer = textLayers[selectedId] || ocrWords.find(w => w.id === selectedId);
    if (!layer || !layer.bbox) return;

    try {
      setIsProcessing(true);
      setProcessStatus('Running OpenCV Fast Marching Telea inpainting...');
      setProcessProgress(60);

      // Call backend inpainting
      let cleanedDataUrl;
      try {
        cleanedDataUrl = await requestCleanupText(currentDoc.dataUrl, layer.bbox);
      } catch (err) {
        console.warn('Backend inpainting failed, using client-side border cover patch:', err);
        // Fallback: client-side border patch
        const offscreen = document.createElement('canvas');
        offscreen.width = currentDoc.width;
        offscreen.height = currentDoc.height;
        const ctx = offscreen.getContext('2d');
        ctx.drawImage(currentDoc.image, 0, 0);

        const imgData = ctx.getImageData(0, 0, currentDoc.width, currentDoc.height);
        const stats = sampleBackgroundAndContrast(layer.bbox, imgData);

        ctx.fillStyle = stats.backgroundColor;
        ctx.fillRect(
          Math.max(0, layer.bbox.left - 2),
          Math.max(0, layer.bbox.top - 2),
          layer.bbox.width + 4,
          layer.bbox.height + 4
        );
        cleanedDataUrl = offscreen.toDataURL('image/png');
      }

      // Reload image into currentDoc
      const img = new Image();
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
        img.src = cleanedDataUrl;
      });

      const updatedDoc = {
        ...currentDoc,
        image: img,
        dataUrl: cleanedDataUrl
      };

      setCurrentDoc(updatedDoc);
      pushHistory(textLayers, cleanedDataUrl);
      setIsProcessing(false);
    } catch (err) {
      console.error('Inpainting failed:', err);
      alert('Inpainting failed: ' + err.message);
      setIsProcessing(false);
    }
  };

  // Export Full-Resolution Canvas
  const handleExport = async (format = 'png') => {
    if (!currentDoc) return;

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = currentDoc.width;
    exportCanvas.height = currentDoc.height;
    const ctx = exportCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    // Draw background image
    ctx.drawImage(currentDoc.image, 0, 0);

    const modifiedLayers = Object.values(textLayers).filter(layer => {
      if (!layer?.bbox) return false;
      const replacement = layer.style.replacement !== undefined ? layer.style.replacement : layer.text;
      const isCustom = layer.id.startsWith('custom-text-');
      return replacement !== layer.text || layer.style.isCustomized || isCustom;
    });

    // 1. Draw seamless inpainted background patches first to erase original text naturally
    for (const layer of modifiedLayers) {
      if (layer.cleanPatch?.dataUrl) {
        const patchImg = new Image();
        await new Promise((res) => {
          patchImg.onload = res;
          patchImg.onerror = res;
          patchImg.src = layer.cleanPatch.dataUrl;
        });
        ctx.drawImage(
          patchImg,
          layer.cleanPatch.left,
          layer.cleanPatch.top,
          layer.cleanPatch.width,
          layer.cleanPatch.height
        );
      }
    }

    // 2. Draw each text layer with realism shaders applied (transparent bg by default)
    modifiedLayers.forEach(layer => {
      const { bbox, style, text } = layer;
      const replacement = style.replacement !== undefined ? style.replacement : text;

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
        noiseGrainEffect: style.noiseGrainEffect || 0,
        jpegCompressionEffect: style.jpegCompressionEffect || 0,
        opacityJitterEffect: style.opacityJitterEffect || 0,
        blurSoftnessEffect: style.blurSoftnessEffect || 0,
        documentQualityEffect: style.documentQualityEffect || 0,
        width: bbox.width,
        height: bbox.height,
      });

      const pad = renderedShader.padding;
      ctx.drawImage(renderedShader.canvas, bbox.left - pad, bbox.top - pad, renderedShader.width, renderedShader.height);
    });

    const baseName = currentDoc.name?.replace(/\.[^/.]+$/, '') || 'photext-edited';

    if (format === 'pdf') {
      const orientation = exportCanvas.width > exportCanvas.height ? 'landscape' : 'portrait';
      const pdf = new jsPDF({
        orientation,
        unit: 'px',
        format: [exportCanvas.width, exportCanvas.height]
      });
      const imgData = exportCanvas.toDataURL('image/png', 1.0);
      pdf.addImage(imgData, 'PNG', 0, 0, exportCanvas.width, exportCanvas.height);
      pdf.save(`${baseName}.pdf`);
    } else {
      const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
      const ext = format === 'jpeg' ? 'jpg' : format;
      const dataUrl = exportCanvas.toDataURL(mime, 0.95);

      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${baseName}.${ext}`;
      a.click();
    }
  };

  const selectedItem = selectedId ? (textLayers[selectedId] || activeOcrItems.find(w => w.id === selectedId) || ocrWords.find(w => w.id === selectedId) || ocrLines.find(l => l.id === selectedId)) : null;

  return (
    <div className="app-layout">
      {/* Top Navigation */}
      <Navbar
        onUploadFile={handleUploadFile}
        onLoadSample={handleLoadSample}
        onExport={handleExport}
        onOpenShare={() => setShowShareModal(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        hasImage={!!currentDoc}
        isProcessing={isProcessing}
      />

      {/* Main Workspace Frame */}
      <div className="workspace-body">
        <main className="stage-area">
          {/* Secondary Action Toolbar */}
          <Toolbar
            zoom={zoom}
            onZoomIn={() => setZoom(prev => Math.min(500, prev + 15))}
            onZoomOut={() => setZoom(prev => Math.max(10, prev - 15))}
            onZoom100={() => setZoom(100)}
            onZoomFit={() => setZoom(100)}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={historyIndex > 0}
            canRedo={historyIndex < history.length - 1}
            onAddText={handleAddText}
            showOcrBoxes={showOcrBoxes}
            onToggleOcrBoxes={() => setShowOcrBoxes(prev => !prev)}
            selectionMode={selectionMode}
            onSelectionModeChange={(mode) => {
              setSelectionMode(mode);
              setSelectedId(null);
            }}
            detectedCount={activeOcrItems.length}
            imageDimensions={currentDoc ? { width: currentDoc.width, height: currentDoc.height } : null}
            hasImage={!!currentDoc}
            isProcessing={isProcessing}
          />

          {/* Interactive Canvas CanvasStage */}
          <CanvasStage
            currentDoc={currentDoc}
            activeOcrItems={activeOcrItems}
            selectionMode={selectionMode}
            selectedId={selectedId}
            onSelectWord={handleSelectWord}
            textLayers={textLayers}
            onUpdateTextLayer={handleUpdateLayer}
            onCommitLayer={handleCommitLayer}
            showOcrBoxes={showOcrBoxes}
            zoom={zoom}
            setZoom={setZoom}
            onUploadClick={() => document.querySelector('input[type="file"]')?.click()}
            onLoadSample={handleLoadSample}
            isProcessing={isProcessing}
            processStatus={processStatus}
            processProgress={processProgress}
          />
        </main>

        {/* Right Editor Side Panel */}
        <EditorSidePanel
          selectedItem={selectedItem}
          selectionMode={selectionMode}
          onUpdateStyle={handleUpdateStyle}
          onUpdateBbox={handleUpdateBbox}
          onInpaintOriginal={handleInpaintOriginal}
          onDeleteSelected={handleDeleteSelected}
          onDeselect={() => setSelectedId(null)}
          detectedCount={activeOcrItems.length}
          imageDimensions={currentDoc ? { width: currentDoc.width, height: currentDoc.height } : null}
          hasImage={!!currentDoc}
          isProcessing={isProcessing}
        />
      </div>

      {/* Share Modal */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
      />
    </div>
  );
}
