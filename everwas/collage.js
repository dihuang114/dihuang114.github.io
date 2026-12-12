'use strict';

window.GardenCollage = (() => {
  const serif = '"Songti SC","Noto Serif CJK SC","SimSun",serif';
  const frameWidth = 350;
  const frameHeight = 357;
  const stepX = 332;
  const stepY = 349;

  async function readPhoto(source) {
    if (!source) return null;
    const image = new Image();
    image.src = source;
    try { await image.decode(); return image; }
    catch { return null; }
  }

  function fitText(context, text, width) {
    if (context.measureText(text).width <= width) return text;
    const characters = Array.from(text);
    while (characters.length && context.measureText(characters.join('') + '…').width > width) characters.pop();
    return characters.join('') + '…';
  }

  function drawPrint(context, item, image, x, y, index, grayscale) {
    context.save();
    context.translate(x, y);
    context.rotate(([-3.4, 2.1, -1.8, 3.2, -0.9][index % 5]) * Math.PI / 180);

    const left = -frameWidth / 2;
    const top = -frameHeight / 2;
    context.shadowColor = '#00000030';
    context.shadowOffsetY = 8;
    context.shadowBlur = 20;
    context.fillStyle = '#ffffff';
    context.fillRect(left, top, frameWidth, frameHeight);
    context.shadowColor = 'transparent';
    context.strokeStyle = '#dedede';
    context.strokeRect(left + .5, top + .5, frameWidth - 1, frameHeight - 1);

    const photoX = left + 14, photoY = top + 14, photoWidth = frameWidth - 28, photoHeight = 270;
    if (image) {
      const scale = Math.max(photoWidth / image.naturalWidth, photoHeight / image.naturalHeight);
      const sw = photoWidth / scale, sh = photoHeight / scale;
      context.filter = 'grayscale(' + grayscale + ')';
      context.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, photoX, photoY, photoWidth, photoHeight);
      context.filter = 'none';
    } else {
      context.fillStyle = '#ededed';
      context.fillRect(photoX, photoY, photoWidth, photoHeight);
      context.strokeStyle = '#b5b5b5';
      context.lineWidth = 2.5;
      context.beginPath();
      context.moveTo(-35, -8);
      context.lineTo(-35, -39);
      context.arc(0, -39, 35, Math.PI, 0);
      context.lineTo(35, -8);
      context.moveTo(-46, -8);
      context.lineTo(46, -8);
      context.stroke();
    }

    context.fillStyle = '#222222';
    context.font = '600 25px ' + serif;
    context.textAlign = 'center';
    context.fillText(fitText(context, item.name, photoWidth - 12), 0, top + 326);
    context.restore();
  }

  async function create(items, grayscale = 0, title = Everwas.t('collageTitle')) {
    const columns = Math.min(items.length, Math.ceil(Math.sqrt(items.length)));
    const rows = Math.ceil(items.length / columns);
    const width = 108 + frameWidth + (columns - 1) * stepX;
    const height = 177 + frameHeight + (rows - 1) * stepY;
    const scale = Math.min(columns <= 2 ? 2.3 : 1.4, 4096 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法生成图片。');
    context.scale(scale, scale);
    context.fillStyle = '#ededeb';
    context.fillRect(0, 0, width, height);

    context.fillStyle = '#1d1d1d';
    context.font = '600 38px ' + serif;
    context.textAlign = 'center';
    context.fillText(title, width / 2, 65);
    context.font = '500 17px ' + serif;
    context.fillText(Everwas.brand, width / 2, 92);
    context.fillStyle = '#9b9b9b';
    context.fillRect(width / 2 - 21, 108, 42, 1);

    for (let i = 0; i < items.length; i++) {
      const image = await readPhoto(items[i].photo);
      const row = Math.floor(i / columns);
      const rowSize = Math.min(columns, items.length - row * columns);
      const x = width / 2 + (i % columns - (rowSize - 1) / 2) * stepX;
      const y = 126 + frameHeight / 2 + row * stepY + (i % 2 ? 5 : 0);
      drawPrint(context, items[i], image, x, y, i, grayscale);
    }

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('无法生成图片。');
    return blob;
  }

  return {create};
})();
