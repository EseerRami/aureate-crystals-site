const accepted = new Set(['image/png', 'image/jpeg', 'image/webp']);
const maxUpload = 4_000_000;

function loadPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(Error('This browser cannot open the photo. Choose a JPEG, PNG, or WebP image, or export the original as JPEG.')); };
    image.src = url;
  });
}

async function resized(image, size, mime, quality) {
  const ratio = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('This browser could not resize the photo.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.size) resolve(blob);
    else reject(Error('This photo could not be resized. Try a smaller copy.'));
  }, mime, quality));
}

export async function localPhoto(file) {
  const extension=file.name.split('.').pop()?.toLowerCase();
  const type=file.type || ({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}[extension] || '');
  const heic = !accepted.has(type) && (/^image\/hei[cf](?:-sequence)?$/i.test(type) || /\.hei[cf]$/i.test(file.name));
  if (!accepted.has(type) && !heic) throw Error('Choose JPEG, PNG, or WebP photos, or export the original as JPEG.');
  if (!file.size) throw Error('The selected photo is empty.');
  const image = await loadPhoto(file);
  if (!heic && file.size <= maxUpload) return {blob:type===file.type?file:file.slice(0,file.size,type), reduced:false, converted:false};
  // Preserve transparency and keep the whole camera frame at its original aspect ratio.
  const format = heic || type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  const longest = Math.max(image.naturalWidth,image.naturalHeight);
  const sizes = [...new Set([...(heic?[longest]:[]), 3000, 2400, 1800, 1350, 1000].map(s=>Math.min(s,longest)))];
  for (const size of sizes) {
    const blob = await resized(image, size, format, 0.94);
    if (blob.size <= maxUpload) return {blob, reduced:!heic || longest>size, converted:heic};
  }
  throw Error('The photo is too large. Choose a smaller copy.');
}

export async function analysisPhoto(blob) {
  const image = await loadPhoto(blob);
  for (const size of [700, 550, 400]) {
    const small = await resized(image, size, 'image/jpeg', 0.78);
    if (small.size > 245000) continue;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error('Could not read the photo preview.'));
      reader.readAsDataURL(small);
    });
  }
  throw Error('Could not prepare a photo preview for the description.');
}
