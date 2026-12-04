function go(pageNumber) {
  document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
  document.getElementById('p' + pageNumber).classList.add('active');
  document.getElementById('count').textContent = String(pageNumber).padStart(2, '0') + ' / 04';
  if (pageNumber !== 4) {
    celebrationTimers.forEach(timer => clearTimeout(timer));
    celebrationTimers = [];
    cakeStage.classList.remove('wish-started', 'cut');
    document.getElementById('fx').replaceChildren();
  }
  scrollTo({ top: 0, behavior: 'smooth' });
}

const databaseName = 'ashu-bbu-birthday';
const databaseVersion = 1;
const storeName = 'local-files';
const databasePromise = openLocalDatabase();
const localObjectUrls = new Map();
const storageStatus = document.getElementById('storageStatus');
const bondStatus = document.getElementById('bondStatus');
const signatureCanvas = document.getElementById('sig2');
const signatureContext = signatureCanvas.getContext('2d');
const signatureStrokes = [];
const certificateDownload = document.getElementById('downloadBond');
const certificateShare = document.getElementById('shareBond');
const signatureImage = document.getElementById('sauravSignature');
const cakeStage = document.getElementById('cakeStage');
let celebrationTimers = [];
let activeStroke = null;
let activePointerId = null;
let certificateConfirmed = false;
let localFilesRestored = false;
let localFilesReady = Promise.resolve();

const imageSlots = [
  { key: 'cover-photo', imageId: 'cover', statusId: 'coverStatus' },
  { key: 'memory-one', imageId: 'm1', placeholderId: 'm1Placeholder', statusId: 'memoryStatus' },
  { key: 'memory-two', imageId: 'm2', placeholderId: 'm2Placeholder', statusId: 'memoryStatus' },
  { key: 'bond-saurav-photo', imageId: 'bondSauravPhoto', placeholderId: 'bondSauravPlaceholder', statusId: 'bondStatus', affectsCertificate: true },
  { key: 'bond-ashu-photo', imageId: 'bondAshuPhoto', placeholderId: 'bondAshuPlaceholder', statusId: 'bondStatus', affectsCertificate: true },
  { key: 'saurav-signature', imageId: 'sauravSignature', placeholderId: 'sauravSignatureEmpty', statusId: 'bondStatus', affectsCertificate: true }
];

function openLocalDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('This browser does not support local file storage.'));
      return;
    }

    const request = window.indexedDB.open(databaseName, databaseVersion);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(storeName)) {
        database.createObjectStore(storeName, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || new Error('Could not open browser storage.'));
    request.onblocked = () => reject(new Error('Browser storage is busy in another tab. Close the other copy and try again.'));
  });
}

function readLocalValue(key) {
  return databasePromise.then(database => new Promise((resolve, reject) => {
    const request = database.transaction(storeName, 'readonly').objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result ? request.result.value : null);
    request.onerror = () => reject(request.error || new Error('Could not read a saved file.'));
  }));
}

function writeLocalValue(key, value, name) {
  return databasePromise.then(database => new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put({ key, value, name: name || '', savedAt: Date.now() });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Could not save this file in browser storage.'));
    transaction.onabort = () => reject(transaction.error || new Error('Saving this file was cancelled by browser storage.'));
  }));
}

function showStatus(elementId, message) {
  const element = document.getElementById(elementId);
  if (element) element.textContent = message;
}

function showStorageFallback(message) {
  storageStatus.textContent = message + ' Uploads can be used in this visit, but browser storage is unavailable and nothing is synced to a cloud.';
  storageStatus.hidden = false;
}

function setImagePreview(slot, blob) {
  const image = document.getElementById(slot.imageId);
  const placeholder = slot.placeholderId ? document.getElementById(slot.placeholderId) : null;
  const previousUrl = localObjectUrls.get(slot.key);
  const url = URL.createObjectURL(blob);

  image.onerror = () => {
    image.hidden = true;
    if (placeholder) placeholder.hidden = false;
    showStatus(slot.statusId, 'This image could not be displayed. Try another image.');
  };
  image.onload = () => {
    image.hidden = false;
    if (placeholder) placeholder.hidden = true;
  };
  image.src = url;
  localObjectUrls.set(slot.key, url);
  image.hidden = false;
  if (placeholder) placeholder.hidden = true;
  if (previousUrl) URL.revokeObjectURL(previousUrl);
}

function markCertificateChanged(message) {
  if (certificateConfirmed) certificateConfirmed = false;
  certificateDownload.disabled = true;
  certificateShare.disabled = true;
  document.getElementById('confirmSig').textContent = 'CONFIRM CERTIFICATE';
  document.getElementById('sig2').classList.remove('confirmed');
  showStatus('bondStatus', message || 'Certificate updated. Confirm when it is ready to download or share.');
}

document.querySelectorAll('input[data-image-key]').forEach(input => {
  input.addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    const slot = imageSlots.find(item => item.key === input.dataset.imageKey);
    if (!slot) return;
    if (!file.type.startsWith('image/')) {
      showStatus(slot.statusId, 'Please choose an image file.');
      input.value = '';
      return;
    }

    await localFilesReady;
    setImagePreview(slot, file);
    if (slot.affectsCertificate) markCertificateChanged('Certificate updated. Confirm again when you are ready to export it.');
    try {
      await writeLocalValue(slot.key, file, file.name);
      if (slot.affectsCertificate) {
        showStatus(slot.statusId, 'Photo/signature saved only in this browser. Other visitors will not see this replacement.');
      } else {
        showStatus(slot.statusId, 'Image saved only in this browser. Other visitors will still see the included photo.');
      }
    } catch (error) {
      showStorageFallback(error.message);
      showStatus(slot.statusId, 'Image loaded for this visit only; it could not be saved in this browser.');
    } finally {
      input.value = '';
    }
  });
});

function signaturePoint(event) {
  const bounds = signatureCanvas.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) * signatureCanvas.width / bounds.width,
    y: (event.clientY - bounds.top) * signatureCanvas.height / bounds.height
  };
}

function drawSignatureStrokes() {
  signatureContext.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
  signatureContext.lineWidth = 7;
  signatureContext.lineCap = 'round';
  signatureContext.lineJoin = 'round';
  signatureContext.strokeStyle = '#53384b';
  signatureContext.fillStyle = '#53384b';
  signatureStrokes.forEach(stroke => {
    if (!stroke.length) return;
    if (stroke.length === 1) {
      signatureContext.beginPath();
      signatureContext.arc(stroke[0].x, stroke[0].y, 3.5, 0, Math.PI * 2);
      signatureContext.fill();
      return;
    }
    signatureContext.beginPath();
    signatureContext.moveTo(stroke[0].x, stroke[0].y);
    stroke.slice(1).forEach(point => signatureContext.lineTo(point.x, point.y));
    signatureContext.stroke();
  });
}

function saveSignatureStrokes() {
  writeLocalValue('ashu-signature-strokes', JSON.stringify(signatureStrokes))
    .then(() => showStatus('bondStatus', 'Ashu Bbu’s signature saved on this device. Confirm when the certificate is ready.'))
    .catch(error => {
      showStorageFallback(error.message);
      showStatus('bondStatus', 'Signature is available for this visit, but could not be saved locally.');
    });
}

function finishSignatureStroke(event) {
  if (!activeStroke || (event && event.pointerId !== activePointerId)) return;
  activeStroke = null;
  activePointerId = null;
  saveSignatureStrokes();
}

signatureCanvas.addEventListener('pointerdown', event => {
  if (activePointerId !== null) return;
  if (!localFilesRestored) {
    showStatus('bondStatus', 'Loading saved files. Please wait a moment before signing.');
    return;
  }
  event.preventDefault();
  activePointerId = event.pointerId;
  try {
    signatureCanvas.setPointerCapture(event.pointerId);
  } catch (error) {
    activePointerId = null;
    showStatus('bondStatus', 'Could not start signing. Please try again.');
    return;
  }
  const point = signaturePoint(event);
  activeStroke = [point];
  signatureStrokes.push(activeStroke);
  signatureContext.fillStyle = '#53384b';
  signatureContext.beginPath();
  signatureContext.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
  signatureContext.fill();
  markCertificateChanged('Signature changed. Confirm again when the certificate is ready.');
});

signatureCanvas.addEventListener('pointermove', event => {
  if (!activeStroke || event.pointerId !== activePointerId) return;
  event.preventDefault();
  const previous = activeStroke[activeStroke.length - 1];
  const point = signaturePoint(event);
  activeStroke.push(point);
  signatureContext.lineWidth = 7;
  signatureContext.lineCap = 'round';
  signatureContext.lineJoin = 'round';
  signatureContext.strokeStyle = '#53384b';
  signatureContext.beginPath();
  signatureContext.moveTo(previous.x, previous.y);
  signatureContext.lineTo(point.x, point.y);
  signatureContext.stroke();
});

['pointerup', 'pointercancel', 'lostpointercapture'].forEach(eventName => {
  signatureCanvas.addEventListener(eventName, finishSignatureStroke);
});

document.getElementById('undoSig').addEventListener('click', () => {
  if (activePointerId !== null || !signatureStrokes.length) return;
  signatureStrokes.pop();
  drawSignatureStrokes();
  markCertificateChanged('Last stroke removed. Confirm again when the certificate is ready.');
  saveSignatureStrokes();
});

document.getElementById('clearSig').addEventListener('click', () => {
  if (activePointerId !== null) return;
  signatureStrokes.length = 0;
  drawSignatureStrokes();
  markCertificateChanged('Ashu Bbu’s signature cleared. Confirm to prepare the certificate without it, or sign again.');
  saveSignatureStrokes();
});

function setBondStatus(message, href) {
  bondStatus.replaceChildren(document.createTextNode(message));
  if (href) {
    const link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = ' Open WhatsApp';
    bondStatus.append(link);
  }
}

document.getElementById('confirmSig').addEventListener('click', () => {
  certificateConfirmed = true;
  signatureCanvas.classList.add('confirmed');
  certificateDownload.disabled = false;
  certificateShare.disabled = false;
  document.getElementById('confirmSig').textContent = 'CONFIRMED ✓ · CONFIRM AGAIN AFTER EDITS';
  setBondStatus('Certificate confirmed. Optional photos and signatures are included if added; it is ready to download or share.');
});

function drawWrappedText(context, text, x, y, maxWidth, lineHeight) {
  let line = '';
  text.split(/\s+/).forEach(word => {
    const candidate = line ? line + ' ' + word : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      context.fillText(line, x, y);
      line = word;
      y += lineHeight;
    } else {
      line = candidate;
    }
  });
  if (line) context.fillText(line, x, y);
  return y + lineHeight;
}

function drawImageContain(context, image, x, y, width, height) {
  if (!image || image.hidden || !image.complete || !image.naturalWidth) return false;
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  return true;
}

function waitForImage(image) {
  if (image.hidden || (image.complete && image.naturalWidth)) return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      image.removeEventListener('load', done);
      image.removeEventListener('error', done);
      resolve();
    };
    image.addEventListener('load', done, { once: true });
    image.addEventListener('error', done, { once: true });
    setTimeout(done, 4000);
  });
}

function drawCertificatePhoto(context, image, x, y, width, height, label) {
  context.fillStyle = '#fffaf0';
  context.fillRect(x, y, width, height);
  context.strokeStyle = '#c9ad8b';
  context.lineWidth = 2;
  context.strokeRect(x, y, width, height);
  if (!drawImageContain(context, image, x + 12, y + 12, width - 24, height - 24)) {
    context.textAlign = 'center';
    context.fillStyle = '#a08672';
    context.font = '26px Georgia';
    context.fillText(label + ' · PHOTO OPTIONAL', x + width / 2, y + height / 2);
  }
}

async function createCertificateBlob() {
  await localFilesReady;
  await Promise.all([
    waitForImage(document.getElementById('bondSauravPhoto')),
    waitForImage(document.getElementById('bondAshuPhoto')),
    waitForImage(signatureImage)
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1450;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff5e4';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#b98f73';
  context.lineWidth = 18;
  context.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
  context.strokeStyle = '#ead6b6';
  context.lineWidth = 3;
  context.strokeRect(50, 50, canvas.width - 100, canvas.height - 100);

  context.textAlign = 'center';
  context.fillStyle = '#a83252';
  context.beginPath();
  context.arc(800, 140, 48, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#fff0dc';
  context.font = 'bold 28px Georgia';
  context.fillText('S ♡ A', 800, 149);
  context.fillStyle = '#704252';
  context.font = 'bold 26px Arial';
  context.fillText('A LITTLE PROMISE CERTIFICATE', 800, 230);
  context.font = '56px Georgia';
  context.fillText('For Ashu Bbu', 800, 315);

  context.textAlign = 'left';
  context.fillStyle = '#51323b';
  context.font = '29px Georgia';
  let y = drawWrappedText(
    context,
    'I, Saurav, promise to keep choosing kindness, honesty, respect and laughter. May we encourage each other, celebrate little wins and make beautiful memories.',
    150, 400, 1300, 44
  );
  y = drawWrappedText(
    context,
    'This is a sweet keepsake, not a legal contract. Add photos or signatures if you like; everything is optional.',
    150, y + 8, 1300, 44
  );

  context.textAlign = 'center';
  context.fillStyle = '#704252';
  context.font = 'bold 23px Arial';
  context.fillText('OUR LITTLE MEMORIES', 800, 555);
  context.font = 'bold 19px Arial';
  context.fillText('SAURAV', 455, 590);
  context.fillText('ASHU BBU', 1145, 590);
  drawCertificatePhoto(context, document.getElementById('bondSauravPhoto'), 135, 610, 640, 285, 'SAURAV');
  drawCertificatePhoto(context, document.getElementById('bondAshuPhoto'), 825, 610, 640, 285, 'ASHU BBU');

  context.fillStyle = '#704252';
  context.font = 'bold 20px Arial';
  context.fillText('SAURAV’S SIGNATURE', 455, 990);
  context.fillText('ASHU BBU’S SIGNATURE', 1145, 990);
  context.fillStyle = '#fffaf0';
  context.fillRect(160, 1010, 590, 185);
  context.fillRect(850, 1010, 590, 185);
  context.strokeStyle = '#9b7b6a';
  context.lineWidth = 2;
  context.strokeRect(160, 1010, 590, 185);
  context.strokeRect(850, 1010, 590, 185);
  if (!drawImageContain(context, signatureImage, 180, 1020, 550, 160)) {
    context.textAlign = 'center';
    context.fillStyle = '#a08672';
    context.font = '22px Georgia';
    context.fillText('Signature optional', 455, 1115);
  }
  if (signatureStrokes.length) {
    context.save();
    context.translate(880, 1030);
    context.scale(0.55, 0.55);
    context.drawImage(signatureCanvas, 0, 0);
    context.restore();
  } else {
    context.textAlign = 'center';
    context.fillStyle = '#a08672';
    context.font = '22px Georgia';
    context.fillText('Signature optional', 1145, 1115);
  }
  context.strokeStyle = '#9b7b6a';
  context.beginPath();
  context.moveTo(160, 1220);
  context.lineTo(750, 1220);
  context.moveTo(850, 1220);
  context.lineTo(1440, 1220);
  context.stroke();
  context.textAlign = 'center';
  context.fillStyle = '#704252';
  context.font = 'bold 21px Arial';
  context.fillText('SAURAV', 455, 1255);
  context.fillText('ASHU BBU', 1145, 1255);
  context.fillStyle = '#8b7669';
  context.font = '18px Arial';
  context.fillText('MADE WITH LOVE · 05 DECEMBER 2026', 800, 1370);

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Your browser could not create the certificate PNG.'));
    }, 'image/png');
  });
}

function downloadBlob(blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ashu-bbu-signed-certificate.png';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

certificateDownload.addEventListener('click', async () => {
  try {
    downloadBlob(await createCertificateBlob());
    setBondStatus('Your certificate PNG has been downloaded.');
  } catch (error) {
    setBondStatus(error.message);
  }
});

function openWhatsAppFallback(blob) {
  downloadBlob(blob);
  const href = 'https://wa.me/?text=' + encodeURIComponent('Our signed birthday promise certificate 💗 (The PNG has been downloaded; attach it in WhatsApp.)');
  window.open(href, '_blank', 'noopener,noreferrer');
  setBondStatus('WhatsApp should open in a new tab. Attach the downloaded PNG, or use this link:', href);
}

certificateShare.addEventListener('click', async () => {
  try {
    const blob = await createCertificateBlob();
    const file = new File([blob], 'ashu-bbu-signed-certificate.png', { type: 'image/png' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'Our signed promise certificate',
          text: 'A little birthday promise for Ashu Bbu 💗'
        });
        setBondStatus('Your certificate was shared.');
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
        openWhatsAppFallback(blob);
        return;
      }
    }
    openWhatsAppFallback(blob);
  } catch (error) {
    setBondStatus(error.message);
  }
});

function addCelebrationParticles() {
  const effects = document.getElementById('fx');
  const colors = ['#ff4f91', '#ffd166', '#06d6a0', '#4cc9f0', '#c77dff', '#ff7b00'];
  const symbols = ['🎆', '🎇', '❤️', '🎉', '✨', '🌸'];

  for (let index = 0; index < 8; index++) {
    const firework = document.createElement('span');
    firework.className = 'firework-burst';
    firework.style.left = (8 + Math.random() * 84) + '%';
    firework.style.top = (8 + Math.random() * 58) + '%';
    firework.style.animationDelay = (Math.random() * 1.6) + 's';
    firework.style.setProperty('--burst-color', colors[index % colors.length]);
    effects.append(firework);
  }

  for (let index = 0; index < 45; index++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = Math.random() * 100 + '%';
    piece.style.backgroundColor = colors[index % colors.length];
    piece.style.setProperty('--drift', ((Math.random() - 0.5) * 230) + 'px');
    piece.style.animationDuration = (3.5 + Math.random() * 3) + 's';
    piece.style.animationDelay = (Math.random() * 1.8) + 's';
    effects.append(piece);
  }

  for (let index = 0; index < 12; index++) {
    const emoji = document.createElement('span');
    emoji.className = 'celebration-emoji';
    emoji.textContent = symbols[index % symbols.length];
    emoji.style.left = Math.random() * 100 + '%';
    emoji.style.setProperty('--drift', ((Math.random() - 0.5) * 190) + 'px');
    emoji.style.animationDuration = (3.8 + Math.random() * 2.5) + 's';
    emoji.style.animationDelay = (Math.random() * 1.6) + 's';
    effects.append(emoji);
  }
}

function celebrate() {
  celebrationTimers.forEach(timer => clearTimeout(timer));
  celebrationTimers = [];
  document.getElementById('fx').replaceChildren();
  cakeStage.classList.remove('wish-started', 'cut');
  void cakeStage.offsetWidth;
  cakeStage.classList.add('wish-started');
  addCelebrationParticles();
  celebrationTimers.push(setTimeout(() => cakeStage.classList.add('cut'), 1400));
  celebrationTimers.push(setTimeout(() => document.getElementById('fx').replaceChildren(), 8500));
}

document.getElementById('cutCake').addEventListener('click', celebrate);

function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  if (parts.length !== 2) throw new Error('Saved signature data is invalid.');
  const mimeType = parts[0].match(/data:(.*?);base64/);
  if (!mimeType) throw new Error('Saved signature data is invalid.');
  const bytes = atob(parts[1]);
  const array = new Uint8Array(bytes.length);
  for (let index = 0; index < bytes.length; index++) array[index] = bytes.charCodeAt(index);
  return new Blob([array], { type: mimeType[1] });
}

function readLegacySignature() {
  try {
    const savedSignature = localStorage.getItem('ashu-bbu-saurav-signature');
    return savedSignature && savedSignature.startsWith('data:image/') ? savedSignature : null;
  } catch (error) {
    return null;
  }
}

async function restoreLocalFiles() {
  try {
    await databasePromise;
    for (const slot of imageSlots) {
      const blob = await readLocalValue(slot.key);
      if (blob instanceof Blob) setImagePreview(slot, blob);
    }

    const strokes = await readLocalValue('ashu-signature-strokes');
    if (typeof strokes === 'string') {
      const parsedStrokes = JSON.parse(strokes);
      if (Array.isArray(parsedStrokes)) {
        parsedStrokes.forEach(stroke => {
          if (Array.isArray(stroke) && stroke.every(point =>
            point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
            point.x >= 0 && point.x <= signatureCanvas.width && point.y >= 0 && point.y <= signatureCanvas.height
          )) {
            signatureStrokes.push(stroke);
          }
        });
        drawSignatureStrokes();
      }
    }
  } catch (error) {
    showStorageFallback(error.message);
    const oldSignature = readLegacySignature();
    if (oldSignature) {
      try {
        const slot = imageSlots.find(item => item.key === 'saurav-signature');
        setImagePreview(slot, dataUrlToBlob(oldSignature));
      } catch (legacyError) {
        showStatus('bondStatus', 'Saved signature could not be restored. Upload it again if needed.');
      }
    }
    return;
  }

  try {
    const signatureSaved = await readLocalValue('saurav-signature');
    if (!(signatureSaved instanceof Blob)) {
      const oldSignature = readLegacySignature();
      if (oldSignature) {
        const blob = dataUrlToBlob(oldSignature);
        const slot = imageSlots.find(item => item.key === 'saurav-signature');
        setImagePreview(slot, blob);
        await writeLocalValue('saurav-signature', blob, 'saurav-signature.png');
      }
    }
  } catch (error) {
    showStorageFallback('Could not read the saved signature.');
  }
}

localFilesReady = restoreLocalFiles()
  .catch(error => showStorageFallback(error.message))
  .then(() => {
    localFilesRestored = true;
  });
