export const INKS = ['#2F4A3A', '#4F7384', '#A9553F', '#D2A748', '#6F8A68', '#7A739C', '#33383A', '#D48F88', '#7A5A44', '#8DB4C4', '#9DBB7E', '#FFFFFF'];
// CSS pixels at 96 per inch
export const SIZES = { Infinite: null, A3: [1123, 1587], A4: [794, 1123], A5: [559, 794], A6: [397, 559], B5: [665, 945], Letter: [816, 1056], Square: [794, 794] };
// pen thickness: how many times the normal width, its name, and the size of its dot
export const THICK = [[0.16, 'Extra fine', 2], [0.32, 'Fine', 4], [0.6, 'Medium', 7], [1, 'Bold', 10], [1.6, 'Extra bold', 14], [2.4, 'Heaviest', 19]];
export const EDGE = [1, 1.6, 2.6, 4, 6.5, 10]; // the same six for shapes
export const PAPERS = ['Dotted', 'Plain', 'Ruled', 'Grid'];
export const STICKERS = [['fern', 'Fern', 84, 'p'], ['butterfly', 'Butterfly', 150, 'l'], ['cosmos', 'Cosmos flower', 110, 'p'], ['seal', 'Wax seal', 104, 'r'], ['mushroom', 'Mushrooms', 130, 'p'], ['moon', 'Moon', 120, 'l'], ['ticket', 'Ticket', 170, 'r'], ['teacup', 'Teacup', 140, 'l'], ['stamp', 'Postage stamp', 120, 'r'], ['lavender', 'Lavender', 100, 'p'], ['key', 'Old key', 64, 'l'], ['label', 'Label', 190, 'r'], ['torn', 'Torn paper', 260, 'r'], ['washi-gingham', 'Gingham tape', 220, 't'], ['washi-floral', 'Floral tape', 220, 't'], ['rose', 'Rose', 100, 'p'], ['sunflower', 'Sunflower', 110, 'p'], ['tulips', 'Tulips', 120, 'p'], ['eucalyptus', 'Eucalyptus', 96, 'p'], ['wreath', 'Wreath', 200, 'p'], ['autumn-leaf', 'Autumn leaf', 100, 'p'], ['acorns', 'Acorns', 100, 'p'], ['lemons', 'Lemon branch', 170, 'p'], ['strawberries', 'Strawberries', 120, 'p'], ['bluebird', 'Bluebird', 160, 'l'], ['bee', 'Bee', 100, 'l'], ['moth', 'Moth', 150, 'l'], ['snail', 'Snail', 120, 'l'], ['sleepy-cat', 'Sleepy cat', 160, 'l'], ['airmail', 'Airmail letter', 190, 'r'], ['photo-frame', 'Photo frame', 240, 'r'], ['kraft-tag', 'Kraft tag', 190, 'r'], ['grid-paper', 'Grid paper', 240, 'r'], ['to-do-list', 'To do list', 220, 'r'], ['bookmark', 'Bookmark', 60, 'r'], ['ribbon', 'Ribbon', 220, 'r'], ['doily', 'Lace doily', 180, 'r'], ['postmark', 'Postmark', 180, 'r'], ['paper-clip', 'Paper clip', 44, 'r'], ['tape-stripe', 'Striped tape', 220, 't'], ['tape-leaf', 'Leaf tape', 220, 't'], ['tape-dots', 'Dotted tape', 220, 't'], ['tape-kraft', 'Kraft tape', 220, 't'], ['tape-night', 'Starry tape', 220, 't'], ['quill-ink', 'Quill and ink', 96, 'l'], ['open-book', 'Open book', 150, 'l'], ['book-stack', 'Books and tea', 140, 'l'], ['candle', 'Candle', 100, 'l'], ['pocket-watch', 'Pocket watch', 120, 'l'], ['hot-air-balloon', 'Hot air balloon', 130, 'l'], ['camera', 'Camera', 140, 'l'], ['sun', 'Sun', 140, 'l'], ['rain-cloud', 'Rain cloud', 130, 'l'], ['bow', 'Bow', 110, 'l'], ['stars', 'Stars', 130, 'l']];
export const STICKER_SETS = [['all', 'All'], ['p', 'Nature'], ['l', 'Little things'], ['r', 'Paper'], ['t', 'Tape'], ['mine', 'Mine']];
export const COVER_STICKERS = ['fern', 'butterfly', 'cosmos', 'seal', 'mushroom', 'moon', 'ticket', 'teacup', 'stamp', 'lavender', 'key', 'label', 'rose', 'sunflower', 'tulips', 'wreath', 'lemons', 'strawberries', 'bluebird', 'bee', 'moth', 'snail', 'sleepy-cat', 'airmail', 'quill-ink', 'open-book', 'book-stack', 'candle', 'pocket-watch', 'hot-air-balloon', 'camera', 'sun', 'stars'];
export const FONTS = ['Caveat', 'Homemade Apple', 'La Belle Aurore', 'Reenie Beanie', 'Kalam', 'Special Elite', 'Sorts Mill Goudy', 'Figtree'];
// in points, as in Word. The page itself works in pixels: 1 point is 4/3 pixels
export const NEON = ['#FFF23A', '#B8FF3D', '#45F5B5', '#52E5FF', '#FF7BE5', '#FF9248'];
export const POINTS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 54, 60, 72, 80, 96, 120, 144];
export const COVERS = [['Moss', '#4A6350'], ['Sage', '#A9BCA3'], ['Lake', '#4F7384'], ['Night', '#38474F'], ['Petal', '#D8B9AE'], ['Wheat', '#D9C08A'], ['Rosehip', '#A04E39']];
export const KINDS = [['journal', 'Journal', 'Journals'], ['note', 'Notes', 'Notes'], ['document', 'Work document', 'Work documents']];
export const pageBox = (p) => {
  if (p.box) return p.box;
  const s = SIZES[p.size];
  return s ? (p.landscape ? { w: s[1], h: s[0] } : { w: s[0], h: s[1] }) : null;
};
