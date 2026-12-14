const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');

let heicConvertNpm = null;
try {
  heicConvertNpm = require('heic-convert');
} catch (e) {
  heicConvertNpm = null;
}

const HEIC_BRANDS = new Set([
  'heic', 'heix', 'hevc', 'hevx',
  'heim', 'heis', 'hevm', 'hevs',
  'mif1', 'msf1'
]);

/**
 * Inspects file header magic bytes from a Buffer or file path.
 * Returns { format, ext, mime } or null if unrecognized.
 */
function detectFileFormat(input) {
  let buf;
  if (Buffer.isBuffer(input)) {
    buf = input.subarray(0, 16);
  } else {
    const fd = fs.openSync(input, 'r');
    try {
      buf = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
      buf = buf.subarray(0, bytesRead);
    } finally {
      fs.closeSync(fd);
    }
  }

  if (buf.length < 4) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { format: 'jpeg', ext: '.jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { format: 'png', ext: '.png', mime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { format: 'webp', ext: '.webp', mime: 'image/webp' };
  }

  // PDF: %PDF-
  if (buf.subarray(0, 4).toString('ascii') === '%PDF') {
    return { format: 'pdf', ext: '.pdf', mime: 'application/pdf' };
  }

  // HEIC / HEIF ISO BMFF container: ....ftyp<brand>
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (HEIC_BRANDS.has(brand)) {
      return { format: 'heic', ext: '.heic', mime: 'image/heic' };
    }
  }

  return null;
}

function isHeicMimeOrExt(mimetype = '', filename = '') {
  const lowerMime = String(mimetype).toLowerCase();
  const lowerExt = path.extname(String(filename)).toLowerCase();
  return (
    lowerMime === 'image/heic' ||
    lowerMime === 'image/heif' ||
    lowerMime === 'image/heic-sequence' ||
    lowerMime === 'image/heif-sequence' ||
    lowerExt === '.heic' ||
    lowerExt === '.heif'
  );
}

function isValidJpegFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (stat.size < 16) return false;
  const detected = detectFileFormat(filePath);
  return detected && detected.format === 'jpeg';
}

function runExecFile(cmd, args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        const msg = (stderr || err.message || 'Command failed').toString().trim();
        return reject(new Error(`${cmd}: ${msg}`));
      }
      resolve({ stdout, stderr });
    });
  });
}

async function tryPillowHeif(inputPath, tmpOut) {
  const pyBins = ['/opt/heic-venv/bin/python', 'python3', 'python'];
  const pyScript = [
    'import sys',
    'from PIL import Image, ImageOps',
    'from pillow_heif import register_heif_opener',
    'register_heif_opener()',
    'with Image.open(sys.argv[1]) as img:',
    '    img = ImageOps.exif_transpose(img)',
    '    if img.mode != "RGB":',
    '        img = img.convert("RGB")',
    '    img.save(sys.argv[2], "JPEG", quality=90)'
  ].join('\n');

  let lastErr;
  for (const pyBin of pyBins) {
    try {
      await runExecFile(pyBin, ['-c', pyScript, inputPath, tmpOut]);
      if (isValidJpegFile(tmpOut)) return true;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('pillow-heif unavailable');
}

async function tryHeicConvertNpm(inputPath, tmpOut) {
  if (!heicConvertNpm) {
    throw new Error('heic-convert package not installed');
  }
  const inputBuffer = await fs.promises.readFile(inputPath);
  const outputBuffer = await heicConvertNpm({
    buffer: inputBuffer,
    format: 'JPEG',
    quality: 0.9
  });
  const outBuf = Buffer.from(outputBuffer);
  const detected = detectFileFormat(outBuf);
  if (!detected || detected.format !== 'jpeg') {
    throw new Error('heic-convert did not produce a valid JPEG buffer');
  }
  await fs.promises.writeFile(tmpOut, outBuf);
}

async function tryHeifConvertCli(inputPath, workDir, tmpOut) {
  const cliOut = path.join(workDir, 'cli_out.jpg');
  await runExecFile('heif-convert', ['-q', '90', inputPath, cliOut]);
  if (isValidJpegFile(cliOut)) {
    await fs.promises.rename(cliOut, tmpOut);
    return;
  }
  const candidates = fs.readdirSync(workDir)
    .filter((f) => f.toLowerCase().endsWith('.jpg') || f.toLowerCase().endsWith('.jpeg'))
    .map((f) => path.join(workDir, f))
    .filter((p) => isValidJpegFile(p));
  if (candidates.length === 0) {
    throw new Error('heif-convert produced no valid JPEG output');
  }
  await fs.promises.rename(candidates[0], tmpOut);
}

/**
 * Converts a local HEIC/HEIF file into a verified JPEG at outputPath atomically.
 * Never sends files to any external service.
 */
async function convertHeicFileToJpeg(inputPath, outputPath) {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Source HEIC file does not exist');
  }

  const stat = fs.statSync(inputPath);
  if (stat.size === 0) {
    throw new Error('Uploaded HEIC file is empty');
  }

  const detected = detectFileFormat(inputPath);
  if (detected && detected.format === 'jpeg') {
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.promises.copyFile(inputPath, outputPath);
    return { mime: 'image/jpeg', alreadyDecoded: true };
  }

  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'heic-work-'));
  const tmpOut = path.join(workDir, 'converted.jpg');
  const errors = [];

  try {
    try {
      await tryPillowHeif(inputPath, tmpOut);
    } catch (e1) {
      errors.push(e1.message);
    }

    if (!isValidJpegFile(tmpOut)) {
      try {
        await tryHeicConvertNpm(inputPath, tmpOut);
      } catch (e2) {
        errors.push(e2.message);
      }
    }

    if (!isValidJpegFile(tmpOut)) {
      try {
        await tryHeifConvertCli(inputPath, workDir, tmpOut);
      } catch (e3) {
        errors.push(e3.message);
      }
    }

    if (!isValidJpegFile(tmpOut)) {
      throw new Error(`HEIC conversion failed (${errors.join(' | ')})`);
    }

    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
    try {
      await fs.promises.rename(tmpOut, outputPath);
    } catch (renameErr) {
      if (renameErr.code === 'EXDEV') {
        await fs.promises.copyFile(tmpOut, outputPath);
      } else {
        throw renameErr;
      }
    }

    return { mime: 'image/jpeg', alreadyDecoded: false };
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

function cleanupUploadedFiles(reqFiles, extraPaths = []) {
  const toDelete = new Set(extraPaths.filter(Boolean));
  if (reqFiles && typeof reqFiles === 'object') {
    Object.values(reqFiles).forEach((arr) => {
      if (Array.isArray(arr)) {
        arr.forEach((f) => {
          if (f?.path) toDelete.add(f.path);
        });
      }
    });
  }
  for (const p of toDelete) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch (e) {}
  }
}

/**
 * Validates all uploaded files via magic bytes and converts any HEIC/HEIF
 * image to JPEG locally. Original HEIC files are archived securely in
 * `originalsDir` (non-public) while `uploadsDir` stores only web-safe JPEGs.
 */
async function processUploadedFiles(reqFiles, { uploadsDir, originalsDir }) {
  if (!reqFiles || typeof reqFiles !== 'object') return;

  const createdPaths = [];
  await fs.promises.mkdir(originalsDir, { recursive: true });

  try {
    for (const [fieldName, fileList] of Object.entries(reqFiles)) {
      if (!Array.isArray(fileList)) continue;

      for (const file of fileList) {
        const stat = await fs.promises.stat(file.path);
        if (!stat || stat.size === 0) {
          throw new Error(`Uploaded file for "${fieldName}" is empty or corrupted.`);
        }

        const detected = detectFileFormat(file.path);
        const flaggedHeic =
          (detected && detected.format === 'heic') ||
          (!detected && isHeicMimeOrExt(file.mimetype, file.originalname));

        if (!detected && !flaggedHeic) {
          throw new Error(
            `Invalid or corrupted file format for "${fieldName}". Allowed formats: JPG, PNG, WebP, HEIC, or PDF.`
          );
        }

        if (flaggedHeic) {
          const baseName = path.basename(file.filename, path.extname(file.filename));
          const uniqueSuffix = crypto.randomBytes(3).toString('hex');
          const jpegFilename = `${baseName}_${uniqueSuffix}.jpg`;
          const jpegPath = path.join(uploadsDir, jpegFilename);

          await convertHeicFileToJpeg(file.path, jpegPath);
          createdPaths.push(jpegPath);

          // Securely archive original HEIC outside the public /uploads directory
          const archivePath = path.join(originalsDir, path.basename(file.filename));
          try {
            await fs.promises.rename(file.path, archivePath);
          } catch (moveErr) {
            if (moveErr.code === 'EXDEV') {
              await fs.promises.copyFile(file.path, archivePath);
              await fs.promises.unlink(file.path);
            } else {
              throw moveErr;
            }
          }

          const jpegStat = await fs.promises.stat(jpegPath);
          file.filename = jpegFilename;
          file.path = jpegPath;
          file.mimetype = 'image/jpeg';
          file.size = jpegStat.size;
          file.originalname = `${path.basename(
            file.originalname,
            path.extname(file.originalname)
          )}.jpg`;
        } else if (detected) {
          // Correct extension/MIME if a JPEG/PNG/WebP was saved with a .heic extension
          if (isHeicMimeOrExt(file.mimetype, file.filename) && detected.ext !== path.extname(file.filename).toLowerCase()) {
            const baseName = path.basename(file.filename, path.extname(file.filename));
            const fixedFilename = `${baseName}${detected.ext}`;
            const fixedPath = path.join(uploadsDir, fixedFilename);
            await fs.promises.rename(file.path, fixedPath);
            createdPaths.push(fixedPath);
            file.filename = fixedFilename;
            file.path = fixedPath;
            file.mimetype = detected.mime;
          } else {
            file.mimetype = detected.mime;
          }
        }
      }
    }
  } catch (err) {
    cleanupUploadedFiles(reqFiles, createdPaths);
    err.statusCode = 400;
    throw err;
  }
}

module.exports = {
  detectFileFormat,
  isHeicMimeOrExt,
  convertHeicFileToJpeg,
  processUploadedFiles,
  cleanupUploadedFiles
};
