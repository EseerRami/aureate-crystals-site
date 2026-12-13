const INTERPRETATIONS = {
  peace: {
    opening: "Your dream reveals a soul seeking stillness in the cosmic flow.",
    message: "The tranquility that washed through your dreamscape is a mirror of the deep peace your spirit already carries within. The universe is gently reminding you that calm is not something you need to find — it already lives inside you, waiting to be acknowledged.",
    crystals: ["selenite", "moonstone", "amethyst"],
    frequencies: [432, 528]
  },
  fear: {
    opening: "Your dream speaks of shadows that carry hidden wisdom.",
    message: "The darkness you encountered is not your enemy — it is a guardian standing at the threshold of transformation. Fear in dreams often signals that you are on the verge of a profound breakthrough. What you fear is often what you most need to face to unlock your next level of growth.",
    crystals: ["black-tourmaline", "obsidian", "smoky-quartz"],
    frequencies: [396, 417]
  },
  wonder: {
    opening: "Your dream shimmers with the magic of infinite possibility.",
    message: "Wonder is the language of the soul recognizing its own vastness. Your dreamscape opened portals to dimensions where anything is possible — this is your higher self showing you the truth of your unlimited potential. The awe you felt is the vibration of alignment.",
    crystals: ["labradorite", "fluorite", "moonstone"],
    frequencies: [852, 963]
  },
  confusion: {
    opening: "Your dream weaves a labyrinth of hidden meaning.",
    message: "What appears as confusion is actually your subconscious processing a profound shift. Like a chrysalis dissolving before the butterfly emerges, your old patterns of thinking are breaking apart to make way for new understanding. Trust the process — clarity is on its way.",
    crystals: ["clear-quartz", "fluorite", "lepidolite"],
    frequencies: [741, 528]
  },
  joy: {
    opening: "Your dream radiates with the golden light of pure bliss.",
    message: "Joy in the dream realm is a direct transmission from your highest self. This dream is confirmation that you are moving in the right direction. Your soul is celebrating — honor this feeling and carry it with you into your waking hours as a compass pointing toward your true path.",
    crystals: ["citrine", "carnelian", "rose-quartz"],
    frequencies: [528, 639]
  },
  longing: {
    opening: "Your dream echoes with the ancient call of the soul.",
    message: "The longing you feel is sacred — it is the pull of your destiny reaching back through time to guide you forward. Something magnificent is calling to you from beyond the veil. This ache is not emptiness; it is the gravitational pull of the life your soul chose before you were born.",
    crystals: ["moldavite", "labradorite", "amethyst"],
    frequencies: [639, 852]
  }
};

const uses = {
  "selenite": "Place it beside your journal as you write down a peaceful detail.",
  "moonstone": "Hold it while recalling the feeling that lingered after waking.",
  "amethyst": "Set it beside your bed as a reminder to record your next dream.",
  "black-tourmaline": "Hold it while naming three things that help you feel grounded.",
  "obsidian": "Place it beside your journal and write about a shadow or fear from the dream.",
  "smoky-quartz": "Rest it in your palm and take three slow breaths.",
  "labradorite": "Turn it in the light as you recall a surprising detail.",
  "fluorite": "Use it as a focus while sorting your dream into a beginning, middle, and end.",
  "clear-quartz": "Keep it beside a written question you want to reflect on.",
  "lepidolite": "Hold it during a quiet pause before journaling.",
  "citrine": "Set it near a note about something that brought you joy.",
  "carnelian": "Choose one small action inspired by the dream and place the stone nearby.",
  "rose-quartz": "Hold it while writing a kind message to yourself.",
  "moldavite": "Use it as a reminder of a change you want to explore."
};
export function makeReading(dreamData) {
  if (typeof dreamData?.text !== 'string' || !dreamData.text.trim() || dreamData.text.length > 12000) return null;
  if (![dreamData.emotion,dreamData.seeking].every(v=>v == null || (typeof v === 'string' && v.length <= 1000))) return null;
  const details = dreamData.symbols;
  if (details != null && !(typeof details === 'string' && details.length <= 1000) && !(Array.isArray(details) && details.length <= 12 && details.every(v=>typeof v === 'string' && v.length <= 1000))) return null;
  if (!Object.hasOwn(INTERPRETATIONS,dreamData.emotion) || !Array.isArray(details)) {
    return {emotion:dreamData.emotion || '',seeking:dreamData.seeking || '',interp:{frequencies:[432,639]},crystals:[]};
  }
  const emotion = dreamData.emotion || 'wonder';
  const interp = INTERPRETATIONS[emotion];

  // Symbol bonus text
  let symbolText = '';
  {
    const symbolMeanings = {
      water: 'The water in your dream symbolizes emotional depth and the flow of subconscious wisdom.',
      flying: 'Flight represents your soul\'s desire for freedom and transcendence beyond earthly limitations.',
      animals: 'Animal spirits appeared as guides — they carry messages from the natural world for you.',
      crystals: 'Crystals appearing in your dream is a powerful sign — the mineral kingdom is calling to you directly.',
      light: 'The light you witnessed is divine guidance illuminating your path forward.',
      shadows: 'Shadows represent the unintegrated parts of yourself that hold immense untapped power.',
      nature: 'Nature\'s presence connects you to the ancient healing energy of Mother Earth.',
      stars: 'Stars in your dream link you to cosmic consciousness and your celestial origins.'
    };
    const sym = dreamData.symbols.find(key => Object.hasOwn(symbolMeanings,key)) || Object.keys(symbolMeanings).find(key => dreamData.text.toLowerCase().includes(key));
    symbolText = Object.hasOwn(symbolMeanings,sym) ? symbolMeanings[sym] : '';
  }

  // Seeking bonus
  const seekMeanings = {
    healing: 'Your soul\'s call for healing is being answered — the crystals below will support your restoration.',
    protection: 'A protective energy surrounds you. These crystals will fortify your spiritual armor.',
    clarity: 'The fog is lifting. These crystals will sharpen your inner vision and illuminate truth.',
    love: 'Love is the highest vibration. These crystals will attune your heart to its infinite capacity.',
    abundance: 'The universe is conspiring in your favor. These crystals will align you with the flow of prosperity.',
    transformation: 'You stand at the threshold of metamorphosis. These crystals will guide your evolution.'
  };
  const seekText = seekMeanings[dreamData.seeking] || '';

  const crystals = interp.crystals.map(key => ({name:key.split("-").map(word=>word[0].toUpperCase()+word.slice(1)).join(" "),use:uses[key]}));
  return {interp,emotion,seeking:dreamData.seeking,symbolText,seekText,crystals};
}
