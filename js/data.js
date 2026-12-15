export const INKS = [['Forest ink', '#2F4A3A'], ['Charcoal', '#33383A'], ['Moss', '#6F8A68'], ['Lake', '#4F7384'], ['Dusk', '#7A739C'], ['Rosehip', '#A9553F'], ['Pollen', '#D2A748'], ['Petal', '#D48F88'], ['Bark', '#7A5A44'], ['Fern', '#9DBB7E'], ['Sky', '#8DB4C4']];
// CSS pixels at 96 per inch
export const SIZES = { Infinite: null, A3: [1123, 1587], A4: [794, 1123], A5: [559, 794], A6: [397, 559], B5: [665, 945], Letter: [816, 1056], Square: [794, 794] };
export const PAPERS = ['Dotted', 'Plain', 'Ruled', 'Grid'];
export const STICKERS = [['fern', 'Fern', 84], ['butterfly', 'Butterfly', 150], ['cosmos', 'Cosmos flower', 110], ['seal', 'Wax seal', 104], ['mushroom', 'Mushrooms', 130], ['moon', 'Moon', 120], ['ticket', 'Ticket', 170], ['teacup', 'Teacup', 140], ['stamp', 'Postage stamp', 120], ['lavender', 'Lavender', 100], ['key', 'Old key', 64], ['label', 'Label', 190], ['torn', 'Torn paper', 260], ['washi-gingham', 'Gingham tape', 220], ['washi-floral', 'Floral tape', 220]];
export const FONTS = [['Caveat', 'Caveat', 34], ['Homemade Apple', 'Homemade Apple', 24], ['La Belle Aurore', 'La Belle Aurore', 32], ['Reenie Beanie', 'Reenie Beanie', 38], ['Kalam', 'Kalam', 28], ['Special Elite', 'Special Elite', 24], ['Sorts Mill Goudy', 'Sorts Mill Goudy', 30], ['Figtree', 'Figtree', 24]];
export const COVERS = [['Moss', '#4A6350'], ['Sage', '#A9BCA3'], ['Lake', '#4F7384'], ['Night', '#38474F'], ['Petal', '#D8B9AE'], ['Wheat', '#D9C08A'], ['Rosehip', '#A04E39']];
export const KINDS = [['journal', 'Journal', 'Journals'], ['note', 'Notes', 'Notes'], ['document', 'Work document', 'Work documents']];
export const pageBox = (p) => {
  if (p.box) return p.box;
  const s = SIZES[p.size];
  return s ? (p.landscape ? { w: s[1], h: s[0] } : { w: s[0], h: s[1] }) : null;
};
