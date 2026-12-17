// Take or pick a photo. Native apps use the Capacitor Camera plugin (asks the system
// "Take photo / Choose from library"); the web build falls back to a file picker.
import { Capacitor } from '@capacitor/core';

async function shrink(src, max = 1024) {
  const img = new Image(); img.src = src; await img.decode();
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  return { url, base64: url.split(',')[1], mimeType: 'image/jpeg' };
}

export async function getPhoto() {
  if (Capacitor.isNativePlatform()) {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const ph = await Camera.getPhoto({ quality: 80, width: 1024, resultType: CameraResultType.DataUrl, source: CameraSource.Prompt, correctOrientation: true });
    return shrink(ph.dataUrl);
  }
  return new Promise((resolve, reject) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
    inp.onchange = () => { const f = inp.files[0]; if (!f) return reject(new Error('cancelled')); const r = new FileReader(); r.onload = () => shrink(r.result).then(resolve, reject); r.readAsDataURL(f); };
    inp.click();
  });
}

// Small copy of a photo (for the on-device demo, which keeps photos in the browser).
export async function thumb(src, max = 420) {
  const img = new Image(); img.src = src; await img.decode();
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}
