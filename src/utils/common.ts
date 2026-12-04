import { Seedling } from '../db';

export const getSeedlingDisplayPhoto = (seedling: Seedling): string | undefined => {
  if (seedling.notes && seedling.notes.length > 0) {
    const sortedNotes = [...seedling.notes].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    for (const note of sortedNotes) {
      if (note.photos && note.photos.length > 0) {
        return note.photos[note.photos.length - 1];
      }
    }
  }
  return seedling.photo;
};

export const compressImage = (file: File, maxWidth = 800, maxHeight = 800, quality = 0.7): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round(height * (maxWidth / width));
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round(width * (maxHeight / height));
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } else {
          resolve(event.target?.result as string);
        }
      };
      img.onerror = (error) => reject(error);
      if (event.target?.result) {
        img.src = event.target.result as string;
      } else {
        reject(new Error('Failed to read file as data URL'));
      }
    };
    reader.onerror = (error) => reject(error);
  });
};

export function getDistinctColor(existingColors: string[]): string {
  if (existingColors.length === 0) return '#10b981';

  const hues = existingColors.map(hex => {
    const rgb = hexToRgb(hex);
    if (!rgb) return 0;
    return rgbToHsl(rgb.r, rgb.g, rgb.b).h;
  });

  hues.sort((a, b) => a - b);

  let maxGap = 0;
  let bestHue = 0;

  for (let i = 0; i < hues.length; i++) {
    const nextHue = hues[(i + 1) % hues.length];
    let gap = nextHue - hues[i];
    if (gap < 0) gap += 360;

    if (gap > maxGap) {
      maxGap = gap;
      bestHue = (hues[i] + gap / 2) % 360;
    }
  }

  if (hues.length === 1) {
    bestHue = (hues[0] + 180) % 360;
  }

  return hslToHex(bestHue, 70, 50);
}

function hexToRgb(hex: string) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s, l = (max + min) / 2;

  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number) {
  l /= 100;
  const a = s * Math.min(l, 1 - l) / 100;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function stringToColor(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  let color = '#';
  for (let i = 0; i < 3; i++) {
    const value = (hash >> (i * 8)) & 0xFF;
    color += ('00' + value.toString(16)).slice(-2);
  }
  return color;
}

export interface PrintOptions {
  orientation?: 'landscape' | 'portrait';
  scale?: number;
  extraStyles?: string;
  hideHeader?: boolean;
}

export const printElement = (
  elementId: string,
  title: string,
  scaleOrOptions: number | PrintOptions = 100
) => {
  const element = document.getElementById(elementId);
  if (!element) return;

  const options: PrintOptions = typeof scaleOrOptions === 'number'
    ? { scale: scaleOrOptions, orientation: 'landscape' }
    : { scale: 100, orientation: 'landscape', ...scaleOrOptions };

  const scale = options.scale || 100;
  const orientation = options.orientation || 'landscape';

  const scaleStyle = scale !== 100 ? `
    body { 
      transform: scale(${scale / 100}); 
      transform-origin: top left; 
      width: ${100 * (100 / scale)}%;
      height: ${100 * (100 / scale)}%;
    }
  ` : '';

  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map(el => el.outerHTML)
    .join('\n');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        ${styles}
        <style>
          @page {
            size: ${orientation};
            margin: 10mm;
          }
          body { 
            font-family: system-ui, -apple-system, sans-serif; 
            padding: 16px; 
            color: #1c1917; 
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            background-color: white !important;
          }
          ${scaleStyle}
          .print\\:hidden { 
            display: none !important; 
          }
          h1 { 
            font-size: 22px; 
            margin-bottom: 16px; 
            font-weight: 600;
            color: #1c1917;
          }
          [style*="background-color"] {
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }
          .page-break-inside-avoid {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .page-break-after-always {
            break-after: page;
            page-break-after: always;
          }
          table {
            border-collapse: collapse;
            width: 100%;
          }
          th, td {
            border-color: #e7e5e4 !important;
          }
          ${options.extraStyles || ''}
        </style>
      </head>
      <body>
        ${options.hideHeader ? '' : `<h1 class="print:hidden">${title}</h1>`}
        ${element.innerHTML}
      </body>
    </html>
  `;

  let printWindow: Window | null = null;
  try {
    printWindow = window.open('', '_blank');
  } catch {
    printWindow = null;
  }

  if (printWindow) {
    try {
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow?.print();
        printWindow?.close();
      }, 500);
      return;
    } catch {
      // Fallback to iframe
    }
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentWindow?.document;
  if (frameDoc) {
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      } finally {
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
        }, 2000);
      }
    }, 500);
  } else {
    window.print();
  }
};
