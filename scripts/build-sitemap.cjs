const fs=require('node:fs');
const base='https://aureatecrystals.com';
const pages=['/','/about/','/gift-cards/','/mystery-boxes/'];
fs.writeFileSync('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+pages.map(path=>'  <url><loc>'+base+path+'</loc></url>').join('\n')+'\n</urlset>\n');
