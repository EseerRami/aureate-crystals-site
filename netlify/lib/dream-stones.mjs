export const stones = {
  'Rose Quartz':['rose-quartz','A pink variety of quartz with a soft, cloudy appearance.'],
  'Clear Quartz':['clear-quartz-raw','Quartz in its clear, colorless form.'],
  'Smoky Quartz':['smokey-quartz-tower','A translucent variety of quartz with smoky brown or gray tones.'],
  'Fluorite':['flourite','A mineral that often shows bands of purple, green, or clear color.'],
  'Labradorite':['labradorite','A feldspar whose polished surface can flash color as it turns.'],
  'Black Tourmaline':['','Also called schorl, this dark mineral forms the black crystals in the specimen pictured.']
};
export function stoneDetails(name) {
  if (!Object.hasOwn(stones,name)) return {};
  const [file,description] = stones[name];
  return {description,image:file ? '/assets/dream/'+file+'.jpg' : '/assets/products/tourmaline-white/8579.jpg'};
}
