import {stoneDetails} from './dream-stones.mjs';
const meanings = {
  'selenite':'stillness and a fresh start', 'moonstone':'intuition and the rhythms of change',
  'amethyst':'quiet reflection', 'black-tourmaline':'grounding and protection',
  'obsidian':'honest self-reflection', 'smoky-quartz':'letting go and returning to the present',
  'labradorite':'curiosity and discovery', 'fluorite':'focus and organization',
  'clear-quartz':'clarity of intention', 'lepidolite':'gentleness during change',
  'citrine':'joy and appreciation', 'carnelian':'courage and creative action',
  'rose-quartz':'compassion and affection', 'moldavite':'transition and new possibilities'
};
const prompts = {
  peace:['Name the detail that made the dream feel safe.','What part of that calm would you like to carry into tomorrow?','Write one small way to make space for that feeling tonight.'],
  fear:['Notice where you feel supported right now, especially if the dream left you unsettled.','Sketch the frightening image, then write what you wish you could have said or done.','Give the dream a gentler ending in one sentence.'],
  wonder:['Describe the moment that surprised you most.','Group the dream’s images by what felt familiar and what felt new.','Choose one unanswered question from the dream to sit with.'],
  confusion:['Write one detail you remember clearly before trying to interpret the rest.','Put three moments from the dream in order. Which one changed the feeling?','Give yourself permission to leave one question unanswered today.'],
  joy:['Write down the moment you wish had lasted longer.','Choose one small thing you could do today to revisit that feeling.','Think of someone you would like to share that joy with.'],
  longing:['Name what you missed in the dream and one small way to honor it today.','Imagine another path through the scene. What would you hope to find?','Write kindly to the part of yourself that still longs for that moment.']
};
export function withCrystalGuidance(reading) {
  if (!reading) return null;
  return {...reading, crystals:reading.crystals.map((crystal,index) => {
    const key = crystal.name.toLowerCase().replaceAll(' ','-');
    return {...stoneDetails(crystal.name),...crystal,meaning:crystal.name+' symbolizes '+meanings[key]+'.',reflection:reading.narrative ? '' : prompts[reading.emotion][index]};
  })};
}
const frequencyNames = {
  396:'Liberation', 417:'Undoing Situations', 432:'Cosmic Harmony',
  528:'Transformation & Miracles', 639:'Connection', 741:'Intuition & Awakening',
  852:'Spiritual Order', 963:'Divine Connection'
};
export function readingSections(reading) {
  const narrativeSections = [];
  for (const section of reading.narrative?.sections || []) {
    if (section.title || !narrativeSections.length) narrativeSections.push([section.title || 'Your dream interpretation', []]);
    narrativeSections.at(-1)[1].push(section.paragraph);
  }
  const frequencies = (reading.interp.frequencies || []).map(hz =>
    frequencyNames[hz] ? hz+' Hz — '+frequencyNames[hz] : hz+' Hz'
  );
  return [
    ...(reading.narrative ? narrativeSections : [['Your dream interpretation',[reading.interp.opening,reading.interp.message,reading.symbolText,reading.seekText].filter(Boolean)]]),
    ...reading.crystals.map(c=>[c.name,[c.meaning,c.use+' '+c.reflection]]),
    ...(frequencies.length ? [['Recommended frequencies', frequencies]] : [])
  ];
}
