import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Original vector artwork, shared by the launcher PNGs and Android splash.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const res=resolve(root,'apps/web/android/app/src/main/res');
const background='#151B1E';
const paths=[
  ['#293337','M54 24L80 39L80 69L54 84L28 69L28 39Z'],
  ['#35443E','M54 24L80 39L54 39L28 39Z'],
  ['#25332E','M80 39L80 69L69 66L54 39Z'],
  ['#1D2726','M54 84L28 69L39 66L69 66Z'],
  ['#294C3B','M54 39L69 66L39 66Z'],
];
const outline='M54 24L80 39L80 69L54 84L28 69L28 39Z';
const edges='M54 24L54 39M80 39L54 39L28 39L39 66L28 69M80 39L69 66L80 69M54 84L69 66L39 66L54 84M54 39L69 66M54 39L39 66';
const art=paths.map(([color,d])=>`<path fill="${color}" d="${d}"/>`).join('')+
  `<path fill="none" stroke="#789D88" stroke-width="1.1" stroke-linejoin="round" d="${edges}"/>`+
  `<path fill="none" stroke="#DFE8E2" stroke-width="1.8" stroke-linejoin="round" d="${outline}"/>`+
  '<path fill="none" stroke="#92D5AB" stroke-width="1.8" stroke-linecap="round" d="M40 32L54 24L68 32"/>';
const svg=(back='',content=art)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">${back}${content}</svg>`;
const square=svg(`<rect width="108" height="108" rx="23" fill="${background}"/>`,`<g transform="translate(54 54) scale(1.18) translate(-54 -54)">${art}</g>`);
const round=svg(`<circle cx="54" cy="54" r="54" fill="${background}"/>`,`<g transform="translate(54 54) scale(1.18) translate(-54 -54)">${art}</g>`);
const brand=resolve(root,'assets/brand');
await mkdir(brand,{recursive:true});
await writeFile(resolve(brand,'caroba-icon.svg'),square);
await writeFile(resolve(brand,'caroba-icon-foreground.svg'),svg());
for(const [density,size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]){
  const directory=resolve(res,`mipmap-${density}`);await mkdir(directory,{recursive:true});
  await sharp(Buffer.from(square)).resize(size,size).png().toFile(resolve(directory,'ic_launcher.png'));
  await sharp(Buffer.from(round)).resize(size,size).png().toFile(resolve(directory,'ic_launcher_round.png'));
  await sharp(Buffer.from(svg())).resize(Math.round(size*2.25)).png().toFile(resolve(directory,'ic_launcher_foreground.png'));
}
const vector=`<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
${paths.map(([color,d])=>`    <path android:fillColor="${color}" android:pathData="${d}"/>`).join('\n')}
    <path android:fillColor="@android:color/transparent" android:strokeColor="#789D88" android:strokeWidth="1.1" android:strokeLineJoin="round" android:pathData="${edges}"/>
    <path android:fillColor="@android:color/transparent" android:strokeColor="#DFE8E2" android:strokeWidth="1.8" android:strokeLineJoin="round" android:pathData="${outline}"/>
    <path android:fillColor="@android:color/transparent" android:strokeColor="#92D5AB" android:strokeWidth="1.8" android:strokeLineCap="round" android:pathData="M40 32L54 24L68 32"/>
</vector>
`;
await writeFile(resolve(res,'drawable/caroba_d20.xml'),vector);
await writeFile(resolve(res,'values/ic_launcher_background.xml'),`<?xml version="1.0" encoding="utf-8"?>
<resources><color name="ic_launcher_background">${background}</color><color name="caroba_launch_background">${background}</color></resources>
`);
for(const name of ['ic_launcher','ic_launcher_round'])await writeFile(resolve(res,`mipmap-anydpi-v26/${name}.xml`),`<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/caroba_d20"/>
    <monochrome android:drawable="@drawable/caroba_d20"/>
</adaptive-icon>
`);
const docs=resolve(root,'docs/inicializacao-icone');await mkdir(docs,{recursive:true});
await sharp(Buffer.from(square)).resize(512).png().toFile(resolve(docs,'icone.png'));
await sharp(Buffer.from(square)).resize(48).png().toFile(resolve(docs,'icone-48.png'));
console.log('Ícone d20 instalado em todas as densidades Android.');
