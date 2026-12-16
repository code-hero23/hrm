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

const extractAxiosErrorMessage = (err) => {
  if (err?.response?.data instanceof ArrayBuffer) {
    try {
      const text = new TextDecoder().decode(new Uint8Array(err.response.data));
      const parsed = JSON.parse(text);
      if (parsed?.error) return parsed.error;
    } catch (e) {}
  }
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.message) return err.message;
  if (err?.type) return `Image decode error (${err.type})`;
  return 'Unable to load document';
};

export const fetchMediaAsDataUrl = async (path, extraToken = '') => {
  if (!path) return null;
  try {
    const fullUrl = getMediaUrl(path, extraToken);
    const res = await axios.get(fullUrl, { responseType: 'arraybuffer' });
    const bytes = new Uint8Array(res.data);
    const contentType = (res.headers?.['content-type'] || '').toLowerCase();
    const mimeType =
      detectStandardImageMime(bytes) ||
      (contentType.startsWith('image/') ? contentType : 'image/jpeg');
    return await blobToDataUrl(new Blob([bytes], { type: mimeType }));
  } catch (err) {
    console.error('Error fetching media as data URL:', path, extractAxiosErrorMessage(err));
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

    const detectedMime = detectStandardImageMime(bytes);
    if (!detectedMime) {
      throw new Error(
        'Server returned an unsupported or unconverted image format (expected JPG, PNG, or WebP).'
      );
    }

    const blob = new Blob([bytes], { type: detectedMime });
    const dataUrl = await blobToDataUrl(blob);

    const img = new Image();
    img.src = dataUrl;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Browser failed to decode image bytes'));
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
    const errMsg = extractAxiosErrorMessage(err);
    console.error('Error processing document:', path, errMsg);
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
    const marginY = 7;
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
        cursorY += imgHeight + 1.5;
      } else {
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

    // Append all uploaded document proofs with smart multi-proof packing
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

    let proofCursorY = pdfHeight; // Start proof documents cleanly on a new page

    const ensureProofSpace = (neededHeight) => {
      if (proofCursorY + neededHeight > pdfHeight - marginY) {
        pdf.addPage();
        proofCursorY = marginY;
      }
    };

    const maxProofWidth = pdfWidth - 16;
    const halfPageImgMaxHeight = (pdfHeight - marginY * 2 - 24) / 2;

    for (const doc of docsToAppend) {
      const result = await processDocToImage(doc.path, extraToken);
      const pages = result?.pages;
      if (pages && Array.isArray(pages) && pages.length > 0) {
        pages.forEach((pageData, index) => {
          const title =
            pages.length > 1
              ? `DOCUMENT PROOF: ${doc.label} (Page ${index + 1})`
              : `DOCUMENT PROOF: ${doc.label}`;

          const imgProps = pdf.getImageProperties(pageData.data);
          const isLandscape = imgProps.width > imgProps.height * 1.15;
          const heightCap =
            isLandscape && pages.length === 1 ? halfPageImgMaxHeight : pdfHeight - marginY * 2 - 14;
          const ratio = Math.min(maxProofWidth / imgProps.width, heightCap / imgProps.height);
          const dw = imgProps.width * ratio;
          const dh = imgProps.height * ratio;
          const headerH = 9;
          const blockH = headerH + dh + 5;

          ensureProofSpace(blockH);

          pdf.setFontSize(11);
          pdf.setFont('helvetica', 'bold');
          pdf.text(title, 8, proofCursorY + 4);
          pdf.setDrawColor(210, 210, 210);
          pdf.line(8, proofCursorY + 6.5, pdfWidth - 8, proofCursorY + 6.5);

          const dx = (pdfWidth - dw) / 2;
          pdf.addImage(pageData.data, pageData.type, dx, proofCursorY + headerH, dw, dh);
          proofCursorY += blockH;
        });
      } else {
        const blockH = 26;
        ensureProofSpace(blockH);
        pdf.setFontSize(11);
        pdf.setFont('helvetica', 'bold');
        pdf.text(`DOCUMENT PROOF: ${doc.label}`, 8, proofCursorY + 4);
        pdf.setDrawColor(210, 210, 210);
        pdf.line(8, proofCursorY + 6.5, pdfWidth - 8, proofCursorY + 6.5);
        pdf.setFontSize(9.5);
        pdf.setFont('helvetica', 'normal');
        pdf.text(`Unable to embed preview (${result?.error || 'Unreadable file'}).`, 8, proofCursorY + 14);
        pdf.setFontSize(8);
        pdf.text(`File path: ${doc.path}`, 8, proofCursorY + 20);
        proofCursorY += blockH;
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
