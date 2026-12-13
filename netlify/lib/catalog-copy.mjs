// Owner-editable suggestions. Each row groups a material with the crystal
// traditions used by this shop. These are symbolic associations.
const stones = [
  ['blue chalcedony with diamond apophyllite','throat third-eye crown','Cancer Gemini Libra','Calm,Communication,Clarity'],
  ['blue chalcedony','throat','Cancer Gemini','Calm,Communication,Clarity'],
  ['rose quartz','heart','Taurus Libra Cancer','Love,Compassion,Peace'],
  ['smoky quartz','root','Capricorn Scorpio','Grounding,Stability,Reflection'],
  ['clear quartz','crown third-eye','Aries Libra Capricorn','Clarity,Focus,Awareness'],
  ['black tourmaline','root','Capricorn','Grounding,Protection,Emotional strength'],
  ['bumblebee jasper','sacral solar-plexus','Taurus Leo','Courage,Creativity,Motivation'],
  ['sumatran blue amber','solar-plexus','Leo','Warmth,Vitality,Confidence'],
  ['blue amber','solar-plexus','Leo','Warmth,Vitality,Confidence'],
  ['moss agate','heart','Virgo','Growth,Patience,Balance'],
  ['flower agate','heart sacral','Taurus','Growth,Patience,Creativity'],
  ['labradorite','third-eye crown','Leo Scorpio Sagittarius','Transformation,Intuition,Protection'],
  ['pyrite','solar-plexus','Leo','Abundance,Confidence,Protection'],
  ['black amethyst','root third-eye crown','Aquarius Pisces Capricorn Scorpio','Protection,Grounding,Intuition'],
  ['amethyst','third-eye crown','Pisces Aquarius','Peace,Intuition,Reflection'],
  ['carnelian','sacral','Aries Leo','Courage,Creativity,Vitality'],
  ['apophyllite','third-eye crown','Gemini','Clarity,Reflection,Connection'],
  ['chalcedony','throat','Gemini','Calm,Communication,Harmony'],
  ['moonstone','crown sacral','Cancer','Intuition,Reflection,Cycles'],
  ['fluorite','third-eye','Pisces','Focus,Clarity,Balance'],
  ['obsidian','root','Scorpio','Grounding,Protection,Reflection'],
  ['selenite','crown','Cancer','Clarity,Peace,Reflection'],
  ['citrine','solar-plexus','Leo','Confidence,Abundance,Joy'],
  ['howlite','crown','Gemini','Patience,Peace,Awareness'],
  ['sodalite','throat third-eye','Sagittarius','Communication,Clarity,Trust'],
  ['amazonite','heart throat','Virgo','Harmony,Truth,Communication'],
  ['petrified wood','root','Taurus','Grounding,Patience,Stability'],
  ['feldspar','sacral','Aquarius','Creativity,Patience,Balance'],
  ['quartz','crown','Aries','Clarity,Focus,Intention'],
  ['agate','root','Gemini','Balance,Grounding,Patience'],
  ['jasper','root','Aries','Grounding,Stability,Courage'],
];

const forms = [
  ['wire-wrapped piece',/\bwire[ -]wrap(?:ped)?\b/i,'jewelry/wire-wrapped','The wirework frames the stone as a piece of jewelry.'],
  ['bracelet',/\bbracelets?\b/i,'jewelry/bracelets','The bracelet form makes the stone part of an everyday jewelry collection.'],
  ['pendant',/\bpendants?\b/i,'jewelry/pendants','The pendant can be styled with a favorite chain or cord.'],
  ['ring',/\brings?\b/i,'jewelry/rings','The ring brings the stone into a wearable setting.'],
  ['turtle',/\bturtles?\b/i,'polished','The turtle motif makes a distinctive addition to a collection of animal shapes.'],
  ['skull',/\bskulls?\b/i,'polished','The skull motif gives the piece a sculptural silhouette.'],
  ['heart',/\bhearts?\b/i,'polished','Its heart shape lends itself to a keepsake or a gift.'],
  ['moon',/\b(?:crescent(?: moon)?|moon carving)\b/i,'polished','The curved outline gives this piece its lunar silhouette.'],
  ['sphere',/\b(?:spheres?|orbs?)\b/i,'polished','The spherical form can be viewed from every angle.'],
  ['tower',/\btowers?\b/i,'polished','The upright tower shape gives a display a vertical focal point.'],
  ['freeform',/\bfree[ -]?forms?\b/i,'polished','The freeform shape offers a different profile as the piece is turned.'],
  ['palm stone',/\bpalm[ -]stones?\b/i,'polished','The palm-stone shape is suited to holding and turning in the hand.'],
  ['cabochon',/\bcabochons?\b/i,'polished','The cabochon form shows the face of the stone without facets.'],
  ['carving',/\bcarv(?:ed|ings?)\b/i,'polished','The carved form gives the piece a sculptural presence.'],
  ['cluster',/\bclusters?\b/i,'specimen','The cluster form can be displayed from several angles.'],
  ['specimen',/\b(?:specimens?|raw|rough|unpolished)\b/i,'specimen','The specimen form keeps the focus on the mineral itself.'],
];

// Only use product facts the seller actually supplied. Skip uncertain or
// negated notes, promotional claims and instructions rather than quoting them.
const uncertain = /\b(?:unknown|possibly|possible|maybe|probably|unsure|unconfirmed|uncertain|not|no|could be|might be|looks like|resembles|similar to|or|faux|imitation|synthetic|simulated|replica|glass|resin|colored like)\b|\?/i;
const unsuitable = /https?:|www\.|[<>\r\n]|\b(?:cures?|treat(?:s|ment)?|heal(?:s|ing)?|prevent(?:s|ion)?|relie(?:f|ve[sd]?)|helps?|improves?|boosts?|reduces?|wards off|protects against|remed(?:y|ies)|medical|disease|anxiety|depression|migraines?|pain|cancer treatment|diagnos\w*|therapy|detox\w*|insomnia|arthritis|adhd|infection|blood pressure|weight loss|guarantee\w*|proven|ignore|instruction\w*|discount|shipping|price|stock|buy now)\b/i;
const clauses = text => text.split(/(?:[;!\n]|(?<=\?)|,(?!\d)|\.(?=\s|$)|\s+but\s+)/i).map(s=>s.trim()).filter(Boolean);
const capitalize = s => s[0].toUpperCase()+s.slice(1);
const clean = value => typeof value==='string' ? value.replace(/[\u0000-\u001f]+/g,' ').trim() : '';
const term = (text, word) => new RegExp('\\b'+word+'\\b','i').test(text);
const group = (array,index) => array ? array[index].split(' ') : [];
const finishPattern = /\b(polished|matte|faceted|tumbled|rough|raw|unpolished)\b/i;
const quantity = '(?:about |approximately |approx\\.? |over |under )?\\d+(?:[.,]\\d+)?';
const weights = new RegExp('\\b('+quantity+'\\s*(?:lb(?:s)?|pounds?|kg|kilograms?|oz|ounces?|grams?|g)\\b(?:\\s+\\d+(?:\\.\\d+)?\\s*(?:oz|ounces?)\\b)?)','i');
const dimensions = new RegExp('\\b('+quantity+'(?:\\s*[x×]\\s*\\d+(?:\\.\\d+)?){0,2}\\s*(?:mm|cm|inches|inch|millimeters?|centimeters?)\\b(?:\\s+(?:long|wide|tall|across|beads?))?)','i');
const origins = /\b(from|made in|mined in|carved in|origin\s*[:–-]?)\s+(India|Madagascar|Kenya|Indonesia|Sumatra|Brazil|Uruguay|Mexico|Morocco|Peru|China|Pakistan|Afghanistan|Namibia|South Africa|United States|Australia|Canada)\b/i;
const detail = /\b(?:(?:pale |light |dark |deep |icy[ -])?(?:golden|gold|orange|copper|rosy|pink|green|blue|white|black|purple|silver|brown)[ -](?:flash(?:es)?|veining|banding|inclusions?|striations?|tones?)|druzy (?:surface|crystals?)|flat base)\b/gi;
const finishCategories = {
  'polished:pyrite':'crystal-type/polished/pyrite',
  'polished:bumblebee jasper':'crystal-type/polished/bumblebee-jasper',
  'polished:sumatran blue amber':'crystal-type/polished/sumatran-blue-amber',
  'specimen:black tourmaline':'crystal-type/specimen/black-tourmaline',
  'specimen:quartz':'crystal-type/specimen/quartz',
  'specimen:clear quartz':'crystal-type/specimen/quartz',
  'specimen:rose quartz':'crystal-type/specimen/quartz',
  'specimen:smoky quartz':'crystal-type/specimen/quartz',
  'specimen:feldspar':'crystal-type/specimen/feldspar',
};

function categoryFor(form,finish,stone,facts) {
  if (form?.[2].startsWith('jewelry/')) return form[2];
  const statement = /\b(?:statement|extra[ -]large|XL)\b/i.test(facts);
  const raw = ['rough','raw','unpolished'].includes(finish);
  const style = raw ? 'specimen' : form?.[2] || (finish?'polished':'');
  if (statement) return style ? 'statement-pieces/'+style : 'statement-pieces';
  if (!style) return stone ? 'crystal-type' : '';
  return finishCategories[style+':'+stone] || 'crystal-type/'+style;
}

export function catalogDraft({name='',notes=''} = {}) {
  name=clean(name).slice(0,140);
  notes=clean(typeof notes==='string'?notes.replace(/[\n\r]+/g,'; '):'').slice(0,1500);
  const pieces=clauses(name+'; '+notes);
  const safe=pieces.filter(s=>!uncertain.test(s)).map(s=>s.split(unsuitable,1)[0]);
  const facts=safe.join('; ');
  // A note explicitly questioning or contradicting the supplied identification
  // takes priority over a confident-sounding title.
  const questionable=pieces.filter(s=>uncertain.test(s)).join(' ');
  const stone=stones.find(([material])=>term(facts,material) && !term(questionable,material));
  const material=stone?.[0] || '';
  const form=forms.find(([,pattern])=>pattern.test(facts));
  const finish=facts.match(finishPattern)?.[1].toLowerCase() || '';
  const small=/\b(?:mini|miniature)\b/i.test(facts) ? 'miniature' : '';
  const disputedName=stones.some(([m])=>term(name,m)&&term(questionable,m));
  const safeName=name && !unsuitable.test(name) && !uncertain.test(name) && !disputedName &&
    /^[\p{L}\d][\p{L}\d ,.'’()&/–—-]*$/u.test(name) && !/\b(?:rare|genuine|authentic|certified|for|against)\b/i.test(name);
  const subject=[small,material,form?.[0]].filter(Boolean).join(' ') || 'collection piece';
  const outputName=safeName ? name : capitalize(subject);
  const noun = subject==='collection piece' && safeName ? name : subject;
  const sentences=[];
  if (form || material || finish) {
    const item=form || !material ? noun : noun+' piece';
    if (finish && !['raw','rough','unpolished'].includes(finish)) {
      sentences.push('This '+item+' has a '+finish+' finish.');
    } else if (finish && form?.[0]==='specimen') {
      sentences.push('This '+(material || 'mineral')+' specimen is offered in '+(/^(?:raw|rough)$/.test(finish)?'rough':'unpolished')+' form.');
    } else {
      sentences.push('This '+item+' is part of the Aureate Crystals collection.');
    }
    if (form) sentences.push(form[3]);
    else if (stone) {
      const [first,second]=stone[3].toLowerCase().split(',');
      sentences.push('In crystal traditions, '+material+' symbolizes '+first+' and '+second+'.');
    }
  } else {
    sentences.push(safeName ? name+' is part of the Aureate Crystals collection.' : 'A piece from the Aureate Crystals collection.');
  }
  const features=[...new Set(Array.from(facts.matchAll(detail),m=>m[0].toLowerCase()))].slice(0,3);
  if (features.length) sentences.push('Details include '+features.join(' and ')+'.');
  const origin=facts.match(origins);
  if (origin) {
    const place=origin[2].toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
    const verb=/made|carved|mined/i.test(origin[1]) ? origin[1].toLowerCase() : 'from';
    sentences.push('The piece is '+verb+' '+place+'.');
  }
  const weight=facts.match(weights)?.[1], size=facts.match(dimensions)?.[1];
  if (weight) sentences.push('The listed weight is '+weight+'.');
  if (size) sentences.push('The listed size is '+size+'.');
  const category=categoryFor(form,finish,material,facts);
  return {
    name:outputName, description:sentences.join(' '), categories:category?[category]:[],
    chakra:group(stone,1), zodiac:group(stone,2),
    properties:stone ? stone[3].split(',') : ['Reflection','Intention','Awareness'],
  };
}
