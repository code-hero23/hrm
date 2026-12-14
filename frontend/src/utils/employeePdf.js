import axios from 'axios';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { getMediaUrl } from '../config';

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

const ensurePdfJs = async () => {
  if (window.pdfjsLib) return;
  const script = document.createElement('script');
  script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  document.head.appendChild(script);
  await new Promise((resolve, reject) => {
    script.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      resolve();
    };
    script.onerror = reject;
  });
};

const ensureHeicDecoder = async () => {
  if (!window.HeicTo) {
    try {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/heic-to@1.5.2/dist/iife/heic-to.js';
      document.head.appendChild(script);
      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = reject;
      });
    } catch (e) {
      console.warn('heic-to CDN load failed, will try fallback:', e);
    }
  }
  if (!window.HeicTo && !window.heic2any) {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
    document.head.appendChild(script);
    await new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = reject;
    });
  }
};

const detectStandardImageMime = (bytes) => {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
};

const isHeicBytes = (bytes, path, contentType) => {
  // Never treat actual JPEG/PNG/WebP bytes as HEIC even if filename ends with .heic
  if (detectStandardImageMime(bytes)) {
    return false;
  }
  // Check ISO BMFF 'ftypheic' / 'ftypheix' / 'ftypmif1' signature
  if (bytes.length >= 12) {
    const brand = String.fromCharCode(
      bytes[4], bytes[5], bytes[6], bytes[7],
      bytes[8], bytes[9], bytes[10], bytes[11]
    );
    if (brand.startsWith('ftyphei') || brand.startsWith('ftypmif1') || brand.startsWith('ftypmsf1')) {
      return true;
    }
  }
  const lowerPath = path.toLowerCase();
  return (
    lowerPath.endsWith('.heic') ||
    lowerPath.endsWith('.heif') ||
    contentType.includes('heic') ||
    contentType.includes('heif')
  );
};

const bytesToImageBlob = async (bytes, path, contentType) => {
  const standardMime = detectStandardImageMime(bytes);
  if (standardMime) {
    return new Blob([bytes], { type: standardMime });
  }
  if (isHeicBytes(bytes, path, contentType)) {
    await ensureHeicDecoder();
    const rawBlob = new Blob([bytes], { type: 'image/heic' });
    if (window.HeicTo?.heicTo) {
      return await window.HeicTo.heicTo({
        blob: rawBlob,
        type: 'image/jpeg',
        quality: 0.9
      });
    }
    if (window.heic2any) {
      const converted = await window.heic2any({
        blob: rawBlob,
        toType: 'image/jpeg',
        quality: 0.9
      });
      return Array.isArray(converted) ? converted[0] : converted;
    }
  }
  const mimeType = contentType.startsWith('image/') ? contentType : 'image/jpeg';
  return new Blob([bytes], { type: mimeType });
};

export const fetchMediaAsDataUrl = async (path, extraToken = '') => {
  if (!path) return null;
  try {
    const fullUrl = getMediaUrl(path, extraToken);
    const res = await axios.get(fullUrl, { responseType: 'arraybuffer' });
    const bytes = new Uint8Array(res.data);
    const contentType = (res.headers?.['content-type'] || '').toLowerCase();
    const blob = await bytesToImageBlob(bytes, path, contentType);
    return await blobToDataUrl(blob);
  } catch (err) {
    console.error('Error fetching media as data URL:', path, err);
    return null;
  }
};

export const processDocToImage = async (path, extraToken = '') => {
  if (!path) return null;
  const fullUrl = getMediaUrl(path, extraToken);

  try {
    const res = await axios.get(fullUrl, { responseType: 'arraybuffer' });
    const bytes = new Uint8Array(res.data);
    const contentType = (res.headers?.['content-type'] || '').toLowerCase();
    const isPdf =
      path.toLowerCase().endsWith('.pdf') ||
      contentType.includes('application/pdf') ||
      (bytes.length >= 4 &&
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46);

    if (isPdf) {
      await ensurePdfJs();
      // disableWorker avoids cross-origin Worker SecurityError from CDN
      const loadingTask = window.pdfjsLib.getDocument({ data: bytes, disableWorker: true });
      const pdf = await loadingTask.promise;
      const pages = [];

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;

        await page.render({ canvasContext: context, viewport }).promise;
        pages.push({ data: canvas.toDataURL('image/jpeg', 0.9), type: 'JPEG' });
      }
      return { pages };
    }

    const blob = await bytesToImageBlob(bytes, path, contentType);
    const dataUrl = await blobToDataUrl(blob);

    const img = new Image();
    img.src = dataUrl;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    return { pages: [{ data: canvas.toDataURL('image/jpeg', 0.9), type: 'JPEG' }] };
  } catch (err) {
    console.error('Error processing document:', path, err);
    const errMsg =
      err?.message ||
      (err?.type ? `Image decode error (${err.type})` : null) ||
      'Unable to load document';
    return { pages: null, error: errMsg };
  }
};

export const generateEmployeePdf = async ({ element, employee, extraToken = '' }) => {
  if (!element || !employee) {
    throw new Error('Missing employee data or PDF container');
  }

  // Pre-load any images inside the hidden print container as data URLs
  // so html2canvas never fails due to CORS cache conflicts.
  const imgElements = Array.from(element.querySelectorAll('img[data-media-path]'));
  const originalSrcs = new Map();
  for (const imgEl of imgElements) {
    const mediaPath = imgEl.getAttribute('data-media-path');
    if (mediaPath) {
      originalSrcs.set(imgEl, imgEl.getAttribute('src'));
      const dataUrl = await fetchMediaAsDataUrl(mediaPath, extraToken);
      if (dataUrl) {
        imgEl.setAttribute('src', dataUrl);
      }
    }
  }

  try {
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const marginX = 8;
    const marginY = 10;
    const contentWidth = pdfWidth - marginX * 2;
    const maxPageContentHeight = pdfHeight - marginY * 2;

    const sections = Array.from(element.querySelectorAll('.pdf-section'));
    const targets = sections.length > 0 ? sections : [element];

    let cursorY = marginY;

    for (let i = 0; i < targets.length; i++) {
      const section = targets[i];
      const forceBreak = section.getAttribute('data-page-break') === 'true';

      const canvas = await html2canvas(section, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff'
      });

      if (canvas.width === 0 || canvas.height === 0) continue;

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      const imgHeight = (canvas.height * contentWidth) / canvas.width;

      if (forceBreak && cursorY > marginY + 1) {
        pdf.addPage();
        cursorY = marginY;
      }

      if (imgHeight <= maxPageContentHeight) {
        if (cursorY + imgHeight > pdfHeight - marginY && cursorY > marginY + 1) {
          pdf.addPage();
          cursorY = marginY;
        }
        pdf.addImage(imgData, 'JPEG', marginX, cursorY, contentWidth, imgHeight);
        cursorY += imgHeight + 2;
      } else {
        // Section is taller than a single page: start on a fresh page if needed and slice cleanly
        if (cursorY > marginY + 1) {
          pdf.addPage();
          cursorY = marginY;
        }
        let heightLeft = imgHeight;
        let offsetY = cursorY;
        pdf.addImage(imgData, 'JPEG', marginX, offsetY, contentWidth, imgHeight);
        heightLeft -= pdfHeight - cursorY;

        while (heightLeft > 0) {
          offsetY -= pdfHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'JPEG', marginX, offsetY, contentWidth, imgHeight);
          heightLeft -= pdfHeight;
        }
        cursorY = pdfHeight - marginY;
      }
    }

    // Append all uploaded document proofs sequentially
    const docsToAppend = [
      { label: 'PAN CARD (FRONT)', path: employee.pan_card_path },
      { label: 'PAN CARD (BACK)', path: employee.pan_card_back_path },
      { label: 'AADHAAR CARD (FRONT)', path: employee.aadhaar_card_path },
      { label: 'AADHAAR CARD (BACK)', path: employee.aadhaar_card_back_path },
      { label: 'BANK PASSBOOK (FRONT)', path: employee.bank_passbook_path },
      { label: 'BANK PASSBOOK (BACK)', path: employee.bank_passbook_back_path },
      { label: 'EDUCATIONAL CERTIFICATE (FRONT)', path: employee.educational_certificate_path },
      { label: 'EDUCATIONAL CERTIFICATE (BACK)', path: employee.educational_certificate_back_path },
      { label: 'RESUME / CV', path: employee.resume_path }
    ].filter((d) => d.path);

    for (const doc of docsToAppend) {
      const result = await processDocToImage(doc.path, extraToken);
      const pages = result?.pages;
      if (pages && Array.isArray(pages) && pages.length > 0) {
        pages.forEach((pageData, index) => {
          pdf.addPage();
          pdf.setFontSize(14);
          pdf.setFont('helvetica', 'bold');
          const title =
            pages.length > 1
              ? `DOCUMENT PROOF: ${doc.label} (Page ${index + 1})`
              : `DOCUMENT PROOF: ${doc.label}`;
          pdf.text(title, 10, 15);
          pdf.setDrawColor(200, 200, 200);
          pdf.line(10, 18, 200, 18);

          const imgProps = pdf.getImageProperties(pageData.data);
          const ratio = Math.min(
            (pdfWidth - 20) / imgProps.width,
            (pdfHeight - 40) / imgProps.height
          );
          const dw = imgProps.width * ratio;
          const dh = imgProps.height * ratio;
          const dx = (pdfWidth - dw) / 2;
          const dy = 30;

          pdf.addImage(pageData.data, pageData.type, dx, dy, dw, dh);
        });
      } else {
        pdf.addPage();
        pdf.setFontSize(14);
        pdf.setFont('helvetica', 'bold');
        pdf.text(`DOCUMENT PROOF: ${doc.label}`, 10, 15);
        pdf.setDrawColor(200, 200, 200);
        pdf.line(10, 18, 200, 18);
        pdf.setFontSize(11);
        pdf.setFont('helvetica', 'normal');
        pdf.text(`Unable to embed preview (${result?.error || 'Protected or unreadable file'}).`, 10, 32);
        pdf.setFontSize(9);
        pdf.text(`File path: ${doc.path}`, 10, 40);
      }
    }

    const safeName = (employee.full_name || `Employee_${employee.id || 'Record'}`).replace(
      /\s+/g,
      '_'
    );
    pdf.save(`Employee_Report_${safeName}.pdf`);
  } finally {
    for (const [imgEl, origSrc] of originalSrcs.entries()) {
      if (origSrc !== null) {
        imgEl.setAttribute('src', origSrc);
      }
    }
  }
};
