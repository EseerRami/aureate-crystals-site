function crystalBundlePricing(lines) {
  const kitId = 'selenite-and-palo-santo-kit';
  let remaining=lines.reduce((count,line)=>count+(line.id!==kitId && line.therapyCard ? line.qty : 0),0);
  const quantities=lines.map(line=>{
    if(line.id!==kitId) return 0;
    const paired=Math.min(remaining,line.qty);
    remaining-=paired;
    return paired;
  });
  const perUnit = lines.map(line => Math.round(line.cents * 5 / 100));
  return {quantities, perUnit, savings: quantities.reduce((n,q,i) => n + q * perUnit[i], 0)};
}
if (typeof module !== 'undefined') module.exports = crystalBundlePricing;
